import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import {
  apply, createCatalog, estimatePrice, formatMoney, priceOf,
} from '../index.js'

test('official per-second prices are wired for every model/resolution', () => {
  assert.equal(priceOf('minimax', 'MiniMax-H3', '768P'), 0.5)
  assert.equal(priceOf('minimax', 'MiniMax-H3', '2K'), 0.8)
  assert.equal(priceOf('minimax', 'MiniMax-H3-Highspeed', '480P'), 0.26)
  assert.equal(priceOf('minimax', 'MiniMax-H3-Highspeed', '768P'), 0.4)
  assert.equal(priceOf('minimax', 'MiniMax-H3-Lite', '480P'), 0.16)
  assert.equal(priceOf('minimax', 'MiniMax-H3-Lite', '768P'), 0.26)
  assert.equal(priceOf('minimax', 'MiniMax-H3-Max', '480P'), 0.33)
  assert.equal(priceOf('minimax', 'MiniMax-H3-Max', '768P'), 0.5)
  assert.equal(priceOf('dashscope', 'wan3.0-video', '480P'), 0.041256)
  assert.equal(priceOf('dashscope', 'wan3.0-video', '720P'), 0.082513)
  assert.equal(priceOf('dashscope', 'wan3.0-video', '1080P'), 0.165025)
  assert.equal(priceOf('dashscope', 'wan3.0-video-prime', '1080P'), 0.254399)
  assert.equal(priceOf('dashscope', 'wan2.7-t2v', '720P'), 0.086012)
  assert.equal(priceOf('dashscope', 'wan2.7-t2v', '1080P'), 0.143353)
  assert.equal(priceOf('minimax', 'MiniMax-H3', '480P'), undefined)
})

test('estimate = unit price × duration, with USD→CNY conversion', () => {
  const h3 = estimatePrice('minimax', 'MiniMax-H3', '768P', 4)
  assert.equal(h3.currency, 'CNY')
  assert.equal(h3.amount, 2)
  assert.equal(h3.cny, 2)

  const wan = estimatePrice('dashscope', 'wan3.0-video', '720P', 10, { fx: 7 })
  assert.equal(wan.currency, 'USD')
  assert.equal(wan.unitPrice, 0.082513)
  assert.ok(Math.abs(wan.amount - 0.82513) < 1e-9)
  assert.ok(Math.abs(wan.cny - 0.82513 * 7) < 1e-9)
  assert.equal(wan.fx, 7)

  assert.equal(estimatePrice('minimax', 'MiniMax-H3-Max', '480P', 5).amount, 1.65)
  assert.ok(Math.abs(estimatePrice('dashscope', 'wan2.7-t2v', '1080P', 15).amount - 2.150295) < 1e-9)
  assert.equal(estimatePrice('nope', 'nope', '768P', 4), undefined)
})

test('money formatting and catalog overrides', () => {
  assert.equal(formatMoney('CNY', 2), '¥2.00')
  assert.equal(formatMoney('USD', 0.082513, 4), 'US$0.0825')

  const catalog = createCatalog({
    minimaxModel: 'MiniMax-H3-Lite',
    dashscopeModel: 'wan2.7-t2v',
    priceOverrides: { minimax: { 'MiniMax-H3-Lite': { '768P': 0.3 } } },
  })
  assert.equal(catalog.minimax.defaultModel, 'MiniMax-H3-Lite')
  assert.equal(catalog.minimax.models['MiniMax-H3-Lite'].price['768P'], 0.3)
  assert.equal(catalog.minimax.models['MiniMax-H3-Lite'].price['480P'], 0.16)
  assert.equal(catalog.dashscope.defaultModel, 'wan2.7-t2v')
})

test('panel state exposes models, unit prices, and picks up the saved model', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-test-'))
  const routes = new Map()
  const tools = new Map()
  const disposers = []
  const ctx = {
    get: () => undefined,
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return () => {}
    },
    webServer: { register: (entry) => { routes.set(entry.path, entry) } },
    tools: { register: (definition) => { tools.set(definition.name, definition); return () => {} } },
  }
  try {
    apply(ctx, { dataDir: dir, provider: 'minimax', usdToCny: 7.1 })

    const stateRoute = routes.get('/cutdesk/api/state')
    assert.ok(stateRoute?.resource)
    const response = await stateRoute.resource(new Request('http://localhost/cutdesk/api/state'))
    const state = await response.json()

    assert.equal(state.provider, 'minimax')
    assert.equal(state.pricing.usdToCny, 7.1)
    assert.equal(state.providers.minimax.defaultModel, 'MiniMax-H3')
    assert.equal(state.providers.minimax.current.model, 'MiniMax-H3')
    assert.equal(state.providers.minimax.models.length, 4)
    assert.equal(state.providers.dashscope.models.length, 3)
    const h3 = state.providers.minimax.models.find((item) => item.id === 'MiniMax-H3')
    assert.deepEqual(h3.price, { '768P': 0.5, '2K': 0.8 })
    assert.ok(!h3.durations.includes(20), 'MiniMax H3 不支持 20 秒')
    for (const id of ['wan3.0-video', 'wan3.0-video-prime']) {
      const model = state.providers.dashscope.models.find((item) => item.id === id)
      assert.ok(model.durations.includes(20), `${id} 应该有 20 秒档`)
    }
    const wan27 = state.providers.dashscope.models.find((item) => item.id === 'wan2.7-t2v')
    assert.ok(!wan27.durations.includes(20), 'wan2.7 最长 15 秒')
    assert.equal(state.providers.dashscope.currency, 'USD')

    const settingsRoute = routes.get('/cutdesk/api/settings')
    assert.ok(settingsRoute?.handler)
    const callSettings = async (body) => {
      const req = Readable.from([Buffer.from(JSON.stringify(body))])
      req.url = 'http://localhost/cutdesk/api/settings'
      req.method = 'POST'
      const res = {
        statusCode: 200,
        headers: {},
        setHeader(key, value) { this.headers[key] = value },
        end(text) { this.body = text },
      }
      await settingsRoute.handler(req, res)
      return JSON.parse(res.body)
    }

    const changed = await callSettings({
      provider: 'minimax', model: 'MiniMax-H3-Max', duration: 5, ratio: '16:9', resolution: '480P',
    })
    assert.equal(changed.ok, true)
    assert.equal(changed.current.model, 'MiniMax-H3-Max')
    assert.equal(changed.current.duration, 5)
    assert.equal(changed.current.resolution, '480P')

    const bad = await callSettings({ provider: 'minimax', model: 'MiniMax-H3-Max', duration: 4 })
    assert.equal(bad.ok, false)
    assert.match(bad.error, /5–15/)

    const wan = await callSettings({
      provider: 'dashscope', model: 'wan2.7-t2v', duration: 15, ratio: '9:16', resolution: '1080P',
    })
    assert.equal(wan.ok, true)
    assert.equal(wan.current.model, 'wan2.7-t2v')
    assert.equal(wan.current.resolution, '1080P')

    const saved = JSON.parse(await readFile(path.join(dir, 'state.json'), 'utf8'))
    assert.equal(saved.settings.provider, 'dashscope')
    assert.equal(saved.settings.params.dashscope.model, 'wan2.7-t2v')
    assert.equal(saved.settings.params.minimax.model, 'MiniMax-H3-Max')

    const tool = tools.get('generate_video')
    assert.ok(tool)
    assert.ok(tool.parameters.properties.model.enum.includes('MiniMax-H3-Lite'))
    assert.ok(tool.parameters.properties.model.enum.includes('wan2.7-t2v'))
    assert.ok(tool.output.schema.properties.estimate)
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    await rm(dir, { recursive: true, force: true })
  }
})
