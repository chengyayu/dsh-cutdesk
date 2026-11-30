import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

test('a model id alone selects its provider (Bailian) and prices in USD', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-wan-'))
  const previous = process.env.DASHSCOPE_API_KEY
  process.env.DASHSCOPE_API_KEY = 'dash-key'
  const routes = new Map()
  const tools = new Map()
  const disposers = []
  const calls = []
  const originalFetch = globalThis.fetch

  globalThis.fetch = async (url, options = {}) => {
    const target = String(url)
    calls.push({ url: target, body: options.body })
    if (target.endsWith('/services/aigc/video-generation/video-synthesis')) {
      return Response.json({ output: { task_id: 'wan-task' } })
    }
    if (target.endsWith('/tasks/wan-task')) {
      return Response.json({ output: { task_status: 'SUCCEEDED', video_url: 'https://cdn.test/wan.mp4' } })
    }
    if (target === 'https://cdn.test/wan.mp4') {
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 })
    }
    throw new Error(`unexpected fetch: ${target}`)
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
    await assert.rejects(
      generate.execute({ prompt: 'x', model: 'wan2.7-t2v', provider: 'minimax', wait: false }, {}),
      /不匹配/,
    )

    const submitted = await generate.execute({
      prompt: '港口日落',
      model: 'wan2.7-t2v',
      duration: 5,
      resolution: '720P',
      wait: false,
    }, {})
    assert.equal(submitted.provider, 'dashscope')
    assert.equal(submitted.model, 'wan2.7-t2v')
    assert.equal(submitted.estimate.currency, 'USD')
    assert.ok(Math.abs(submitted.estimate.unitPrice - 0.086012) < 1e-9)
    assert.ok(Math.abs(submitted.estimate.amount - 0.43006) < 1e-9)
    assert.equal(submitted.estimate.fx, 7.2)

    const body = JSON.parse(calls.at(-1).body)
    assert.equal(body.model, 'wan2.7-t2v')
    assert.equal(body.parameters.resolution, '720P')
    assert.equal(body.parameters.duration, 5)

    const status = tools.get('video_status')
    const done = await status.execute({ jobId: submitted.jobId }, {})
    assert.equal(done.status, 'succeeded')
    assert.equal(done.provider, 'dashscope')
    assert.ok(existsSync(done.path))

    const state = await (await routes.get('/cutdesk/api/state').resource(
      new Request('http://localhost/cutdesk/api/state'),
    )).json()
    assert.equal(state.provider, 'dashscope')
    assert.equal(state.providers.dashscope.current.model, 'wan2.7-t2v')
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    globalThis.fetch = originalFetch
    if (previous === undefined) delete process.env.DASHSCOPE_API_KEY
    else process.env.DASHSCOPE_API_KEY = previous
    await rm(dir, { recursive: true, force: true })
  }
})
