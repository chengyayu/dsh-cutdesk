import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { promisify } from 'node:util'
import { apply, canonicalWav, cleanUtterance, energyProfile, mergeCueFragments, parseShotOutput, parseSubtitle, planSegments, planUtterances, probeVideo, snapToDip, splitSentences } from '../index.js'

const execFileAsync = promisify(execFile)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * 参考视频拆解：
 *   1. 「N 段」的切点优先吸附镜头切换，没有切换点就均分，每段至少 0.4 秒；
 *   2. 面板上传 → 关键帧 → 视觉模型写标题/脚本 → 记录可回放、可放回创作区；
 *   3. 删记录时源视频副本和关键帧一起删掉。
 *
 * 切点/抽帧走真实 ffmpeg；机器上没有 ffmpeg 时整条端到端用例跳过。
 */
async function makeVideo(file) {
  const colors = ['0x1b2a4a', '0xb03a2e', '0x2e7d32']
  const args = ['-y', '-hide_banner', '-loglevel', 'error']
  for (const color of colors) {
    args.push('-f', 'lavfi', '-i', `color=c=${color}:s=320x180:d=2`)
  }
  args.push(
    '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0,fps=30[v]',
    '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', file,
  )
  await execFileAsync('ffmpeg', args, { timeout: 60_000 })
  return file
}

async function makePart(file, color, seconds = 2) {
  await execFileAsync('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `color=c=${color}:s=320x180:d=${seconds}`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-an', file,
  ], { timeout: 60_000 })
  return file
}

async function makeAudio(file, seconds = 4) {
  await execFileAsync('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`,
    '-c:a', 'aac', '-b:a', '96k', file,
  ], { timeout: 60_000 })
  return file
}

async function hasFfmpeg() {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 10_000 })
    await execFileAsync('ffprobe', ['-version'], { timeout: 10_000 })
    return true
  } catch {
    return false
  }
}

test('planSegments snaps cuts to scene changes and keeps N segments', () => {
  const plan = planSegments(12, 4, [3.05, 6.0, 9.02])
  assert.equal(plan.length, 4)
  assert.deepEqual(plan.map((part) => [Math.round(part.start * 100), Math.round(part.end * 100)]), [
    [0, 305], [305, 600], [600, 902], [902, 1200],
  ])
  for (const part of plan) assert.ok(part.duration >= 0.4)
})

test('planSegments falls back to an even split without usable scene changes', () => {
  const plan = planSegments(10, 3, [1.2, 8.9])
  assert.deepEqual(plan.map((part) => Math.round(part.start * 100) / 100), [0, 3.33, 6.67])
  const even = planSegments(10, 3)
  assert.deepEqual(even.map((part) => Math.round(part.start * 100) / 100), [0, 3.33, 6.67])
})

test('planSegments keeps a minimum gap even for adjacent scene cuts', () => {
  const plan = planSegments(6, 3, [2, 2.05, 4])
  assert.equal(plan.length, 3)
  for (const part of plan) assert.ok(part.duration >= 0.4, `segment ${part.index} is ${part.duration}s`)
  for (let index = 1; index < plan.length; index += 1) {
    assert.ok(plan[index].start >= plan[index - 1].end - 1e-9)
  }
})

test('planSegments rejects impossible requests', () => {
  assert.throws(() => planSegments(1, 6), /不足 0.4 秒/)
  assert.throws(() => planSegments(10, 1), /2–12/)
  assert.throws(() => planSegments(10, 13), /2–12/)
  assert.throws(() => planSegments(0, 3), /时长/)
})

test('planUtterances merges close speech, drops blips, and pads the boundaries', () => {
  const plan = planUtterances([{ start: 1, end: 5 }, { start: 5.2, end: 9 }, { start: 30, end: 32 }], 40)
  assert.deepEqual(plan, [{ start: 0.88, end: 9.12 }, { start: 29.88, end: 32.12 }])
  // 咳一下、磕一下这种百来毫秒的响动不算一句话。
  assert.deepEqual(planUtterances([{ start: 1, end: 1.1 }, { start: 10, end: 12 }], 30),
    [{ start: 9.88, end: 12.12 }])
})

test('planUtterances splits an unbroken run so one request stays small', () => {
  const plan = planUtterances([{ start: 0, end: 50 }], 60)
  assert.equal(plan.length, 3)
  assert.ok(plan.every((part) => part.end - part.start <= 20.5))
  assert.equal(plan[0].start, 0)
  assert.equal(plan.at(-1).end, 50.12)
})

/** 造一段 16kHz 单声道 PCM：正弦 + 指定时间段的静音凹陷。 */
function makePcm(seconds, dips = []) {
  const rate = 16000
  const buffer = Buffer.alloc(rate * seconds * 2)
  for (let index = 0; index < rate * seconds; index += 1) {
    const time = index / rate
    const muted = dips.some(([from, to]) => time >= from && time < to)
    const value = muted ? 0 : Math.sin(2 * Math.PI * 220 * time) * 0.4
    buffer.writeInt16LE(Math.round(value * 32767), index * 2)
  }
  return buffer
}

test('snapToDip finds the quietest frame near the wanted cut', () => {
  const profile = energyProfile(makePcm(20, [[10, 10.4]]))
  assert.equal(profile.length, 1000)
  assert.equal(snapToDip(profile, 10), 10.01)
  assert.equal(snapToDip(profile, 9, { windowSeconds: 2 }), 10.01)
  assert.equal(snapToDip(new Float32Array(0), 7), 7)
})

test('planUtterances snaps long-run cuts onto energy dips', () => {
  const profile = energyProfile(makePcm(60, [[16, 16.3], [32, 32.3], [48, 48.3]]))
  const snap = (time) => snapToDip(profile, time, { windowSeconds: 3 })
  const plan = planUtterances([{ start: 0, end: 60 }], 60, { snap })
  assert.deepEqual(plan.map((part) => part.end), [16.01, 32.01, 48.01, 60.12])
  // 吸附结果始终落在好不容易才切出的位置时，退回目标点，不要切出一串碎句。
  const guarded = planUtterances([{ start: 0, end: 60 }], 60, { snap: () => 10.01 })
  assert.ok(guarded.every((part) => part.end - part.start >= 6))
})

test('mergeCueFragments rejoins a sentence split by a cut point', () => {
  const merged = mergeCueFragments([
    { start: 0, end: 10, text: '接到反映线索后，检查机关' },
    { start: 10, end: 20, text: '公益诉讼部门前往查验。' },
    { start: 20, end: 30, text: '这些灯确实有问题。' },
    { start: 33, end: 40, text: '间隔太久不拼。' },
  ])
  assert.deepEqual(merged, [
    { start: 0, end: 20, text: '接到反映线索后，检查机关公益诉讼部门前往查验。' },
    { start: 20, end: 30, text: '这些灯确实有问题。' },
    { start: 33, end: 40, text: '间隔太久不拼。' },
  ])
  assert.deepEqual(mergeCueFragments([]), [])
  assert.deepEqual(mergeCueFragments([{ start: 0, end: 1, text: '  ' }]), [])
})

test('splitSentences breaks dialogue after sentence endings', () => {
  assert.deepEqual(splitSentences('爸爸快看。这些灯有问题！好吗？收尾'), ['爸爸快看。', '这些灯有问题！', '好吗？', '收尾'])
  assert.deepEqual(splitSentences('   '), [])
  assert.deepEqual(splitSentences('没有标点'), ['没有标点'])
})

test('planUtterances falls back to fixed windows when no pause was detected', () => {
  assert.deepEqual(planUtterances([], 12), [{ start: 0, end: 12 }])
  assert.equal(planUtterances([], 60).length, 3)
  assert.deepEqual(planUtterances([], 0), [])
})

test('cleanUtterance drops empty noise and keeps real speech', () => {
  assert.equal(cleanUtterance('.这。 爸爸快看'), '这。 爸爸快看')
  assert.equal(cleanUtterance('消费者权益保护法。'), '消费者权益保护法')
  assert.equal(cleanUtterance('   '), '')
  assert.equal(cleanUtterance('。、'), '')
  assert.equal(cleanUtterance(undefined), '')
  assert.equal(cleanUtterance('abc 12'), 'abc 12')
})

test('parseShotOutput tolerates fences and surrounding prose', () => {
  assert.deepEqual(
    parseShotOutput('好的：\n```json\n{"title":"雨夜街头","script":"侦探快步走过积水。"}\n```\n'),
    { title: '雨夜街头', script: '侦探快步走过积水。' },
  )
  assert.deepEqual(parseShotOutput('{"title":"  ","script":"  镜头从低处抬起  "}'),
    { title: '', script: '镜头从低处抬起' })
  assert.throws(() => parseShotOutput('没有 JSON'), /JSON/)
  assert.throws(() => parseShotOutput('{"title": }'), /解析失败/)
  assert.throws(() => parseShotOutput('{"title":"","script":""}'), /都是空的/)
})

test('panel import splits a reference video and the model writes every shot', async (t) => {
  if (!(await hasFfmpeg())) {
    t.skip('ffmpeg/ffprobe not available')
    return
  }
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-breakdown-'))
  const source = path.join(dir, 'reference.mp4')
  await makeVideo(source)
  const routes = new Map()
  const tools = new Map()
  const disposers = []
  const llmCalls = []
  const savedImages = []
  const llm = {
    listProviders: () => [{ id: 'stub', name: 'Stub' }],
    listModels: async () => [{ provider: 'stub', id: 'vision', name: 'Vision', inputModalities: ['text', 'image'] }],
    resolveModelInfo: async () => ({ inputModalities: ['text', 'image'] }),
    prepareCall: async () => ({
      config: { provider: 'stub', model: 'vision', maxTokens: 900 },
      async *stream(options) {
        llmCalls.push(options)
        const hasImage = options.messages?.[0]?.content?.some((part) => part.type === 'image')
        if (hasImage) {
          yield { type: 'text-delta', index: 0, text: '```json\n' }
          yield { type: 'text-delta', index: 0, text: '{"title":"镜头标签","script":"中景跟拍，冷色调。"}\n```' }
        } else {
          // 整体分析：纯文本请求，给 overview + 每段 role。
          yield { type: 'text-delta', index: 0, text: '{"overview":"一条雨夜追逐","beats":[{"index":1,"role":"建立","note":"先给环境"},{"index":2,"role":"动作","note":"冲突升级"}]}' }
        }
        yield { type: 'finish', reason: { kind: 'stop' } }
      },
    }),
  }
  const attachments = {
    saveImage: async ({ data, mediaType }) => {
      savedImages.push({ bytes: data.length, mediaType })
      return { attachmentId: `att-${savedImages.length}`, mediaType, bytes: data.length, width: 1024, height: 576 }
    },
  }
  const agentDefaultModel = { currentSelection: () => ({ provider: 'stub', model: 'vision' }) }

  try {
    apply({
      get: (name) => (name === 'llm' ? llm : name === 'attachments' ? attachments
        : name === 'agentDefaultModel' ? agentDefaultModel
          : name === 'connection' ? { requestRejection: () => undefined } : undefined),
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
        return () => {}
      },
      webServer: { register: (entry) => { routes.set(entry.path, entry) } },
      tools: { register: (definition) => { tools.set(definition.name, definition); return () => {} } },
    }, { dataDir: dir, provider: 'minimax', analysisTimeoutMs: 60_000 })

    const state = async () => (await routes.get('/cutdesk/api/state').resource(
      new Request('http://localhost/cutdesk/api/state'),
    )).json()

    const request = Readable.from([await readFile(source)])
    request.url = 'http://localhost/cutdesk/api/breakdown?name=reference.mp4&segments=2&analyze=1&language=zh&brief=冷色调'
    request.method = 'POST'
    const response = {
      statusCode: 200,
      headers: {},
      setHeader(key, value) { this.headers[key] = value },
      end(text) { this.body = text },
    }
    await routes.get('/cutdesk/api/breakdown').handler(request, response)
    const submitted = JSON.parse(response.body)
    assert.equal(submitted.ok, true)
    assert.equal(submitted.breakdown.status, 'running')
    const id = submitted.breakdown.id

    let current = null
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const snapshot = await state()
      current = (snapshot.breakdowns ?? []).find((item) => item.id === id)
      if (current !== undefined && current.status !== 'running') break
      await sleep(100)
    }
    assert.ok(current, 'breakdown record should exist')
    assert.equal(current.status, 'succeeded')
    assert.equal(current.shots.length, 2)
    // 6 秒视频的切点在 2s/4s；2 段的理想切点是 3s，吸附到最近的 2s 上。
    assert.deepEqual(current.shots.map((shot) => [shot.start, shot.end]), [[0, 2], [2, 6]])
    assert.equal(current.analysis.provider, 'stub')
    for (const shot of current.shots) {
      assert.equal(shot.title, '镜头标签')
      assert.equal(shot.script, '中景跟拍，冷色调。')
      assert.ok(existsSync(shot.keyframePath), 'keyframe should be written')
      assert.match(shot.keyframeUrl, new RegExp(`/cutdesk/breakdown/${id}/frame/`))
    }
    // 一段一次视觉请求 + 一次整体分析；图片只出现在逐段请求里。
    assert.equal(llmCalls.length, 3)
    assert.equal(savedImages.length, 2)
    const overviewCall = llmCalls[2]
    assert.equal(overviewCall.messages[0].content.length, 1)
    assert.equal(overviewCall.messages[0].content[0].type, 'text')
    assert.equal(current.overview, '一条雨夜追逐')
    assert.deepEqual(current.shots.map((shot) => shot.role), ['建立', '动作'])
    assert.equal(savedImages[0].mediaType, 'image/jpeg')
    const firstContent = llmCalls[0].messages[0].content
    assert.equal(firstContent[0].type, 'text')
    assert.match(firstContent[0].text, /冷色调/)
    assert.equal(firstContent[1].type, 'image')
    assert.match(firstContent[1].attachment.attachmentId, /^att-/)

    // 放回创作区：关键帧进首帧库，标题/脚本原样返回。
    const useRequest = Readable.from([Buffer.from(JSON.stringify({ id, index: 1 }))])
    useRequest.url = 'http://localhost/cutdesk/api/breakdown/use'
    useRequest.method = 'POST'
    const useResponse = { statusCode: 200, headers: {}, setHeader(key, value) { this.headers[key] = value }, end(text) { this.body = text } }
    await routes.get('/cutdesk/api/breakdown/use').handler(useRequest, useResponse)
    const used = JSON.parse(useResponse.body)
    assert.equal(used.ok, true)
    assert.equal(used.title, '镜头标签')
    assert.equal(used.script, '中景跟拍，冷色调。')
    assert.match(used.keyframe.name, /镜头2/)

    // 删除：记录、源视频副本、关键帧目录一起清掉。
    const snapshot = await state()
    const imported = snapshot.breakdowns.find((item) => item.id === id)
    const sourceCopy = imported.sourcePath
    const deleteRequest = Readable.from([])
    deleteRequest.url = `http://localhost/cutdesk/api/breakdown?id=${id}`
    deleteRequest.method = 'DELETE'
    const deleteResponse = { statusCode: 200, headers: {}, setHeader(key, value) { this.headers[key] = value }, end(text) { this.body = text } }
    await routes.get('/cutdesk/api/breakdown').handler(deleteRequest, deleteResponse)
    assert.equal(JSON.parse(deleteResponse.body).ok, true)
    assert.equal(existsSync(sourceCopy), false)
    assert.equal((await state()).breakdowns.length, 0)
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    await rm(dir, { recursive: true, force: true })
  }
})

test('breakdown_video tool imports a path, splits without the model, and returns keyframes', async (t) => {
  if (!(await hasFfmpeg())) {
    t.skip('ffmpeg/ffprobe not available')
    return
  }
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-breakdown-tool-'))
  const source = path.join(dir, 'reference.mp4')
  await makeVideo(source)
  const tools = new Map()
  const disposers = []
  try {
    apply({
      get: (name) => (name === 'connection' ? { requestRejection: () => undefined } : undefined),
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
        return () => {}
      },
      webServer: { register: () => () => {} },
      tools: { register: (definition) => { tools.set(definition.name, definition); return () => {} } },
    }, { dataDir: dir, provider: 'minimax', analysisTimeoutMs: 60_000 })

    const result = await tools.get('breakdown_video').execute({
      path: source,
      segments: 3,
      analyze: false,
      wait: true,
    }, {})
    assert.equal(result.status, 'succeeded')
    assert.equal(result.shots.length, 3)
    assert.equal(result.analysisModel, undefined)
    for (const shot of result.shots) {
      assert.equal(shot.title, '')
      assert.equal(shot.script, '')
      assert.ok(existsSync(shot.keyframePath))
    }
    // 原文件不动，拆解在数据目录里留了副本。
    assert.ok(existsSync(source))
    assert.notEqual(result.sourcePath, source)

    const status = await tools.get('breakdown_status').execute({ breakdownId: result.breakdownId }, {})
    assert.equal(status.status, 'succeeded')
    assert.equal(status.shots.length, 3)
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    await rm(dir, { recursive: true, force: true })
  }
})


test('parseSubtitle reads SRT, VTT, and ASS cues', () => {
  const srt = '1\n00:00:01,200 --> 00:00:02,800\n第一句\n\n2\n00:00:03,000 --> 00:00:04,000\n第二句\n'
  assert.deepEqual(parseSubtitle(srt, '.srt'), [
    { start: 1.2, end: 2.8, text: '第一句' },
    { start: 3, end: 4, text: '第二句' },
  ])
  const vtt = 'WEBVTT\n\nNOTE x\n\n00:00:01.500 --> 00:00:02.000\n<i>Hello</i>\n'
  assert.deepEqual(parseSubtitle(vtt, '.vtt'), [{ start: 1.5, end: 2, text: 'Hello' }])
  const ass = '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
    + 'Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,{\\i1}第一句,\\N第二行\n'
  assert.deepEqual(parseSubtitle(ass, '.ass'), [{ start: 1, end: 2.5, text: '第一句, 第二行' }])
  assert.deepEqual(parseSubtitle('not a subtitle', '.srt'), [])
})

test('canonicalWav strips extra chunks and rebuilds a 44-byte header', () => {
  const pcm = Buffer.alloc(32, 7)
  const fmt = Buffer.alloc(16)
  fmt.writeUInt16LE(1, 0)
  fmt.writeUInt16LE(1, 2)
  fmt.writeUInt32LE(16000, 4)
  fmt.writeUInt32LE(32000, 8)
  fmt.writeUInt16LE(2, 12)
  fmt.writeUInt16LE(16, 14)
  // ffmpeg 把源视频的元数据写成 LIST 块，data 因此不在第 36 字节。
  const list = Buffer.concat([Buffer.from('LIST', 'ascii'), Buffer.from([8, 0, 0, 0]),
    Buffer.from('INFOICMT', 'ascii')])
  const data = Buffer.concat([Buffer.from('data', 'ascii'),
    Buffer.from([pcm.length, 0, 0, 0]), pcm])
  const body = Buffer.concat([Buffer.from('WAVE', 'ascii'), Buffer.from('fmt ', 'ascii'),
    Buffer.from([16, 0, 0, 0]), fmt, list, data])
  const input = Buffer.concat([Buffer.from('RIFF', 'ascii'),
    Buffer.from([body.length, 0, 0, 0]), body])

  const out = canonicalWav(input)
  assert.equal(out.length, 44 + pcm.length)
  assert.equal(out.toString('ascii', 0, 4), 'RIFF')
  assert.equal(out.readUInt32LE(4), out.length - 8)
  assert.equal(out.toString('ascii', 12, 16), 'fmt ')
  assert.equal(out.toString('ascii', 36, 40), 'data')
  assert.equal(out.readUInt32LE(40), pcm.length)
  assert.deepEqual(out.subarray(44), pcm)

  // 已经是标准头：原样返回，不重复改写。
  assert.ok(canonicalWav(out).equals(out))
  // 不是 wav / 不是 16kHz 单声道 PCM16：不假装能修，原样返回。
  assert.equal(canonicalWav(Buffer.from('nope')).length, 4)
})

test('planSegments avoids cutting through speech', () => {
  const plan = planSegments(10, 2, [], [{ start: 4.2, end: 6.0 }])
  // 理想切点是 5s，落在台词中间；挪到离它更近的开头 4.2s。
  assert.equal(Math.round(plan[0].end * 100) / 100, 4.2)
  assert.equal(plan[1].start, plan[0].end)
})

test('multi-file import composes video parts, a separate audio track, and subtitle dialogue', async (t) => {
  if (!(await hasFfmpeg())) {
    t.skip('ffmpeg/ffprobe not available')
    return
  }
  const dir = await mkdtemp(path.join(tmpdir(), 't2v-multisource-'))
  const partA = await makePart(path.join(dir, 'a.mp4'), '0x1b2a4a', 2)
  const partB = await makePart(path.join(dir, 'b.mp4'), '0xb03a2e', 2)
  // 音轨故意用 .mp4 封装、并按 video 上传：服务端要按实际流识别成 audio。
  const audio = await makeAudio(path.join(dir, 'track.mp4'), 4)
  const subtitleA = path.join(dir, 'lines-a.srt')
  const subtitleB = path.join(dir, 'lines-b.srt')
  await (await import('node:fs/promises')).writeFile(
    subtitleA,
    '1\n00:00:00,200 --> 00:00:01,500\n第一句台词\n',
    'utf8',
  )
  // 第二段的字幕从 0 开始；合成时应按第一段的时长（2s）整体往后挪。
  await (await import('node:fs/promises')).writeFile(
    subtitleB,
    '1\n00:00:00,200 --> 00:00:01,500\n第二句台词\n',
    'utf8',
  )
  const routes = new Map()
  const disposers = []
  try {
    apply({
      get: (name) => (name === 'connection' ? { requestRejection: () => undefined } : undefined),
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
        return () => {}
      },
      webServer: { register: (entry) => { routes.set(entry.path, entry) } },
      tools: { register: () => () => {} },
    }, { dataDir: dir, provider: 'minimax', analysisTimeoutMs: 60_000 })

    const upload = async (file, { id = '', kind, name }) => {
      const query = new URLSearchParams({ kind, name })
      if (id) query.set('id', id)
      else query.set('draft', '1')
      const req = Readable.from([await readFile(file)])
      req.url = `http://localhost/cutdesk/api/breakdown?${query}`
      req.method = 'POST'
      const res = { statusCode: 200, headers: {}, setHeader(key, value) { this.headers[key] = value }, end(text) { this.body = text } }
      await routes.get('/cutdesk/api/breakdown').handler(req, res)
      return JSON.parse(res.body)
    }
    const post = async (path, body) => {
      const req = Readable.from([Buffer.from(JSON.stringify(body))])
      req.url = `http://localhost${path}`
      req.method = 'POST'
      const res = { statusCode: 200, headers: {}, setHeader(key, value) { this.headers[key] = value }, end(text) { this.body = text } }
      await routes.get(path).handler(req, res)
      return JSON.parse(res.body)
    }

    const first = await upload(partA, { kind: 'video', name: 'a.mp4' })
    assert.equal(first.ok, true)
    assert.equal(first.breakdown.status, 'draft')
    const id = first.breakdown.id
    await upload(partB, { id, kind: 'video', name: 'b.mp4' })
    const withAudio = await upload(audio, { id, kind: 'video', name: '音轨.mp4' })
    assert.equal(withAudio.breakdown.sources.at(-1).kind, 'audio')
    await upload(subtitleA, { id, kind: 'subtitle', name: 'lines-a.srt' })
    const withSub = await upload(subtitleB, { id, kind: 'subtitle', name: 'lines-b.srt' })
    assert.equal(withSub.breakdown.sources.length, 5)

    const started = await post('/cutdesk/api/breakdown/start', {
      id, segments: 2, analyze: 0, overview: 0,
    })
    assert.equal(started.ok, true)
    assert.equal(started.breakdown.status, 'running')

    const state = async () => (await routes.get('/cutdesk/api/state').resource(
      new Request('http://localhost/cutdesk/api/state'),
    )).json()
    let current = null
    for (let attempt = 0; attempt < 300; attempt += 1) {
      const snapshot = await state()
      current = (snapshot.breakdowns ?? []).find((item) => item.id === id)
      if (current !== undefined && current.status !== 'running') break
      await sleep(100)
    }
    assert.equal(current.status, 'succeeded')
    assert.equal(current.shots.length, 2)
    assert.equal(current.sources.length, 5)
    assert.match(current.file, /\.work\.mp4$/)
    assert.equal(current.hasAudio, true)
    assert.equal(current.transcript.length, 2)
    assert.equal(current.transcriptSource, 'subtitle')
    // 第二段的字幕时间轴被挪到了 2.2s 之后，因此落在第二段。
    assert.deepEqual(current.transcript.map((cue) => cue.text), ['第一句台词', '第二句台词'])
    assert.ok(current.transcript[1].start >= 2)
    assert.equal(current.shots[0].dialogue, '第一句台词')
    assert.equal(current.shots[1].dialogue, '第二句台词')
    assert.equal(current.shots[0].hasSpeech, true)
    // 合成出来的工作视频既有画面也有音轨。
    const info = await probeVideo(current.sourcePath)
    assert.equal(info.hasAudio, true)
    assert.ok(info.duration >= 3.5)

    // 删掉记录时，拼好的工作文件和五个来源一起清掉。
    const files = [current.sourcePath, ...current.sources.map((source) => path.join(dir, 'imports', source.file))]
    const deleteReq = Readable.from([])
    deleteReq.url = `http://localhost/cutdesk/api/breakdown?id=${id}`
    deleteReq.method = 'DELETE'
    const deleteRes = { statusCode: 200, headers: {}, setHeader(key, value) { this.headers[key] = value }, end(text) { this.body = text } }
    await routes.get('/cutdesk/api/breakdown').handler(deleteReq, deleteRes)
    assert.equal(JSON.parse(deleteRes.body).ok, true)
    for (const file of files) assert.equal(existsSync(file), false, `${path.basename(file)} should be removed`)
  } finally {
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
    await rm(dir, { recursive: true, force: true })
  }
})
