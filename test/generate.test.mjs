import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

test('generate_video sends the selected model and returns its cost estimate', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-gen-'))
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
    if (target.endsWith('/v2/video_generation')) {
      return Response.json({ task_id: 'task-abc' })
    }
    if (target.includes('/v2/query/video_generation/')) {
      return Response.json({
        task: { status: 'succeeded', content: { url: 'https://cdn.test/clip.mp4' } },
      })
    }
    if (target === 'https://cdn.test/clip.mp4') {
      return new Response(new Uint8Array([0, 1, 2, 3]), {
        status: 200,
        headers: { 'content-type': 'video/mp4' },
      })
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
    const submitted = await generate.execute({
      prompt: '一只猫在窗台伸懒腰',
      model: 'MiniMax-H3-Lite',
      duration: 6,
      resolution: '768P',
      wait: false,
    }, {})

    assert.equal(submitted.status, 'running')
    assert.equal(submitted.model, 'MiniMax-H3-Lite')
    assert.equal(submitted.estimate.currency, 'CNY')
    assert.equal(submitted.estimate.unitPrice, 0.26)
    assert.equal(submitted.estimate.amount, 1.56)

    const submitBody = JSON.parse(calls[0].body)
    assert.equal(submitBody.model, 'MiniMax-H3-Lite')
    assert.equal(submitBody.duration, 6)
    assert.equal(submitBody.resolution, '768P')
    assert.equal(submitBody.ratio, '9:16')

    const status = tools.get('video_status')
    const done = await status.execute({ jobId: submitted.jobId }, {})
    assert.equal(done.status, 'succeeded')
    assert.equal(done.estimate.amount, 1.56)
    assert.ok(existsSync(done.path), 'downloaded clip should exist')
    assert.equal((await readFile(done.path)).length, 4)

    const state = await (await routes.get('/cutdesk/api/state').resource(
      new Request('http://localhost/cutdesk/api/state'),
    )).json()
    assert.equal(state.history.length, 1)
    assert.equal(state.history[0].model, 'MiniMax-H3-Lite')
    assert.equal(state.history[0].estimate.amount, 1.56)
    assert.equal(state.providers.minimax.current.model, 'MiniMax-H3-Lite')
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
