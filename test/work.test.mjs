import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { apply } from '../index.js'

/**
 * 作品 = 有序的片段列表，片段 = 标题 / 脚本 / 首帧 / 参数 + 若干版成片。
 * 这里守住三件事：
 *   1. 片段 CRUD 落进 state.json，顺序和字段都不丢；
 *   2. 由片段发起的生成，成片完成后自动挂回该片段，不需要面板「放回」；
 *   3. 被片段引用的成片不会被历史轮转清掉。
 */
const request = (route, body, method = 'POST', query = '') => {
  const req = Readable.from([Buffer.from(JSON.stringify(body ?? {}))])
  req.url = `http://localhost${route.path ?? ''}${query}`
  req.method = method
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(key, value) { this.headers[key] = value },
    end(text) { this.body = text },
  }
  return { req, res }
}

const post = async (route, body, method = 'POST', query = '') => {
  const { req, res } = request(route, body, method, query)
  await route.handler(req, res)
  return { status: res.statusCode, ...JSON.parse(res.body) }
}

test('works hold ordered clips and generated takes attach back to their clip', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-work-'))
  const previous = process.env.MINIMAX_API_KEY
  process.env.MINIMAX_API_KEY = 'test-key'
  const routes = new Map()
  const tools = new Map()
  const disposers = []
  let submits = 0
  const originalFetch = globalThis.fetch

  globalThis.fetch = async (url) => {
    const target = String(url)
    if (target.endsWith('/v2/video_generation')) {
      submits += 1
      return Response.json({ task_id: `task-work-${submits}` })
    }
    if (target.includes('/v2/query/video_generation/')) {
      const task = target.split('/').pop()
      return Response.json({ task: { status: 'succeeded', content: { url: `https://cdn.test/${task}.mp4` } } })
    }
    if (target.startsWith('https://cdn.test/')) {
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-type': 'video/mp4' },
      })
    }
    throw new Error(`unexpected fetch: ${target}`)
  }

  const readState = async () => {
    const route = routes.get('/cutdesk/api/state')
    assert.ok(route?.resource)
    const response = await route.resource(new Request('http://localhost/cutdesk/api/state'))
    return response.json()
  }

  try {
    apply({
      get: (name) => (name === 'connection' ? { requestRejection: () => undefined } : undefined),
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
        return () => {}
      },
      webServer: { register: (entry) => { routes.set(entry.path, entry) } },
      tools: { register: (definition) => { tools.set(definition.name, definition); return () => {} } },
    }, { dataDir: dir, provider: 'minimax' })

    const clipRoute = routes.get('/cutdesk/api/work/clip')
    const workRoute = routes.get('/cutdesk/api/work')
    const generateRoute = routes.get('/cutdesk/api/generate')
    assert.ok(clipRoute?.handler)
    assert.ok(workRoute?.handler)
    assert.ok(generateRoute?.handler)

    const initial = await readState()
    assert.equal(initial.works.length, 1, '默认就有一个作品，打开就能写片段')
    assert.deepEqual(initial.works[0].clips, [])

    const workId = initial.works[0].id
    const added = await post(clipRoute, { workId, op: 'add', from: 'blank' })
    assert.equal(added.ok, true)
    const clipId = added.clip.id
    assert.equal(added.work.clips.length, 1)
    assert.equal(added.clip.provider, 'minimax')
    assert.equal(added.clip.take, null)
    assert.ok(added.clip.model)
    assert.equal(typeof added.clip.duration, 'number')

    const updated = await post(clipRoute, {
      workId,
      op: 'update',
      clipId,
      patch: { title: '  镜头1 · 雨夜出场 ', script: '雨夜霓虹街头，低机位跟拍', resolution: '768P', duration: 4 },
    })
    assert.equal(updated.ok, true)
    assert.equal(updated.clip.title, '镜头1 · 雨夜出场', '标题去空白后落盘')
    assert.equal(updated.clip.script, '雨夜霓虹街头，低机位跟拍')
    assert.equal(updated.clip.duration, 4)

    // 生成：带上 workId / clipId，成片完成时自动回到片段的版本列表。
    const generated = await post(generateRoute, {
      prompt: '雨夜霓虹街头，低机位跟拍',
      title: '镜头1 · 雨夜出场',
      provider: 'minimax',
      model: 'MiniMax-H3',
      duration: 4,
      resolution: '768P',
      workId,
      clipId,
    })
    assert.equal(generated.ok, true)
    assert.equal(generated.job.clipId, clipId)
    const settled = await tools.get('video_status').execute({ jobId: generated.job.id }, {})
    assert.equal(settled.status, 'succeeded')

    const afterTake = await readState()
    const clip = afterTake.works[0].clips[0]
    assert.equal(clip.takeId, generated.job.id)
    assert.deepEqual(clip.takes.map((take) => take.id), [generated.job.id])
    assert.match(clip.take.media, /^\/cutdesk\/media\//)
    assert.ok(clip.keyframe === null)
    assert.equal(afterTake.history[0].id, generated.job.id)

    // 从一个已有成片起一个片段：标题、脚本、参数跟着过来，默认挂上这一版。
    const fromTake = await post(clipRoute, { workId, op: 'add', from: 'take', takeId: generated.job.id })
    assert.equal(fromTake.ok, true)
    assert.equal(fromTake.work.clips.length, 2)
    assert.equal(fromTake.clip.takeId, generated.job.id)
    assert.equal(fromTake.clip.title, '镜头1 · 雨夜出场')

    // 排序与删除。
    const moved = await post(clipRoute, { workId, op: 'move', clipId: fromTake.clip.id, index: 0 })
    assert.equal(moved.work.clips[0].id, fromTake.clip.id)
    // 越界的 index 要报错，不能悄悄退化成 step 把片段挪错位置。
    const outOfRange = await post(clipRoute, { workId, op: 'move', clipId: fromTake.clip.id, index: 9 })
    assert.equal(outOfRange.status, 400)
    assert.equal(outOfRange.ok, false)
    // 只给 step 的旧调用还按 ±1 挪。
    const stepped = await post(clipRoute, { workId, op: 'move', clipId: fromTake.clip.id, step: 1 })
    assert.equal(stepped.work.clips[1].id, fromTake.clip.id)
    const removed = await post(clipRoute, { workId, op: 'remove', clipId: fromTake.clip.id })
    assert.equal(removed.work.clips.length, 1)

    // 作品本身：新建 / 改名 / 删除。
    const created = await post(workRoute, {})
    assert.equal(created.ok, true)
    assert.equal(created.works.length, 2)
    assert.equal(created.works[0].id, created.work.id)
    const renamed = await post(workRoute, { id: created.work.id, title: '第二个作品' })
    assert.equal(renamed.work.title, '第二个作品')
    const deleted = await post(workRoute, null, 'DELETE', `?id=${created.work.id}`)
    assert.equal(deleted.ok, true)
    assert.equal(deleted.works.length, 1)
    assert.equal(deleted.works[0].id, workId)

    const saved = JSON.parse(await readFile(path.join(dir, 'state.json'), 'utf8'))
    assert.equal(saved.works.length, 1)
    assert.equal(saved.works[0].clips[0].id, clipId)
    assert.equal(saved.works[0].clips[0].title, '镜头1 · 雨夜出场')
    assert.equal(saved.works[0].clips[0].takeId, generated.job.id)
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    globalThis.fetch = originalFetch
    if (previous === undefined) delete process.env.MINIMAX_API_KEY
    else process.env.MINIMAX_API_KEY = previous
    await rm(dir, { recursive: true, force: true })
  }
})

test('a take referenced by a clip survives history rotation', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-work-keep-'))
  const routes = new Map()
  const disposers = []
  try {
    // 历史按「新 → 旧」存；被引用的是最旧的那条，正常轮转第一个想丢的就是它。
    const history = Array.from({ length: 44 }, (_, index) => ({
      id: `old-${index}`,
      prompt: `旧片 ${index}`,
      provider: 'minimax',
      model: 'MiniMax-H3',
      duration: 4,
      ratio: '16:9',
      resolution: '768P',
      file: `old-${index}.mp4`,
      createdAt: 10000 - index,
    }))
    await (await import('node:fs/promises')).writeFile(path.join(dir, 'state.json'), JSON.stringify({
      settings: { provider: 'minimax', params: {} },
      history,
      keyframes: [],
      works: [{
        id: 'w-keep',
        title: '保底',
        createdAt: 1,
        updatedAt: 1,
        clips: [{
          id: 'c-keep',
          title: '引用了最旧的一条',
          script: 'x',
          provider: 'minimax',
          model: 'MiniMax-H3',
          duration: 4,
          ratio: '16:9',
          resolution: '768P',
          keyframeId: '',
          firstFrameName: '',
          firstFrameFrom: '',
          takeId: 'old-43',
          takes: ['old-43'],
          origin: { kind: 'take', takeId: 'old-43' },
          createdAt: 1,
          updatedAt: 1,
        }],
      }],
    }), 'utf8')

    apply({
      get: (name) => (name === 'connection' ? { requestRejection: () => undefined } : undefined),
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
        return () => {}
      },
      webServer: { register: (entry) => { routes.set(entry.path, entry) } },
      tools: { register: () => () => {} },
    }, { dataDir: dir, provider: 'minimax' })

    const route = routes.get('/cutdesk/api/work/clip')
    const added = await post(route, {
      workId: 'w-keep',
      op: 'add',
      from: 'blank',
      index: 1,
    })
    assert.equal(added.ok, true)
    // 片段里那一版不在历史记录里也不能被删掉（仍按 id 引用），列表顺序保持新到旧。
    assert.equal(added.work.clips[0].takeId, 'old-43')
    const state = await (async () => {
      const response = await routes.get('/cutdesk/api/state').resource(
        new Request('http://localhost/cutdesk/api/state'),
      )
      return response.json()
    })()
    assert.ok(state.history.some((entry) => entry.id === 'old-43'), '被片段引用的成片不能被轮转')
    assert.ok(state.history.length <= 40, '总长度仍受上限约束')
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    await rm(dir, { recursive: true, force: true })
  }
})
