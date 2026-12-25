import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

/**
 * 图库删除：删一张关键帧，文件、索引都消失；片段里对它的首帧/尾帧引用也一起清掉。
 * 面板的 × 按钮走的就是这条 DELETE 路由。
 */
const deleteRequest = async (route, id) => {
  const req = {
    url: `http://localhost${route.path}?id=${encodeURIComponent(id)}`,
    method: 'DELETE',
    headers: {},
  }
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(key, value) { this.headers[key] = value },
    end(text) { this.body = text },
  }
  await route.handler(req, res)
  return { status: res.statusCode, ...JSON.parse(res.body) }
}

test('deleting a library keyframe removes its file and clears first/last-frame references', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-kf-delete-'))
  const keyframes = path.join(dir, 'keyframes')
  await mkdir(keyframes, { recursive: true })
  await writeFile(path.join(keyframes, 'k1.png'), 'not-a-real-png')
  await writeFile(path.join(dir, 'state.json'), JSON.stringify({
    settings: { provider: 'minimax', params: {} },
    keyframes: [{
      id: 'k1', name: 'old.png', file: 'k1.png', mime: 'image/png',
      width: 300, height: 400, bytes: 14, createdAt: 1,
    }],
    works: [{
      id: 'w1', title: '旧作品', createdAt: 1, updatedAt: 1,
      clips: [{
        id: 'c1', title: '', script: '', provider: 'minimax', model: 'MiniMax-H3',
        duration: 4, ratio: '9:16', resolution: '768P',
        keyframeId: 'k1', firstFrameName: 'old.png',
        lastFrameId: 'k1', lastFrameName: 'old.png',
        takeId: '', takes: [], createdAt: 1, updatedAt: 1,
      }],
    }],
  }))

  const routes = new Map()
  const disposers = []
  try {
    apply({
      get: () => undefined,
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
        return () => {}
      },
      webServer: { register: (entry) => { routes.set(entry.path, entry) } },
      tools: { register: () => () => {} },
    }, { dataDir: dir })

    // 等 runtime.ready 读完 state：调用一次 state 路由即可。
    const snapshot = await routes.get('/cutdesk/api/state').resource(
      new Request('http://localhost/cutdesk/api/state'),
    )
    const before = await snapshot.json()
    assert.equal(before.keyframes.length, 1)
    assert.equal(before.works[0].clips[0].lastFrameId, 'k1')

    const removed = await deleteRequest(routes.get('/cutdesk/api/keyframe'), 'k1')
    assert.equal(removed.status, 200)
    assert.equal(removed.ok, true)

    await assert.rejects(readFile(path.join(keyframes, 'k1.png')))
    const state = JSON.parse(await readFile(path.join(dir, 'state.json'), 'utf8'))
    assert.deepEqual(state.keyframes, [])
    assert.equal(state.works[0].clips[0].keyframeId, '')
    assert.equal(state.works[0].clips[0].firstFrameName, '')
    assert.equal(state.works[0].clips[0].lastFrameId, '')
    assert.equal(state.works[0].clips[0].lastFrameName, '')

    const missing = await deleteRequest(routes.get('/cutdesk/api/keyframe'), 'k1')
    assert.equal(missing.status, 404)
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    await rm(dir, { recursive: true, force: true })
  }
})
