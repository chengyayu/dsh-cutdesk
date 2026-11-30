/**
 * 路由访问检查：每条 /cutdesk/* 都要先过 DSH connection 的 Host/Origin 栅栏与浏览器凭据校验。
 *
 * 这里不重测 DSH 自己的判断逻辑（那是 dsh-client-connection 的用例），而是确认本插件
 * 把每一类注册方式（handler / resource、exact / prefix）都接上了这道检查，且拒绝发生在业务之前。
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { apply } from '../index.js'

const COOKIE = 'dsh_session=ok'
const ORIGIN = 'http://localhost'

/** 模拟 DSH 的 requestRejection：坏来源 403，没登录 cookie 401，正常放行（undefined）。 */
function requestRejection({ headers }) {
  const read = (name) => (typeof headers.get === 'function' ? headers.get(name) : headers[name] ?? null)
  const origin = read('origin')
  if (origin === 'null') return 403
  if (origin !== null && origin !== ORIGIN) return 403
  return read('cookie') === null ? 401 : undefined
}

function boot(dir) {
  const routes = new Map()
  const disposers = []
  apply({
    get: (name) => (name === 'connection' ? { requestRejection } : undefined),
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return () => {}
    },
    webServer: { register: (entry) => { routes.set(entry.path, entry) } },
    tools: { register: () => () => {} },
  }, { dataDir: dir, provider: 'minimax' })
  return {
    routes,
    dispose() {
      for (const dispose of disposers.reverse()) {
        try { dispose() } catch { /* ignore */ }
      }
    },
  }
}

/** node:http 形态的假响应，只记状态码和正文。 */
function fakeResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(key, value) { this.headers[key] = value },
    end(text) { this.body = text ?? '' },
  }
}

function routeUrl(routePath, kind) {
  return `http://localhost${routePath}${kind === 'prefix' ? '/probe' : ''}`
}

test('every route rejects a cross-site browser request before its business code', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cutdesk-access-'))
  const { routes, dispose } = boot(dir)
  try {
    assert.ok(routes.size >= 10, `expected every route to be registered, got ${routes.size}`)

    for (const [routePath, entry] of routes) {
      const headers = { origin: 'https://evil.example', cookie: COOKIE }
      if (entry.resource !== undefined) {
        const response = await entry.resource(new Request(routeUrl(routePath, entry.kind), { headers }))
        assert.equal(response.status, 403, `${routePath} resource should reject cross-site`)
      } else {
        const response = fakeResponse()
        await entry.handler({ url: routeUrl(routePath, entry.kind), method: 'GET', headers }, response)
        assert.equal(response.statusCode, 403, `${routePath} handler should reject cross-site`)
      }
    }
  } finally {
    dispose()
    await rm(dir, { recursive: true, force: true })
  }
})

test('a same-origin request still needs the DSH browser cookie', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cutdesk-access-'))
  const { routes, dispose } = boot(dir)
  try {
    const state = routes.get('/cutdesk/api/state')

    const anonymous = await state.resource(new Request(`${ORIGIN}/cutdesk/api/state`, {
      headers: { origin: ORIGIN },
    }))
    assert.equal(anonymous.status, 401)
    assert.equal((await anonymous.json()).ok, false)

    const signedIn = await state.resource(new Request(`${ORIGIN}/cutdesk/api/state`, {
      headers: { origin: ORIGIN, cookie: COOKIE },
    }))
    assert.equal(signedIn.status, 200)
    assert.ok(Array.isArray((await signedIn.json()).history))
  } finally {
    dispose()
    await rm(dir, { recursive: true, force: true })
  }
})

test('an opaque Origin is refused even with a cookie', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cutdesk-access-'))
  const { routes, dispose } = boot(dir)
  try {
    const response = await routes.get('/cutdesk/api/state').resource(new Request(`${ORIGIN}/cutdesk/api/state`, {
      headers: { origin: 'null', cookie: COOKIE },
    }))
    assert.equal(response.status, 403)
  } finally {
    dispose()
    await rm(dir, { recursive: true, force: true })
  }
})

test('the media stream refuses cross-site callers instead of serving a file', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cutdesk-access-'))
  const { routes, dispose } = boot(dir)
  try {
    const response = fakeResponse()
    await routes.get('/cutdesk/media').handler({
      url: '/cutdesk/media/whatever.mp4',
      method: 'GET',
      headers: { origin: 'https://evil.example', cookie: COOKIE },
    }, response)
    assert.equal(response.statusCode, 403)
    assert.equal(JSON.parse(response.body).ok, false)
  } finally {
    dispose()
    await rm(dir, { recursive: true, force: true })
  }
})
