import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { deflateSync } from 'node:zlib'
import { apply } from '../index.js'

/**
 * 尾帧（last_frame）这条链路上的三件事：
 *   1. generate_video 能把 firstFramePath + lastFramePath 一起交给 H3 的首尾帧模式；
 *   2. 片段里的 lastFrameId 能落盘、能从状态读回，并在下一次生成时继续使用；
 *   3. 没有首帧时 H3-Max 不接受单尾帧，非 MiniMax 服务商也不接受尾帧。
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

/** 一张不需要灰度/透明通道的横向渐变 PNG，够 ffprobe 取出宽高就行。 */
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

const makeRequest = (route, body = {}) => {
  const req = Readable.from([Buffer.from(JSON.stringify(body))])
  req.url = `http://localhost${route.path}`
  req.method = 'POST'
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(key, value) { this.headers[key] = value },
    end(text) { this.body = text },
  }
  return { req, res }
}

const post = async (route, body) => {
  const { req, res } = makeRequest(route, body)
  await route.handler(req, res)
  return { status: res.statusCode, ...JSON.parse(res.body) }
}

test('last frame is sent as last_frame, saved on the clip, and reused for the next take', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-lastframe-'))
  const previous = process.env.MINIMAX_API_KEY
  process.env.MINIMAX_API_KEY = 'test-key'
  const routes = new Map()
  const tools = new Map()
  const disposers = []
  const submits = []
  const originalFetch = globalThis.fetch
  let taskCount = 0

  globalThis.fetch = async (url, options = {}) => {
    const target = String(url)
    if (target.endsWith('/v2/video_generation')) {
      submits.push(JSON.parse(options.body))
      taskCount += 1
      return Response.json({ task_id: `task-last-${taskCount}` })
    }
    if (target.includes('/v2/query/video_generation/')) {
      const task = target.split('/').pop()
      return Response.json({ task: { status: 'succeeded', content: { url: `https://cdn.test/${task}.mp4` } } })
    }
    if (target.startsWith('https://cdn.test/')) {
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 })
    }
    throw new Error(`unexpected fetch: ${target}`)
  }

  try {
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

    const firstPath = path.join(dir, 'first.png')
    const lastPath = path.join(dir, 'last.png')
    await writeFile(firstPath, makePng(300, 400))
    await writeFile(lastPath, makePng(400, 300))

    const generate = tools.get('generate_video')
    const submitted = await generate.execute({
      prompt: '客厅里，圣诞老人把礼物放到桌上',
      model: 'MiniMax-H3',
      duration: 4,
      resolution: '768P',
      wait: false,
      firstFramePath: firstPath,
      lastFramePath: lastPath,
    }, {})
    assert.equal(submitted.status, 'running')
    assert.equal(submitted.ratio, 'adaptive', '有首尾帧时，成片比例由图片决定')
    assert.equal(submitted.lastFrameName, 'last')
    assert.ok(submitted.lastFrameId, '本地尾帧也会收进关键帧库')

    const body = submits[0]
    assert.equal(body.ratio, 'adaptive')
    assert.equal(body.content.length, 3)
    assert.deepEqual(body.content.slice(1).map((item) => item.role), ['first_frame', 'last_frame'])
    assert.ok(body.content[1].image_url.url.startsWith('data:image/png;base64,'))
    assert.ok(body.content[2].image_url.url.startsWith('data:image/png;base64,'))

    const finished = await tools.get('video_status').execute({ jobId: submitted.jobId }, {})
    assert.equal(finished.status, 'succeeded')
    assert.equal(finished.lastFrameId, submitted.lastFrameId)

    const readState = async () => {
      const response = await routes.get('/cutdesk/api/state').resource(
        new Request('http://localhost/cutdesk/api/state'),
      )
      return response.json()
    }
    const state = await readState()
    assert.equal(state.history[0].lastFrameId, submitted.lastFrameId)
    assert.equal(state.works.length, 1)

    // 片段选择尾帧 → 回落现将片段标成「这张首帧 + 这张尾帧」
    const clipRoute = routes.get('/cutdesk/api/work/clip')
    const workId = state.works[0].id
    const added = await post(clipRoute, { workId, op: 'add', from: 'blank' })
    const clipId = added.clip.id
    assert.equal(added.clip.lastFrame, null)
    const updated = await post(clipRoute, {
      workId,
      op: 'update',
      clipId,
      patch: { lastFrameId: submitted.lastFrameId, lastFrameName: 'last.png' },
    })
    assert.equal(updated.status, 200)
    assert.equal(updated.clip.lastFrame.id, submitted.lastFrameId)
    assert.equal(updated.clip.lastFrameName, 'last.png')

    const regenerated = await post(routes.get('/cutdesk/api/generate'), {
      prompt: '再生成一版，仍以这张图收尾',
      provider: 'minimax',
      model: 'MiniMax-H3',
      duration: 4,
      ratio: '16:9',
      resolution: '768P',
      workId,
      clipId,
      lastFrameId: submitted.lastFrameId,
    })
    assert.equal(regenerated.status, 200)
    assert.equal(regenerated.ok, true)
    assert.equal(regenerated.job.lastFrameId, submitted.lastFrameId)
    assert.equal(regenerated.job.ratio, 'adaptive')
    const again = submits[submits.length - 1]
    assert.deepEqual(again.content.filter((item) => item.type === 'image_url').map((item) => item.role), ['last_frame'])

    const before = submits.length
    await assert.rejects(
      generate.execute({
        prompt: '只给尾帧',
        model: 'MiniMax-H3-Max',
        duration: 5,
        resolution: '768P',
        wait: false,
        lastFramePath: lastPath,
      }, {}),
      /H3-Max 的尾帧需要和首帧/,
    )
    assert.equal(submits.length, before, '校验失败不能落到服务商请求')

    const dashscope = await post(routes.get('/cutdesk/api/generate'), {
      prompt: '百炼不支持尾帧',
      provider: 'dashscope',
      model: 'wan3.0-video',
      duration: 5,
      resolution: '720P',
      lastFrameId: submitted.lastFrameId,
    })
    assert.equal(dashscope.status, 400)
    assert.match(dashscope.error, /首帧\/尾帧图片驱动目前只支持 MiniMax/)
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
