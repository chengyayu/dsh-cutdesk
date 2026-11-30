import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { apply } from '../index.js'

/**
 * 「重新生成」= 以一条历史成片为底稿再出一条：
 *   1. 脚本/标题可以改，模型、时长、分辨率沿用原记录；
 *   2. 旧片和旧记录都不动，新片完成后才进历史；
 *   3. 不把面板里正在创作的服务商/参数换掉；
 *   4. 拼接成片走同一个入口，按来源片段重新跑（旧记录缺来源时明确报错）。
 */
const json = async (route, body) => {
  const request = Readable.from([Buffer.from(JSON.stringify(body))])
  request.url = `http://localhost${route.path ?? ''}`
  request.method = 'POST'
  const response = {
    statusCode: 200,
    headers: {},
    setHeader(key, value) { this.headers[key] = value },
    end(text) { this.body = text },
  }
  await route.handler(request, response)
  return { status: response.statusCode, ...JSON.parse(response.body) }
}

test('regenerate keeps the source clip and the composer settings, and accepts a new script', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-regen-'))
  const previous = process.env.MINIMAX_API_KEY
  process.env.MINIMAX_API_KEY = 'test-key'
  const routes = new Map()
  const tools = new Map()
  const disposers = []
  const calls = []
  const originalFetch = globalThis.fetch
  let submits = 0

  globalThis.fetch = async (url, options = {}) => {
    const target = String(url)
    calls.push({ url: target, body: options.body })
    if (target.endsWith('/v2/video_generation')) {
      submits += 1
      return Response.json({ task_id: `task-regen-${submits}` })
    }
    if (target.includes('/v2/query/video_generation/')) {
      const task = target.split('/').pop()
      return Response.json({
        task: { status: 'succeeded', content: { url: `https://cdn.test/${task}.mp4` } },
      })
    }
    if (target.startsWith('https://cdn.test/')) {
      return new Response(new Uint8Array([1, 2, 3, 4]), {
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
    }, { dataDir: dir, provider: 'minimax', usdToCny: 7.2 })

    const generate = tools.get('generate_video')
    const submitted = await generate.execute({
      prompt: '雨夜街头，侦探快步走过积水',
      title: '镜头1 · 雨夜出场',
      model: 'MiniMax-H3-Lite',
      duration: 6,
      resolution: '768P',
      wait: false,
    }, {})
    assert.equal(submitted.status, 'running')
    const base = await tools.get('video_status').execute({ jobId: submitted.jobId }, {})
    assert.equal(base.status, 'succeeded')

    // 面板里换成百炼，模拟用户正在准备另一条片子。
    const switched = await json(routes.get('/cutdesk/api/settings'), {
      provider: 'dashscope',
      model: 'wan3.0-video',
      duration: 10,
      ratio: '16:9',
      resolution: '720P',
    })
    assert.equal(switched.ok, true)

    const regenerated = await json(routes.get('/cutdesk/api/regenerate'), {
      id: base.jobId,
      prompt: '  雨夜街头，侦探停下脚步点烟  ',
      title: '镜头1 · 雨夜出场 v2',
    })
    assert.equal(regenerated.status, 200)
    assert.equal(regenerated.ok, true)
    assert.equal(regenerated.kind, 'generate')
    assert.notEqual(regenerated.id, base.jobId)

    // 提交给服务商的是新脚本，标题只留本机；模型和参数沿用原片。
    const submitCall = [...calls].reverse().find((call) => call.url.endsWith('/v2/video_generation'))
    const submitBody = JSON.parse(submitCall.body)
    assert.equal(submitBody.content?.[0]?.text, '雨夜街头，侦探停下脚步点烟')
    assert.equal(submitBody.title, undefined)
    assert.equal(submitBody.model, 'MiniMax-H3-Lite')
    assert.equal(submitBody.duration, 6)
    assert.equal(submitBody.resolution, '768P')
    assert.equal(submitBody.ratio, '9:16')

    const newClip = await tools.get('video_status').execute({ jobId: regenerated.id }, {})
    assert.equal(newClip.status, 'succeeded')
    assert.equal(newClip.title, '镜头1 · 雨夜出场 v2')

    const state = await readState()
    assert.equal(state.history.length, 2)
    assert.equal(state.history[0].id, regenerated.id)
    assert.equal(state.history[0].prompt, '雨夜街头，侦探停下脚步点烟')
    assert.equal(state.history[0].title, '镜头1 · 雨夜出场 v2')
    // 旧片和旧记录原封不动。
    assert.equal(state.history[1].id, base.jobId)
    assert.equal(state.history[1].prompt, '雨夜街头，侦探快步走过积水')
    assert.equal(state.history[1].title, '镜头1 · 雨夜出场')
    // 面板里的服务商没有被「重新生成」换掉。
    assert.equal(state.provider, 'dashscope')
    assert.equal(state.providers.dashscope.current.model, 'wan3.0-video')
    assert.equal(state.providers.dashscope.current.duration, 10)

    const missing = await json(routes.get('/cutdesk/api/regenerate'), { id: 'no-such-clip' })
    assert.equal(missing.status, 404)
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

test('regenerate validates a merge source list instead of silently reusing it', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-regen-merge-'))
  const routes = new Map()
  const disposers = []
  try {
    await writeFile(path.join(dir, 'state.json'), JSON.stringify({
      settings: { provider: 'minimax', params: {} },
      history: [{
        id: 'merge-old',
        kind: 'merge',
        prompt: '拼接 2 段',
        provider: 'local',
        model: 'ffmpeg',
        duration: 8,
        ratio: '',
        resolution: '1280×720',
        file: 'merge-old.mp4',
        bytes: 24,
        createdAt: 1,
      }],
      keyframes: [],
    }))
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

    const noSources = await json(routes.get('/cutdesk/api/regenerate'), { id: 'merge-old' })
    assert.equal(noSources.ok, false)
    assert.match(noSources.error, /来源/)

    const tooFew = await json(routes.get('/cutdesk/api/regenerate'), {
      id: 'merge-old',
      inputs: ['a'],
    })
    assert.equal(tooFew.ok, false)
    assert.match(tooFew.error, /2 段/)

    // 来源 id 不存在时在动 ffmpeg 之前就被拒绝，说明 inputs 覆盖确实传进了拼接流程。
    const unknown = await json(routes.get('/cutdesk/api/regenerate'), {
      id: 'merge-old',
      inputs: ['a', 'b'],
    })
    assert.equal(unknown.ok, false)
    assert.match(unknown.error, /找不到这些片段/)
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    await rm(dir, { recursive: true, force: true })
  }
})

test('regenerate writes no history entry before the new job finishes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-regen-pending-'))
  const previous = process.env.MINIMAX_API_KEY
  process.env.MINIMAX_API_KEY = 'test-key'
  const routes = new Map()
  const tools = new Map()
  const disposers = []
  const originalFetch = globalThis.fetch

  globalThis.fetch = async (url, options = {}) => {
    const target = String(url)
    if (target.endsWith('/v2/video_generation')) return Response.json({ task_id: 'task-pending' })
    if (target.includes('/v2/query/video_generation/')) {
      return Response.json({ task: { status: 'running' } })
    }
    if (target.startsWith('https://cdn.test/')) {
      return new Response(new Uint8Array([0]), { status: 200 })
    }
    throw new Error(`unexpected fetch: ${target}`)
  }

  try {
    // 先手工放一条历史，省掉一次真实生成；apply 时就会读进来。
    await writeFile(path.join(dir, 'state.json'), JSON.stringify({
      settings: { provider: 'minimax', params: {} },
      history: [{
        id: 'old-clip',
        prompt: '旧脚本',
        title: '旧标题',
        provider: 'minimax',
        model: 'MiniMax-H3',
        duration: 4,
        ratio: '16:9',
        resolution: '768P',
        file: 'old-clip.mp4',
        bytes: 8,
        createdAt: 1,
      }],
      keyframes: [],
    }))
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

    const pending = await json(routes.get('/cutdesk/api/regenerate'), { id: 'old-clip' })
    assert.equal(pending.ok, true)
    const stateRoute = routes.get('/cutdesk/api/state')
    const before = await (await stateRoute.resource(new Request('http://localhost/cutdesk/api/state'))).json()
    assert.equal(before.history.length, 1, '未完成的重新生成不该提前写进历史')
    assert.equal(before.history[0].prompt, '旧脚本')
    assert.equal(before.jobs.some((job) => job.id === pending.id), true, '新任务应该在 jobs 里')

    const saved = JSON.parse(await readFile(path.join(dir, 'state.json'), 'utf8'))
    assert.equal(saved.history.length, 1)
    assert.equal(saved.history[0].prompt, '旧脚本')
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
