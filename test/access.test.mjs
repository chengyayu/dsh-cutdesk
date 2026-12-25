/**
 * 路由准入：每条 /cutdesk/* 都显式声明 DSH WebServer 的 required 准入。
 *
 * DSH 0.3 起，具名路由的 `auth: 'required'` 由 WebServer 在进入 handler / resource 前统一执行
 * Host/Origin 栅栏与浏览器凭据校验。这里不重测 DSH 自己的判断逻辑（那是
 * dsh-host-webserver / dsh-client-connection 的用例），只确认本插件没有把任何路由
 * 注册成匿名，也没有再碰已被移除的 connection.requestRejection。
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { apply } from '../index.js'

const ORIGIN = 'http://localhost'

function boot(dir) {
  const routes = new Map()
  const disposers = []
  apply({
    get: (name) => {
      if (name === 'connection') throw new Error('DSH 0.3 已移除 connection.requestRejection；路由准入应交给 WebServer')
      return undefined
    },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return () => {}
    },
    webServer: { register: (entry) => { routes.set(entry.path, entry); return () => {} } },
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

test('every route explicitly asks DSH for required admission before handler or resource', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cutdesk-access-'))
  const { routes, dispose } = boot(dir)
  try {
    assert.ok(routes.size >= 10, `expected every route to be registered, got ${routes.size}`)

    for (const [routePath, entry] of routes) {
      assert.equal(entry.auth, 'required', `${routePath} should use DSH required admission`)
      assert.ok(entry.handler !== undefined || entry.resource !== undefined, `${routePath} has a responder`)
    }
  } finally {
    dispose()
    await rm(dir, { recursive: true, force: true })
  }
})

test('the state resource returns the panel snapshot after WebServer admission', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cutdesk-access-'))
  const { routes, dispose } = boot(dir)
  try {
    const state = routes.get('/cutdesk/api/state')
    assert.equal(state.auth, 'required')

    // WebServer 只有在准入通过后才会调用 resource；resource 本身不应再重复认证，
    // 也不应依赖已被移除的 connection.requestRejection。
    const response = await state.resource(new Request(`${ORIGIN}/cutdesk/api/state`))
    assert.equal(response.status, 200)
    const data = await response.json()
    assert.equal(data.ok, true)
    assert.ok(Array.isArray(data.history))
    assert.ok(Array.isArray(data.works))
  } finally {
    dispose()
    await rm(dir, { recursive: true, force: true })
  }
})

test('handler routes such as the media stream are not registered as anonymous', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cutdesk-access-'))
  const { routes, dispose } = boot(dir)
  try {
    const media = routes.get('/cutdesk/media')
    assert.equal(media.kind, 'prefix')
    assert.equal(media.auth, 'required')
    assert.equal(typeof media.handler, 'function')
  } finally {
    dispose()
    await rm(dir, { recursive: true, force: true })
  }
})
