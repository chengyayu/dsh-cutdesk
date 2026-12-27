import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

/**
 * 0.20 把包名从 dsh-cutdesk 改成 dsh-cutroom，数据目录跟着从 ~/.dsh/cutdesk 改名为 ~/.dsh/cutroom。
 * 如果两个旧目录都在，应优先搬上一代 cutdesk，不能错搬更早的 text2video。
 * DSH_HOME 在模块加载时读，所以这一条必须在 import 之前设好。
 */
test('legacy cutdesk data directory wins over text2video and moves to cutroom', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'cutroom-migrate-main-'))
  const legacy = path.join(home, 'cutdesk')
  const older = path.join(home, 'text2video')
  const current = path.join(home, 'cutroom')
  process.env.DSH_HOME = home
  const routes = new Map()
  const disposers = []
  const ctx = {
    get: () => undefined,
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
      works: [{ id: 'w1', title: '上一代的作品', clips: [] }],
    }), 'utf8')
    await writeFile(path.join(legacy, 'videos', 'take.mp4'), 'x')
    await mkdir(older, { recursive: true })
    await writeFile(path.join(older, 'state.json'), JSON.stringify({
      settings: { provider: 'minimax', params: {} },
      history: [],
      works: [{ id: 'w0', title: '更早一代的作品', clips: [] }],
    }), 'utf8')

    const { apply } = await import('../index.js')
    apply(ctx, {})

    assert.equal(existsSync(legacy), false, '上一代 cutdesk 目录应已整体搬走')
    assert.ok(existsSync(path.join(current, 'state.json')), 'state.json 应跟着搬')
    assert.ok(existsSync(path.join(current, 'videos', 'take.mp4')), '成片文件应跟着搬')
    assert.equal(existsSync(older), true, '更早的 text2video 目录不应在 cutdesk 存在时被抢走')

    const route = routes.get('/cutroom/api/state')
    const state = await (await route.resource(new Request('http://localhost/cutroom/api/state'))).json()
    assert.equal(state.works[0].title, '上一代的作品')
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    delete process.env.DSH_HOME
    await rm(home, { recursive: true, force: true })
  }
})
