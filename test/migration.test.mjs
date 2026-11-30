import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

/**
 * 0.18 把包名从 text2video 改成 dsh-cutdesk，数据目录跟着改名。
 * 老用户的作品与成片不能因为改名消失，所以第一次启动要把旧目录整体搬过去。
 * DSH_HOME 在模块加载时读，所以这一条必须在 import 之前设好。
 */
test('legacy text2video data directory moves to cutdesk on first start', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'cutdesk-migrate-'))
  const legacy = path.join(home, 'text2video')
  const current = path.join(home, 'cutdesk')
  process.env.DSH_HOME = home
  const routes = new Map()
  const disposers = []
  const ctx = {
    get: (name) => (name === 'connection' ? { requestRejection: () => undefined } : undefined),
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return () => {}
    },
    webServer: { register: (entry) => { routes.set(entry.path, entry) } },
    tools: { register: () => () => {} },
  }
  try {
    await mkdir(path.join(legacy, 'videos'), { recursive: true })
    await writeFile(path.join(legacy, 'state.json'), JSON.stringify({
      settings: { provider: 'dashscope', params: {} },
      history: [],
      works: [{ id: 'w1', title: '改名前的作品', clips: [] }],
    }), 'utf8')
    await writeFile(path.join(legacy, 'videos', 'take.mp4'), 'x')

    const { apply } = await import('../index.js')
    apply(ctx, {})

    assert.equal(existsSync(legacy), false, '旧目录应已整体搬走')
    assert.ok(existsSync(path.join(current, 'state.json')), 'state.json 应跟着搬')
    assert.ok(existsSync(path.join(current, 'videos', 'take.mp4')), '成片文件应跟着搬')

    const route = routes.get('/cutdesk/api/state')
    const state = await (await route.resource(new Request('http://localhost/cutdesk/api/state'))).json()
    assert.equal(state.works[0].title, '改名前的作品')
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    delete process.env.DSH_HOME
    await rm(home, { recursive: true, force: true })
  }
})
