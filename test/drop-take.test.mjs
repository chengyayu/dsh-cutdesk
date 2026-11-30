import test from 'node:test'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { apply } from '../index.js'

/**
 * 删除一版成片：mp4、末帧缓存、历史记录、作品里的引用一起清掉。
 * 删的正好是片段选中的版本时退回剩下最新的一版；一版不剩就回到草稿。
 * 拼接成片是独立的一版：删来源不连带删它，删它也不碰来源。
 */
const request = (route, body, method = 'POST', query = '') => {
  const req = Readable.from([Buffer.from(JSON.stringify(body ?? {}))])
  req.url = `http://localhost${route.path ?? ''}${query}`
  req.method = method
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(key, value) { this.headers[key] = value },
    end(text) { this.body = text },
  }
  return { req, res }
}

const post = async (route, body, method = 'POST', query = '') => {
  const { req, res } = request(route, body, method, query)
  await route.handler(req, res)
  return { status: res.statusCode, ...JSON.parse(res.body) }
}

const clipOf = (id, takes, takeId, extra = {}) => ({
  id,
  title: `片段 ${id}`,
  script: '脚本',
  provider: 'minimax',
  model: 'MiniMax-H3',
  duration: 4,
  ratio: '16:9',
  resolution: '768P',
  keyframeId: '',
  firstFrameName: '',
  firstFrameFrom: '',
  takeId,
  takes,
  origin: { kind: 'blank' },
  createdAt: 1,
  updatedAt: 1,
  ...extra,
})

const takeOf = (id, createdAt) => ({
  id,
  title: `成片 ${id}`,
  prompt: `脚本 ${id}`,
  provider: 'minimax',
  model: 'MiniMax-H3',
  duration: 4,
  ratio: '16:9',
  resolution: '768P',
  file: `${id}.mp4`,
  createdAt,
})

const mergeOf = (id, inputs, createdAt) => ({
  id,
  kind: 'merge',
  title: `拼接 ${id}`,
  provider: 'local',
  model: 'ffmpeg',
  duration: 8,
  ratio: '16:9',
  resolution: '1344×768',
  file: `${id}.mp4`,
  inputs,
  createdAt,
})

test('deleting a take purges its file, cached frame, history entry and every work reference', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-drop-take-'))
  const routes = new Map()
  const disposers = []
  try {
    await mkdir(path.join(dir, 'videos'), { recursive: true })
    await mkdir(path.join(dir, 'frames'), { recursive: true })
    await writeFile(path.join(dir, 'videos', 'take-a.mp4'), 'a')
    await writeFile(path.join(dir, 'videos', 'take-b.mp4'), 'b')
    await writeFile(path.join(dir, 'videos', 'merge-1.mp4'), 'm')
    await writeFile(path.join(dir, 'frames', 'take-a.jpg'), 'fa')
    await writeFile(path.join(dir, 'frames', 'take-b.jpg'), 'fb')
    await writeFile(path.join(dir, 'state.json'), JSON.stringify({
      settings: { provider: 'minimax', params: {} },
      history: [
        takeOf('take-a', 300),
        takeOf('take-b', 200),
        mergeOf('merge-1', ['take-a', 'take-b'], 100),
        // 以 take-a 的末帧续拍出来的另一条：源被删后这条指针也要清掉。
        { ...takeOf('take-c', 250), firstFrameFrom: 'take-a', firstFrameName: 'take-a.jpg' },
      ],
      keyframes: [],
      works: [
        {
          id: 'w1',
          title: '作品一',
          createdAt: 1,
          updatedAt: 1,
          exportId: 'take-a',
          clips: [
            clipOf('c1', ['take-a', 'take-b'], 'take-a'),
            // 续拍片段的首帧来自 take-a：删掉源版本别留下一个 404 的缩略图。
            clipOf('c2', ['take-a'], 'take-a', { firstFrameFrom: 'take-a', firstFrameName: 'take-a.jpg' }),
          ],
        },
        {
          id: 'w2',
          title: '作品二',
          createdAt: 1,
          updatedAt: 1,
          clips: [clipOf('c3', ['take-b'], 'take-b')],
        },
      ],
    }), 'utf8')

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

    const takeRoute = routes.get('/cutdesk/api/take')
    assert.ok(takeRoute?.handler, '注册了删除版本的接口')

    const dropped = await post(takeRoute, null, 'DELETE', '?id=take-a')
    assert.equal(dropped.ok, true)
    assert.equal(dropped.removed, 'take-a')
    assert.deepEqual(dropped.history.map((entry) => entry.id), ['take-b', 'merge-1', 'take-c'])
    const continued = dropped.history.find((entry) => entry.id === 'take-c')
    assert.equal(continued.firstFrameFrom, '', '续拍链的源被删就清掉指针')
    assert.equal(continued.firstFrameName, '')
    // 拼接成片是独立的一版：删掉它的来源，记录与 inputs 都还在，文件也不动。
    assert.deepEqual(dropped.history[1].inputs, ['take-a', 'take-b'])
    await access(path.join(dir, 'videos', 'merge-1.mp4'))

    const w1 = dropped.works.find((work) => work.id === 'w1')
    const c1 = w1.clips.find((clip) => clip.id === 'c1')
    assert.deepEqual(c1.takes.map((take) => take.id), ['take-b'], '其它版本还在')
    assert.equal(c1.takeId, 'take-b', '删掉当前版本后退回剩下最新的一版')
    assert.equal(c1.take.id, 'take-b')

    const c2 = w1.clips.find((clip) => clip.id === 'c2')
    assert.deepEqual(c2.takes, [])
    assert.equal(c2.takeId, '', '一版不剩就回到草稿')
    assert.equal(c2.take, null)
    assert.equal(c2.firstFrameFrom, '', '续拍首帧的来源没了就一起清掉')
    assert.equal(c2.firstFrameName, '')
    assert.equal(w1.exportId, '', '导出的成片被删就取消导出记录')
    assert.ok(w1.updatedAt > 1, '作品改动时间要跟着走')

    // 另一个作品只引用了 take-b，不该被波及。
    const w2 = dropped.works.find((work) => work.id === 'w2')
    assert.equal(w2.clips[0].takeId, 'take-b')
    assert.deepEqual(w2.clips[0].takes.map((take) => take.id), ['take-b'])

    // 文件与末帧缓存删掉，别的版本的文件不动。
    await assert.rejects(access(path.join(dir, 'videos', 'take-a.mp4')))
    await assert.rejects(access(path.join(dir, 'frames', 'take-a.jpg')))
    await access(path.join(dir, 'videos', 'take-b.mp4'))
    await access(path.join(dir, 'frames', 'take-b.jpg'))

    // 落盘：state.json 里也没有这一版了。
    const saved = JSON.parse(await readFile(path.join(dir, 'state.json'), 'utf8'))
    assert.deepEqual(saved.history.map((entry) => entry.id), ['take-b', 'merge-1', 'take-c'])
    assert.equal(saved.works[0].clips[0].takeId, 'take-b')
    assert.equal(saved.works[0].clips[1].takeId, '')

    // 再删一次：404；方法不对：405；没带 id：404。
    const again = await post(takeRoute, null, 'DELETE', '?id=take-a')
    assert.equal(again.status, 404)
    assert.equal(again.ok, false)
    const wrong = await post(takeRoute, { id: 'take-b' }, 'POST')
    assert.equal(wrong.status, 405)
    const missing = await post(takeRoute, null, 'DELETE')
    assert.equal(missing.status, 404)
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    await rm(dir, { recursive: true, force: true })
  }
})
