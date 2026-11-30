import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { apply } from '../index.js'

/**
 * 标题是给人看的短标签，跟提示词分开存：
 *   1. 生成时可以带标题，只写本机历史，不发给服务商；
 *   2. 面板可以改名、可以清空；
 *   3. 清空后历史里不该留下空字符串字段。
 */
test('titles stay separate from prompts and can be renamed or cleared', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-title-'))
  const previous = process.env.MINIMAX_API_KEY
  process.env.MINIMAX_API_KEY = 'test-key'
  const routes = new Map()
  const tools = new Map()
  const disposers = []
  const calls = []
  const originalFetch = globalThis.fetch

  globalThis.fetch = async (url, options = {}) => {
    const target = String(url)
    calls.push({ url: target, body: options.body })
    if (target.endsWith('/v2/video_generation')) return Response.json({ task_id: 'task-title' })
    if (target.includes('/v2/query/video_generation/')) {
      return Response.json({ task: { status: 'succeeded', content: { url: 'https://cdn.test/title.mp4' } } })
    }
    if (target === 'https://cdn.test/title.mp4') {
      return new Response(new Uint8Array([9, 8, 7]), {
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

  const callTitle = async (body) => {
    const route = routes.get('/cutdesk/api/title')
    assert.ok(route?.handler, 'title route should be registered')
    const req = Readable.from([Buffer.from(JSON.stringify(body))])
    req.url = 'http://localhost/cutdesk/api/title'
    req.method = 'POST'
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(key, value) { this.headers[key] = value },
      end(text) { this.body = text },
    }
    await route.handler(req, res)
    return { status: res.statusCode, ...JSON.parse(res.body) }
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

    const prompt = '雨夜街头，侦探快步走过积水'
    const submitted = await tools.get('generate_video').execute({
      prompt,
      title: '  镜头1 \n 雨夜出场  ',
      model: 'MiniMax-H3',
      duration: 4,
      resolution: '768P',
      wait: false,
    }, {})
    assert.equal(submitted.status, 'running')

    const generated = await tools.get('video_status').execute({ jobId: submitted.jobId }, {})
    assert.equal(generated.status, 'succeeded')
    assert.equal(generated.title, '镜头1 雨夜出场')

    // 标题只落在本机，服务商请求里不该出现。
    assert.equal(JSON.parse(calls[0].body).title, undefined)

    const state = await readState()
    assert.equal(state.history[0].title, '镜头1 雨夜出场')
    assert.equal(state.history[0].prompt, prompt)

    const renamed = await callTitle({ id: generated.jobId, title: '第二场 · 雨夜追捕' })
    assert.equal(renamed.status, 200)
    assert.equal(renamed.ok, true)
    assert.equal(renamed.entry.title, '第二场 · 雨夜追捕')
    assert.equal(renamed.entry.prompt, prompt, '标题不能改写提示词')

    const saved = JSON.parse(await readFile(path.join(dir, 'state.json'), 'utf8'))
    assert.equal(saved.history[0].title, '第二场 · 雨夜追捕')
    assert.equal(saved.history[0].prompt, prompt)

    // 同进程里还活着的任务视图也要跟着改，舞台读的是它。
    const restatus = await tools.get('video_status').execute({ jobId: submitted.jobId }, {})
    assert.equal(restatus.title, '第二场 · 雨夜追捕')

    const truncated = await callTitle({ id: generated.jobId, title: '长'.repeat(80) })
    assert.equal(Array.from(truncated.entry.title).length, 60)

    const cleared = await callTitle({ id: generated.jobId, title: '   ' })
    assert.equal(cleared.ok, true)
    assert.equal('title' in cleared.entry, false, '清空标题后不该留下空字段')
    const afterClear = JSON.parse(await readFile(path.join(dir, 'state.json'), 'utf8'))
    assert.equal('title' in afterClear.history[0], false)

    const missing = await callTitle({ id: 'no-such-clip', title: 'x' })
    assert.equal(missing.ok, false)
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
