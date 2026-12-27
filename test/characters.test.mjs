import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { deflateSync } from 'node:zlib'
import { apply } from '../index.js'

/**
 * 全片角色：角色表属于作品，参考图随生成请求发送。
 * 这里守四件事：
 *   1. 角色的新增/修改/删除与参考图文件；全片出场会进所有片段，新片段也会带上；
 *   2. MiniMax 用 reference_image 发送参考图，并与首尾帧做显式切换；
 *   3. 万相 3.0 用 input.media，提示词按图1、图2绑定；2.7 明确拒绝；
 *   4. 成片与重新生成记住角色，脚本正文不被角色设定污染。
 */

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[n] = c >>> 0
  }
  return table
})()

const crc32 = (buffer) => {
  let c = 0xffffffff
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const pngChunk = (type, data) => {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const name = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, crc])
}

const makePng = (width, height) => {
  const rowLength = 1 + width * 3
  const raw = Buffer.alloc(rowLength * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * rowLength + 1 + x * 3
      raw[at] = x % 256
      raw[at + 1] = y % 256
      raw[at + 2] = 160
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

const pngDataUrl = (width = 320, height = 320) => `data:image/png;base64,${makePng(width, height).toString('base64')}`

const makeRequest = (route, body = {}, method = 'POST') => {
  const req = Readable.from([Buffer.from(JSON.stringify(body ?? {}))])
  req.url = `http://localhost${route.path ?? ''}`
  req.method = method
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(key, value) { this.headers[key] = value },
    end(text) { this.body = text },
  }
  return { req, res }
}

const post = async (route, body = {}, method = 'POST') => {
  const { req, res } = makeRequest(route, body, method)
  await route.handler(req, res)
  return { status: res.statusCode, ...JSON.parse(res.body) }
}

const install = async ({ minimax = true, dashscope = true } = {}) => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-characters-'))
  const previousMinimax = process.env.MINIMAX_API_KEY
  const previousDashscope = process.env.DASHSCOPE_API_KEY
  if (minimax) process.env.MINIMAX_API_KEY = 'test-key'
  if (dashscope) process.env.DASHSCOPE_API_KEY = 'test-key'
  const routes = new Map()
  const tools = new Map()
  const disposers = []
  const calls = []
  const originalFetch = globalThis.fetch
  let taskCount = 0

  globalThis.fetch = async (url, options = {}) => {
    const target = String(url)
    if (target.endsWith('/v2/video_generation')) {
      calls.push({ kind: 'minimax-submit', body: JSON.parse(options.body) })
      taskCount += 1
      return Response.json({ task_id: `task-char-${taskCount}` })
    }
    if (target.includes('/v2/query/video_generation/')) {
      const task = target.split('/').pop()
      return Response.json({ task: { status: 'succeeded', content: { url: `https://cdn.test/${task}.mp4` } } })
    }
    if (target.endsWith('/services/aigc/video-generation/video-synthesis')) {
      calls.push({ kind: 'dashscope-submit', body: JSON.parse(options.body) })
      taskCount += 1
      return Response.json({ output: { task_id: `task-wan-${taskCount}` } })
    }
    if (target.includes('/tasks/')) {
      const task = target.split('/').pop()
      return Response.json({ output: { task_status: 'SUCCEEDED', video_url: `https://cdn.test/${task}.mp4` } })
    }
    if (target.startsWith('https://cdn.test/')) {
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { 'content-type': 'video/mp4' } })
    }
    throw new Error(`unexpected fetch: ${target}`)
  }

  apply({
    get: () => undefined,
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return () => {}
    },
    webServer: { register: (entry) => { routes.set(entry.path, entry) } },
    tools: { register: (definition) => { tools.set(definition.name, definition); return () => {} } },
  }, { dataDir: dir, provider: 'minimax' })

  const readState = async () => {
    const response = await routes.get('/cutroom/api/state').resource(new Request('http://localhost/cutroom/api/state'))
    return response.json()
  }

  const cleanup = async () => {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    globalThis.fetch = originalFetch
    if (previousMinimax === undefined) delete process.env.MINIMAX_API_KEY
    else process.env.MINIMAX_API_KEY = previousMinimax
    if (previousDashscope === undefined) delete process.env.DASHSCOPE_API_KEY
    else process.env.DASHSCOPE_API_KEY = previousDashscope
    await rm(dir, { recursive: true, force: true })
  }

  return { dir, routes, tools, calls, readState, cleanup }
}

test('characters are shared across a work, inherit into new clips, and clean up their files', async () => {
  const app = await install()
  try {
    const state = await app.readState()
    const workId = state.works[0].id
    const clipRoute = app.routes.get('/cutroom/api/work/clip')
    const characterRoute = app.routes.get('/cutroom/api/work/character')
    assert.ok(clipRoute?.handler)
    assert.ok(characterRoute?.handler)
    assert.equal(state.providers.minimax.reference, true)
    assert.equal(state.providers.minimax.referenceLimit, 9)
    assert.equal(state.providers.dashscope.referenceLimit, 10)
    assert.equal(state.providers.dashscope.models.find((item) => item.id === 'wan2.7-t2v').reference, false)

    const clipA = (await post(clipRoute, { workId, op: 'add', from: 'blank' })).clip
    const clipB = (await post(clipRoute, { workId, op: 'add', from: 'blank' })).clip

    const created = await post(characterRoute, {
      workId,
      op: 'create',
      name: ' 小李 ',
      description: '25 岁男性，短黑发，瘦削脸，黑色皮夹克。',
      series: true,
      refs: [
        { dataUrl: pngDataUrl(), name: 'front.png' },
        { dataUrl: pngDataUrl(), name: 'full.png' },
      ],
    })
    assert.equal(created.status, 200)
    const role = created.work.characters[0]
    assert.equal(role.name, '小李', '角色名应去掉首尾空白')
    assert.equal(role.series, true)
    assert.equal(role.refs.length, 2)
    assert.match(role.refs[0].url, new RegExp(`^/cutroom/character/${role.id}/`))
    assert.deepEqual(created.work.clips.map((clip) => clip.characterIds), [[role.id], [role.id]], '全片角色创建后进入已有片段')

    const duplicate = await post(characterRoute, {
      workId, op: 'create', name: '小李', series: false, refs: [{ dataUrl: pngDataUrl(), name: 'again.png' }],
    })
    assert.equal(duplicate.status, 400)
    assert.match(duplicate.error, /同名角色/)

    const second = await post(characterRoute, {
      workId, op: 'create', name: '阿婆', description: '银白短发，圆脸，深蓝布衫', series: false,
      refs: [{ dataUrl: pngDataUrl(), name: 'grandma.png' }],
    })
    const grandma = second.work.characters.find((item) => item.name === '阿婆')
    assert.equal(grandma.series, false)
    assert.deepEqual(second.work.clips.map((clip) => clip.characterIds), [[role.id], [role.id]], '按片段选择的角色不自动进片段')

    const clipC = (await post(clipRoute, { workId, op: 'add', from: 'blank' })).clip
    assert.deepEqual(clipC.characterIds, [role.id], '新片段只继承「全片出场」角色')

    const promoted = await post(characterRoute, { workId, op: 'update', id: grandma.id, series: true })
    assert.equal(promoted.ok, true)
    for (const clip of promoted.work.clips) {
      assert.ok(clip.characterIds.includes(grandma.id), '从按片段切到全片出场时补进已有片段')
    }

    const removedFromB = await post(clipRoute, {
      workId, op: 'update', clipId: clipB.id, patch: { characterIds: [grandma.id] },
    })
    assert.deepEqual(removedFromB.clip.characterIds, [grandma.id])
    const applied = await post(characterRoute, { workId, op: 'apply' })
    assert.equal(applied.ok, true)
    assert.ok(applied.clipsChanged >= 1)
    assert.deepEqual(
      applied.work.clips.find((clip) => clip.id === clipB.id).characterIds.slice().sort(),
      [role.id, grandma.id].sort(),
      '应用到全部片段把全片角色补回来',
    )

    const mediaRoute = app.routes.get('/cutroom/character')
    assert.ok(mediaRoute?.resource)
    const mediaResponse = await mediaRoute.resource(new Request(`http://localhost${role.refs[0].url}`))
    assert.equal(mediaResponse.status, 200)
    assert.equal(mediaResponse.headers.get('content-type'), 'image/png')
    assert.deepEqual(new Uint8Array(await mediaResponse.arrayBuffer()), new Uint8Array(makePng(320, 320)))

    const charactersDir = path.join(app.dir, 'characters')
    assert.equal((await readdir(charactersDir)).length, 3, '两张主角参考图 + 一张阿婆参考图')

    const trimmed = await post(characterRoute, {
      workId, op: 'update', id: role.id, description: '新设定', removeRefIds: [role.refs[1].id],
    })
    assert.equal(trimmed.work.characters.find((item) => item.id === role.id).refs.length, 1)
    assert.equal((await readdir(charactersDir)).length, 2, '删掉参考图时文件一起删')

    const deleted = await post(characterRoute, { workId, op: 'delete', id: role.id })
    assert.equal(deleted.ok, true)
    assert.equal(deleted.work.characters.some((item) => item.id === role.id), false)
    for (const clip of deleted.work.clips) {
      assert.equal(clip.characterIds.includes(role.id), false)
      assert.notEqual(clip.generationMode, 'reference', '没有角色后不应留着 reference 模式')
    }
    assert.equal((await readdir(charactersDir)).length, 1)

    const noRefs = await post(characterRoute, {
      workId, op: 'create', name: '空角色', refs: [],
    })
    assert.equal(noRefs.status, 400)
    assert.match(noRefs.error, /至少需要一张参考图/)

    const finalState = await app.readState()
    assert.equal(finalState.works[0].characters.length, 1, '删除后状态已落盘')
    assert.ok(existsSync(path.join(app.dir, 'state.json')))
  } finally {
    await app.cleanup()
  }
})

test('MiniMax reference mode sends reference_image, while frame mode stays explicit and history keeps the cast', async () => {
  const app = await install()
  try {
    const state = await app.readState()
    const workId = state.works[0].id
    const clipRoute = app.routes.get('/cutroom/api/work/clip')
    const characterRoute = app.routes.get('/cutroom/api/work/character')
    const keyframeRoute = app.routes.get('/cutroom/api/keyframe')
    const generateRoute = app.routes.get('/cutroom/api/generate')
    const created = await post(characterRoute, {
      workId, op: 'create', name: '小李', description: '25 岁男性，短黑发，瘦削脸，黑色皮夹克。', series: true,
      refs: [{ dataUrl: pngDataUrl(), name: 'front.png' }, { dataUrl: pngDataUrl(), name: 'side.png' }],
    })
    const role = created.work.characters[0]
    const clip = (await post(clipRoute, { workId, op: 'add', from: 'blank' })).clip
    await post(clipRoute, {
      workId, op: 'update', clipId: clip.id,
      patch: { title: '镜头1 · 雨夜出场', script: '雨夜霓虹街头，小李快步走过水洼，低机位跟拍，电影感。' },
    })
    const uploaded = await post(keyframeRoute, { dataUrl: pngDataUrl(), name: 'rain-street.png' })
    assert.equal(uploaded.ok, true)
    const withFrame = await post(clipRoute, {
      workId, op: 'update', clipId: clip.id,
      patch: { keyframeId: uploaded.keyframe.id, firstFrameName: uploaded.keyframe.name },
    })
    assert.equal(withFrame.clip.characterIds.length, 1)
    assert.equal(withFrame.clip.generationMode, 'reference', '有角色又有首帧时默认角色参考，但保留首帧')
    assert.ok(withFrame.clip.keyframe, '首帧没有被清掉')

    const conflict = await post(generateRoute, {
      prompt: '雨夜霓虹街头，小李快步走过水洼，低机位跟拍，电影感。',
      provider: 'minimax', model: 'MiniMax-H3', duration: 6, ratio: '16:9', resolution: '768P',
      workId, clipId: clip.id, characterIds: [role.id], keyframeId: uploaded.keyframe.id,
    })
    assert.equal(conflict.status, 400)
    assert.match(conflict.error, /同时有角色参考和首尾帧/)

    const generated = await post(generateRoute, {
      prompt: '雨夜霓虹街头，小李快步走过水洼，低机位跟拍，电影感。',
      provider: 'minimax', model: 'MiniMax-H3', duration: 6, ratio: '16:9', resolution: '768P',
      workId, clipId: clip.id, characterIds: [role.id], keyframeId: uploaded.keyframe.id,
      generationMode: 'reference',
    })
    assert.equal(generated.status, 200)
    assert.equal(generated.job.generationMode, 'reference')
    assert.deepEqual(generated.job.characterIds, [role.id])
    assert.deepEqual(generated.job.characterNames, ['小李'])
    assert.equal(generated.job.ratio, '16:9', '参考图模式沿用所选比例，而不是被首帧改成 adaptive')

    const referenceBody = app.calls.find((call) => call.kind === 'minimax-submit').body
    const referenceImages = referenceBody.content.filter((item) => item.type === 'image_url')
    assert.equal(referenceBody.content[0].type, 'text')
    assert.match(referenceBody.content[0].text, /角色设定（全片统一，请保持长相一致）/)
    assert.match(referenceBody.content[0].text, /「小李」/)
    assert.match(referenceBody.content[0].text, /参考图1、参考图2 是「小李」/)
    assert.match(referenceBody.content[0].text, /本段脚本：\n雨夜霓虹街头，小李快步走过水洼，低机位跟拍，电影感。/)
    assert.equal(referenceImages.length, 2)
    for (const image of referenceImages) {
      assert.equal(image.role, 'reference_image')
      assert.match(image.image_url.url, /^data:image\/png;base64,/)
    }
    assert.ok(referenceImages.every((image) => image.role !== 'first_frame'))

    const settled = await app.tools.get('video_status').execute({ jobId: generated.job.id }, {})
    assert.equal(settled.status, 'succeeded')
    const after = await app.readState()
    assert.equal(after.history[0].prompt, '雨夜霓虹街头，小李快步走过水洼，低机位跟拍，电影感。', '历史里保留用户脚本正文')
    assert.deepEqual(after.history[0].characterIds, [role.id])
    assert.deepEqual(after.history[0].characterNames, ['小李'])
    assert.equal(after.history[0].generationMode, 'reference')
    assert.equal(after.works[0].clips.find((item) => item.id === clip.id).takeId, generated.job.id)

    const regenerated = await post(app.routes.get('/cutroom/api/regenerate'), { id: generated.job.id, prompt: '同一个雨夜，换个机位重拍。' })
    assert.equal(regenerated.status, 200)
    const regeneratedBody = app.calls.filter((call) => call.kind === 'minimax-submit').at(-1).body
    assert.equal(regeneratedBody.content.filter((item) => item.role === 'reference_image').length, 2, '重新生成仍带上同一组参考图')
    assert.equal((regeneratedBody.content[0].text.match(/角色设定（全片统一/g) ?? []).length, 1, '角色设定只附加一次')
    assert.match(regeneratedBody.content[0].text, /换个机位重拍/)

    const frameJob = await post(generateRoute, {
      prompt: '雨夜霓虹街头，小李快步走过水洼，低机位跟拍，电影感。',
      provider: 'minimax', model: 'MiniMax-H3', duration: 6, ratio: '16:9', resolution: '768P',
      workId, clipId: clip.id, characterIds: [role.id], keyframeId: uploaded.keyframe.id,
      generationMode: 'frames',
    })
    assert.equal(frameJob.status, 200)
    const frameBody = app.calls.filter((call) => call.kind === 'minimax-submit').at(-1).body
    assert.equal(frameBody.content.filter((item) => item.type === 'image_url').length, 1, '首尾帧模式只发首帧')
    assert.equal(frameBody.content.find((item) => item.type === 'image_url').role, 'first_frame')
    assert.equal(/角色设定（全片统一/.test(frameBody.content[0].text), false, '首尾帧模式不附加角色设定')
  } finally {
    await app.cleanup()
  }
})

test('Wanxiang 3.0 sends reference_image media and 2.7 refuses character references', async () => {
  const app = await install()
  try {
    const state = await app.readState()
    const workId = state.works[0].id
    const clipRoute = app.routes.get('/cutroom/api/work/clip')
    const characterRoute = app.routes.get('/cutroom/api/work/character')
    const generateRoute = app.routes.get('/cutroom/api/generate')
    const created = await post(characterRoute, {
      workId, op: 'create', name: '小李', description: '25 岁男性，短黑发，瘦削脸，黑色皮夹克。', series: true,
      refs: [{ dataUrl: pngDataUrl(), name: 'front.png' }, { dataUrl: pngDataUrl(), name: 'full.png' }],
    })
    const role = created.work.characters[0]
    const clip = (await post(clipRoute, { workId, op: 'add', from: 'blank' })).clip
    await post(clipRoute, { workId, op: 'update', clipId: clip.id, patch: { script: '小李推门走进雨夜的咖啡馆，镜头缓慢推进。' } })

    const submitted = await post(generateRoute, {
      prompt: '小李推门走进雨夜的咖啡馆，镜头缓慢推进。',
      provider: 'dashscope', model: 'wan3.0-video', duration: 5, ratio: '16:9', resolution: '720P',
      workId, clipId: clip.id, characterIds: [role.id],
    })
    assert.equal(submitted.status, 200)
    assert.equal(submitted.job.provider, 'dashscope')
    assert.equal(submitted.job.ratio, '16:9')
    assert.deepEqual(submitted.job.characterNames, ['小李'])
    const body = app.calls.find((call) => call.kind === 'dashscope-submit').body
    assert.equal(body.model, 'wan3.0-video')
    assert.match(body.input.prompt, /角色设定（全片统一，请保持长相一致）：/)
    assert.match(body.input.prompt, /图1、图2 是「小李」：25 岁男性，短黑发，瘦削脸，黑色皮夹克。/)
    assert.match(body.input.prompt, /本段脚本：\n小李推门走进雨夜的咖啡馆，镜头缓慢推进。/)
    assert.equal(body.input.media.length, 2)
    for (const media of body.input.media) {
      assert.equal(media.type, 'reference_image')
      assert.match(media.url, /^data:image\/png;base64,/)
    }
    assert.equal(body.input.media.some((item) => item.type === 'first_frame'), false)
    assert.equal(body.parameters.ratio, '16:9')

    const unsupported = await post(generateRoute, {
      prompt: '小李推门走进雨夜的咖啡馆，镜头缓慢推进。',
      provider: 'dashscope', model: 'wan2.7-t2v', duration: 5, ratio: '16:9', resolution: '720P',
      workId, clipId: clip.id, characterIds: [role.id],
    })
    assert.equal(unsupported.status, 400)
    assert.match(unsupported.error, /不支持角色参考/)
  } finally {
    await app.cleanup()
  }
})

test('cast characters, clip selections and reference images survive a restart', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-characters-restart-'))
  const previous = process.env.MINIMAX_API_KEY
  process.env.MINIMAX_API_KEY = 'test-key'
  const boot = () => {
    const routes = new Map()
    const tools = new Map()
    const disposers = []
    apply({
      get: () => undefined,
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
        return () => {}
      },
      webServer: { register: (entry) => { routes.set(entry.path, entry) } },
      tools: { register: (definition) => { tools.set(definition.name, definition); return () => {} } },
    }, { dataDir: dir, provider: 'minimax' })
    return { routes, tools, disposers, dispose: () => { for (const fn of disposers.reverse()) { try { fn() } catch { /* ignore */ } } } }
  }
  try {
    const first = boot()
    const state = await (await first.routes.get('/cutroom/api/state').resource(new Request('http://localhost/cutroom/api/state'))).json()
    const workId = state.works[0].id
    await post(first.routes.get('/cutroom/api/work/clip'), { workId, op: 'add', from: 'blank' })
    const created = await post(first.routes.get('/cutroom/api/work/character'), {
      workId, op: 'create', name: '小李', description: '短黑发，黑色皮夹克', series: true,
      refs: [{ dataUrl: pngDataUrl(), name: 'front.png' }],
    })
    assert.equal(created.ok, true)
    const role = created.work.characters[0]
    first.dispose()

    const second = boot()
    const reloaded = await (await second.routes.get('/cutroom/api/state').resource(new Request('http://localhost/cutroom/api/state'))).json()
    const work = reloaded.works[0]
    assert.equal(work.characters.length, 1)
    assert.equal(work.characters[0].id, role.id)
    assert.equal(work.characters[0].name, '小李')
    assert.equal(work.characters[0].refs.length, 1)
    assert.match(work.characters[0].refs[0].url, new RegExp(`^/cutroom/character/${role.id}/`))
    assert.ok(work.clips[0].characterIds.includes(role.id), '重启后片段仍带着全片角色')
    const media = await second.routes.get('/cutroom/character').resource(
      new Request(`http://localhost${work.characters[0].refs[0].url}`),
    )
    assert.equal(media.status, 200)
    assert.equal(media.headers.get('content-type'), 'image/png')
    second.dispose()
  } finally {
    if (previous === undefined) delete process.env.MINIMAX_API_KEY
    else process.env.MINIMAX_API_KEY = previous
    await rm(dir, { recursive: true, force: true })
  }
})
