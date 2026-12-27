/**
 * 成片间 —— Host 半边。
 *
 * 六件事：
 *   1. 把「一句话」提交给视频服务商（MiniMax / 阿里云百炼·万相）的异步接口，支持多模型与按秒估价；
 *   2. 轮询任务、下载 mp4、登记本地历史（成片也是片段的「版本」）；
 *   3. 维护「作品 → 有序片段 → 片段版本」这层结构，并把生成结果挂回发起它的片段；
 *   4. 给面板提供 /cutroom/api/* 与 /cutroom/media/*（媒体支持 Range，可拖进度条）；
 *   5. 用本地 ffmpeg 把多段成片拼成一条、或抽出末帧给下一段做首帧（都不调用视频模型）；
 *   6. 给智能体注册 generate_video / video_status / concat_videos 三个工具。
 *
 * 面板和工具调用的是同一套函数（startJob / awaitJob / mergeClips / snapshot），
 * 不存在「面板一套、工具一套」的业务逻辑。
 */
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, renameSync } from 'node:fs'
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const inject = ['webServer', 'tools']

const ROUTE_BASE = '/cutroom'
const API_BASE = `${ROUTE_BASE}/api`
const MEDIA_BASE = `${ROUTE_BASE}/media`

const DSH_HOME = process.env.DSH_HOME || path.join(homedir(), '.dsh')

/** 可配置项。刻意不导出 Config schema：profile 插件解析不到 schemastery，默认值在这里兜底。 */
const DEFAULTS = {
  /** 数据目录：state.json、videos/ 都放这里。 */
  dataDir: path.join(DSH_HOME, 'cutroom'),
  /** 默认服务商；面板里选过的值会写进 state.json 覆盖它。 */
  provider: 'minimax',
  /** generate_video 默认最多等多久（毫秒）。 */
  maxWaitMs: 10 * 60_000,
  /** 轮询间隔（毫秒）。 */
  pollIntervalMs: 6_000,
  minimaxBaseUrl: 'https://api.minimax.cn',
  minimaxModel: 'MiniMax-H3',
  dashscopeBaseUrl: 'https://dashscope.aliyuncs.com/api/v1',
  dashscopeModel: 'wan3.0-video',
  /** 美元价折算人民币的展示汇率；只影响“约 ¥”估算，不参与实际计费。 */
  usdToCny: 7.2,
  /** 自定义单价覆盖（每秒）：{ minimax: { 'MiniMax-H3': { '768P': 0.5 } } }。 */
  priceOverrides: {},
  /**
   * 参考视频拆解用的视觉模型。留空时依次尝试：当前默认模型 → 第一个声明支持图片输入的已注册模型。
   * 只影响「拆解」里的标题/脚本分析，不影响生成视频用的服务商。
   */
  analysisProvider: '',
  analysisModel: '',
  /** 单次拆解最长等多久（毫秒）；模型按镜头逐个分析，12 段时可能接近这个上限。 */
  analysisTimeoutMs: 5 * 60_000,
  /** 单个上传文件的上限（字节）。多文件导入时每个文件都受这个限制。 */
  breakdownMaxBytes: 512 * 1024 * 1024,
  /** 最多保留多少条拆解记录（含源视频与关键帧文件）。 */
  breakdownLimit: 12,
  /**
   * 可选的本机转写命令：拿到一个 16kHz 单声道 wav 路径（{input} 会被替换），
   * 把带时间码的字幕（SRT/VTT）打到 stdout；留空就不转写，只用导入的字幕。
   * 例：whisper {input} --model base --output_format srt --output_dir /tmp && cat /tmp/audio.srt
   */
  transcribeCommand: '',
}

/**
 * 改名前的旧数据目录（新 → 旧）：
 *   - 0.20 起 `dsh-cutdesk` 改名为 `dsh-cutroom`，数据目录是 `~/.dsh/cutdesk`；
 *   - 0.18 前包名是 `text2video`，数据目录是 `~/.dsh/text2video`。
 */
const LEGACY_DATA_DIRS = [
  path.join(DSH_HOME, 'cutdesk'),
  path.join(DSH_HOME, 'text2video'),
]

/**
 * 只在自己没改过 dataDir、且新目录还不存在时，按从新到旧的顺序整体搬一次，
 * 避免覆盖已有数据。搬不动就留着旧目录：新目录会在保存时重建，旧成片仍在原处。
 */
function migrateLegacyDataDir(dir) {
  if (path.resolve(dir) !== path.resolve(DEFAULTS.dataDir)) return
  if (existsSync(dir)) return
  for (const legacy of LEGACY_DATA_DIRS) {
    if (!existsSync(legacy)) continue
    try {
      renameSync(legacy, dir)
      return
    } catch {
      // 迁移不是启动的必要条件，失败就静默继续。
    }
  }
}

/** MiniMax 错误码 → 人话。 */
const MINIMAX_HINTS = {
  1002: '触发限流，稍后再试',
  1004: '鉴权失败：Key 无效或已撤销',
  1008: '余额或额度不足',
  1026: '内容审核不通过，换个说法再试',
  1045: '同时运行的任务超限，等一会儿再试',
  2013: '请求参数不合法',
  2061: '当前套餐不支持该模型',
  2067: '套餐额度已用完',
  2068: '当前套餐等级不支持该模型',
}

/** 把服务商错误码/信息翻成人话。 */
export function hintFor(code, message = '') {
  const numeric = Number(code)
  if (Number.isInteger(numeric) && MINIMAX_HINTS[numeric]) return MINIMAX_HINTS[numeric]
  const text = String(message)
  const nested = /\((\d{2,5})\)\s*$/.exec(text)
  if (nested) {
    const found = MINIMAX_HINTS[Number(nested[1])]
    if (found) return found
  }
  if (/InvalidApiKey|InvalidParameter|InvalidApi/i.test(text)) return 'Key 无效，或服务商拒绝了这个参数'
  if (/Arrearage|InsufficientBalance|QUOTA|quota/i.test(text)) return '余额或额度不足'
  if (/Throttling|rate limit|too many/i.test(text)) return '触发限流，稍后再试'
  if (/DataInspection|sensitive|审核/i.test(text)) return '内容审核不通过，换个说法再试'
  if (/not supported|不支持/i.test(text)) return '当前账号/套餐不支持这个模型'
  return ''
}

/** 一次 HTTP 调用：统一超时、JSON 解析，返回 `{ ok, status, json }`。 */
async function requestJson(url, { method = 'GET', key, body, headers = {}, timeoutMs = 60_000, signal } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('请求超时')), timeoutMs)
  const composed = signal === undefined ? controller.signal : AbortSignal.any([signal, controller.signal])
  try {
    const response = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${key}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: composed,
    })
    const text = await response.text()
    let json
    try {
      json = text ? JSON.parse(text) : {}
    } catch {
      json = { raw: text.slice(0, 400) }
    }
    return { ok: response.ok, status: response.status, json }
  } finally {
    clearTimeout(timer)
  }
}

/** 把一次失败响应变成带原因的 Error。 */
function apiError(result, fallback) {
  const message = result.json?.error?.message
    ?? result.json?.error?.type
    ?? result.json?.message
    ?? result.json?.base_resp?.status_msg
    ?? fallback
  const code = result.json?.code ?? result.json?.error?.code ?? result.json?.base_resp?.status_code
  const error = new Error(`${message}${result.status ? `（HTTP ${result.status}）` : ''}`)
  error.code = code
  error.hint = hintFor(code, String(message))
  return error
}

/**
 * 服务商 / 模型目录。单价统一按「每秒」计价：MiniMax 为人民币，百炼为美元。
 * 价格取自官方定价页（2026-11-29）：可在配置里用 priceOverrides 覆盖。
 */
const PROVIDER_CATALOG = {
  minimax: {
    label: 'MiniMax',
    keyRef: 'MINIMAX_API_KEY',
    currency: 'CNY',
    baseUrl: 'https://api.minimax.cn',
    docs: 'https://platform.minimax.cn/docs/pricing/overview',
    firstFrame: true,
    reference: true,
    referenceLimit: 9,
    models: {
      'MiniMax-H3': {
        label: 'H3 旗舰',
        note: '画质优先，最高 2K',
        reference: true,
        resolutions: ['768P', '2K'],
        ratios: ['16:9', '9:16', '1:1'],
        durations: [4, 5, 6, 8, 10, 15],
        durationRange: [4, 15],
        defaults: { resolution: '768P', ratio: '9:16', duration: 6 },
        price: { '768P': 0.5, '2K': 0.8 },
      },
      'MiniMax-H3-Highspeed': {
        label: 'H3 极速',
        note: '质量与速度兼顾，不支持 2K',
        reference: true,
        resolutions: ['480P', '768P'],
        ratios: ['16:9', '9:16', '1:1'],
        durations: [4, 5, 6, 8, 10, 15],
        durationRange: [4, 15],
        defaults: { resolution: '768P', ratio: '9:16', duration: 6 },
        price: { '480P': 0.26, '768P': 0.4 },
      },
      'MiniMax-H3-Lite': {
        label: 'H3 轻量',
        note: '成本更低，适合批量尝试',
        reference: true,
        resolutions: ['480P', '768P'],
        ratios: ['16:9', '9:16', '1:1'],
        durations: [4, 5, 6, 8, 10, 15],
        durationRange: [4, 15],
        defaults: { resolution: '768P', ratio: '9:16', duration: 6 },
        price: { '480P': 0.16, '768P': 0.26 },
      },
      'MiniMax-H3-Max': {
        label: 'H3 Max',
        note: '多素材参考，5 秒起',
        reference: true,
        resolutions: ['480P', '768P'],
        ratios: ['16:9', '9:16', '1:1'],
        durations: [5, 6, 8, 10, 15],
        durationRange: [5, 15],
        defaults: { resolution: '768P', ratio: '9:16', duration: 6 },
        price: { '480P': 0.33, '768P': 0.5 },
      },
    },
    /** 成片间（t2va）：content 里 text 必填。 */
    async submit({ prompt, model, baseUrl, key, duration, ratio, resolution, firstFrame, lastFrame, references = [], signal }) {
      const content = [{ type: 'text', text: prompt }]
      // 多模态参考生视频：参考图用 reference_image；与首帧/尾帧互斥，所以不会同时出现。
      for (const ref of references) {
        content.push({ type: 'image_url', image_url: { url: ref.dataUrl }, role: 'reference_image' })
      }
      if (firstFrame) content.push({ type: 'image_url', image_url: { url: firstFrame }, role: 'first_frame' })
      if (lastFrame) content.push({ type: 'image_url', image_url: { url: lastFrame }, role: 'last_frame' })
      const body = {
        model,
        content,
        resolution,
        duration,
        // 首尾帧图生视频的比例由输入图片决定；参考图模式沿用所选比例。
        ratio: firstFrame || lastFrame ? 'adaptive' : ratio,
        aigc_watermark: false,
      }
      const result = await requestJson(`${baseUrl}/v2/video_generation`, { method: 'POST', key, body, signal })
      const taskId = result.json?.task_id
      if (taskId === undefined) throw apiError(result, '提交视频任务失败')
      return String(taskId)
    },
    async poll({ taskId, baseUrl, key, signal }) {
      const result = await requestJson(`${baseUrl}/v2/query/video_generation/${encodeURIComponent(taskId)}`, { key, signal })
      if (!result.ok) throw apiError(result, '查询视频任务失败')
      const task = result.json?.task ?? result.json ?? {}
      const state = String(task.status ?? 'unknown').toLowerCase()
      if (state === 'succeeded') {
        const url = task.content?.url
        if (!url) throw new Error('任务成功但没有返回视频地址')
        return { state: 'succeeded', videoUrl: String(url) }
      }
      if (state === 'failed' || state === 'cancelled') {
        const message = task.error?.message ?? task.error?.type ?? '服务商报告任务失败'
        const code = Number(task.error?.code ?? 0) || undefined
        return { state: 'failed', error: String(message), hint: hintFor(code, String(message)) }
      }
      return { state: 'running' }
    },
  },
  dashscope: {
    label: '阿里云百炼',
    keyRef: 'DASHSCOPE_API_KEY',
    currency: 'USD',
    baseUrl: 'https://dashscope.aliyuncs.com/api/v1',
    docs: 'https://www.alibabacloud.com/help/zh/model-studio/wan3-0-video',
    firstFrame: false,
    reference: true,
    referenceLimit: 10,
    models: {
      'wan3.0-video': {
        label: '万相 3.0',
        note: '全能参考，最长 30 秒',
        reference: true,
        resolutions: ['480P', '720P', '1080P'],
        ratios: ['16:9', '9:16', '1:1'],
        durations: [5, 10, 15, 20, 30],
        durationRange: [2, 30],
        defaults: { resolution: '720P', ratio: '16:9', duration: 10 },
        price: { '480P': 0.041256, '720P': 0.082513, '1080P': 0.165025 },
      },
      'wan3.0-video-prime': {
        label: '万相 3.0 Prime',
        note: '画质更高；资源紧张时按标准版计费',
        reference: true,
        resolutions: ['480P', '720P', '1080P'],
        ratios: ['16:9', '9:16', '1:1'],
        durations: [5, 10, 15, 20, 30],
        durationRange: [2, 30],
        defaults: { resolution: '720P', ratio: '16:9', duration: 10 },
        price: { '480P': 0.0636, '720P': 0.127199, '1080P': 0.254399 },
      },
      'wan2.7-t2v': {
        label: '万相 2.7',
        note: '文生视频，2–15 秒',
        resolutions: ['720P', '1080P'],
        ratios: ['16:9', '9:16', '1:1'],
        durations: [5, 10, 15],
        durationRange: [2, 15],
        defaults: { resolution: '720P', ratio: '16:9', duration: 5 },
        price: { '720P': 0.086012, '1080P': 0.143353 },
      },
    },
    /** 万相：X-DashScope-Async: enable，input.prompt + parameters。 */
    async submit({ prompt, model, baseUrl, key, duration, ratio, resolution, firstFrame, references = [], signal }) {
      if (firstFrame) {
        throw Object.assign(new Error('末帧续拍目前只支持 MiniMax；请把服务商切到 MiniMax'), { status: 400 })
      }
      const input = { prompt }
      if (references.length > 0) {
        // 万相 3.0 全能参考：按数组顺序在提示词里对应图1、图2……
        input.media = references.map((ref) => ({ type: 'reference_image', url: ref.dataUrl }))
      }
      const body = {
        model,
        input,
        parameters: { resolution, ratio, duration, watermark: false, prompt_extend: true },
      }
      const result = await requestJson(`${baseUrl}/services/aigc/video-generation/video-synthesis`, {
        method: 'POST',
        key,
        body,
        headers: { 'X-DashScope-Async': 'enable' },
        signal,
      })
      const taskId = result.json?.output?.task_id
      if (taskId === undefined) throw apiError(result, '提交视频任务失败')
      return String(taskId)
    },
    async poll({ taskId, baseUrl, key, signal }) {
      const result = await requestJson(`${baseUrl}/tasks/${encodeURIComponent(taskId)}`, { key, signal })
      if (!result.ok) throw apiError(result, '查询视频任务失败')
      const output = result.json?.output ?? {}
      const state = String(output.task_status ?? 'UNKNOWN').toUpperCase()
      if (state === 'SUCCEEDED') {
        const url = output.video_url
        if (!url) throw new Error('任务成功但没有返回视频地址')
        return { state: 'succeeded', videoUrl: String(url) }
      }
      if (state === 'FAILED' || state === 'CANCELED' || state === 'UNKNOWN') {
        const message = output.message ?? result.json?.message ?? '服务商报告任务失败'
        const code = output.code ?? result.json?.code
        return { state: 'failed', error: String(message), hint: hintFor(code, String(message)) }
      }
      return { state: 'running' }
    },
  },
}

/** 币种展示信息。 */
const CURRENCIES = {
  CNY: { code: 'CNY', symbol: '¥', name: '人民币' },
  USD: { code: 'USD', symbol: 'US$', name: '美元' },
}

/** 某服务商 / 模型 / 分辨率下的每秒单价；找不到返回 undefined。 */
export function priceOf(provider, model, resolution) {
  const value = PROVIDER_CATALOG[provider]?.models?.[model]?.price?.[resolution]
  return Number.isFinite(Number(value)) ? Number(value) : undefined
}

/** 按秒计价：单价 × 时长，附带按汇率折算的人民币金额。 */
export function estimatePrice(provider, model, resolution, duration, { fx = DEFAULTS.usdToCny } = {}) {
  const def = PROVIDER_CATALOG[provider]
  const unitPrice = priceOf(provider, model, resolution)
  const seconds = Number(duration)
  if (def === undefined || unitPrice === undefined || !Number.isFinite(seconds) || seconds <= 0) return undefined
  const amount = Math.round(unitPrice * seconds * 1e6) / 1e6
  const rate = Number.isFinite(Number(fx)) && Number(fx) > 0 ? Number(fx) : DEFAULTS.usdToCny
  const cny = def.currency === 'USD' ? Math.round(amount * rate * 1e6) / 1e6 : amount
  return {
    currency: def.currency,
    unitPrice,
    seconds,
    amount,
    cny,
    fx: def.currency === 'USD' ? rate : undefined,
  }
}

/** 金额格式化：¥2.00 / US$0.0825。 */
export function formatMoney(currency, amount, digits = 2) {
  const value = Number(amount)
  if (!Number.isFinite(value)) return ''
  const symbol = CURRENCIES[currency]?.symbol ?? ''
  return `${symbol}${value.toFixed(digits)}`
}

/** 按配置生成运行期目录：应用默认模型与 priceOverrides。 */
export function createCatalog(settings = {}) {
  const options = { ...DEFAULTS, ...settings }
  const overrides = options.priceOverrides && typeof options.priceOverrides === 'object' ? options.priceOverrides : {}
  const catalog = {}
  for (const [providerId, provider] of Object.entries(PROVIDER_CATALOG)) {
    const models = {}
    for (const [modelId, model] of Object.entries(provider.models)) {
      const custom = overrides[providerId]?.[modelId]
      const price = custom && typeof custom === 'object' ? { ...model.price, ...custom } : model.price
      models[modelId] = { ...model, price }
    }
    const wanted = providerId === 'minimax' ? options.minimaxModel
      : providerId === 'dashscope' ? options.dashscopeModel : ''
    catalog[providerId] = {
      ...provider,
      models,
      defaultModel: models[wanted] ? wanted : Object.keys(models)[0],
    }
  }
  return catalog
}

/** 解析单段 Range；非法 → 整段 200，越界 → 416。 */
export function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header ?? '').trim())
  if (!match) return null
  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return null
  if (rawStart === '') {
    const tail = Number(rawEnd)
    if (!Number.isFinite(tail) || tail <= 0) return null
    return { start: Math.max(0, size - tail), end: size - 1 }
  }
  const start = Number(rawStart)
  if (!Number.isFinite(start)) return null
  if (start >= size) return { unsatisfiable: true }
  const end = rawEnd === '' ? size - 1 : Number(rawEnd)
  if (!Number.isFinite(end) || start > end) return null
  return { start, end: Math.min(end, size - 1) }
}

/** 提示词 → 文件名片段。按码点截断，别把 emoji 劈成两半。 */
export function slugOf(text, fallback = 'clip') {
  const cleaned = String(text ?? '')
    .replace(/[\\/:*?"<>|\s\u0000-\u001f]+/gu, '-')
    .replace(/\.{2,}/gu, '-')
    .replace(/-{2,}/gu, '-')
    .replace(/^-+|-+$/gu, '')
  const slug = Array.from(cleaned).slice(0, 24).join('').replace(/^-+|-+$/gu, '')
  return slug || fallback
}

/** 时间戳文件名：20261128-020500-提示词-abcdef12.mp4 */
function fileNameFor(job) {
  const date = new Date(job.createdAt)
  const pad = (value) => String(value).padStart(2, '0')
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `${stamp}-${slugOf(job.prompt)}-${job.id}.mp4`
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(finish, ms)
    function finish() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    if (signal?.aborted) finish()
    else signal?.addEventListener('abort', finish, { once: true })
  })
}

// ---------------------------------------------------------------- 本地拼接
/** ffmpeg/ffprobe 的常见安装位置；找不到就退回 PATH。 */
const FFMPEG_CANDIDATES = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg']
const FFPROBE_CANDIDATES = ['/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe', '/usr/bin/ffprobe']

export function resolveTool(candidates, name) {
  for (const candidate of candidates) if (existsSync(candidate)) return candidate
  return name
}

/** 跑一个本地命令，统一超时与错误信息（不把整段 stderr 甩给用户）。 */
function runTool(file, args, { signal, timeoutMs = 10 * 60_000, cwd } = {}) {
  return new Promise((resolve, reject) => {
    execFileAsync(file, args, { signal, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, cwd })
      .then(({ stdout, stderr }) => resolve({ stdout, stderr }))
      .catch((error) => {
        if (error?.code === 'ENOENT') {
          const missing = new Error('本机没有 ffmpeg/ffprobe：请先安装（brew install ffmpeg）')
          missing.status = 503
          reject(missing)
          return
        }
        const detail = String(error?.stderr ?? '').trim().split('\n').filter(Boolean).slice(-2).join(' ')
        const wrapped = new Error(detail || String(error?.message ?? error))
        wrapped.code = error?.code
        reject(wrapped)
      })
  })
}

/** 读出视频的宽高、时长、帧率、有没有音轨。 */
export async function probeMedia(file, { ffprobe, signal } = {}) {
  const binary = ffprobe ?? resolveTool(FFPROBE_CANDIDATES, 'ffprobe')
  const { stdout } = await runTool(binary, [
    '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file,
  ], { signal, timeoutMs: 60_000 })
  let info
  try {
    info = JSON.parse(stdout)
  } catch {
    throw new Error(`ffprobe 返回的不是 JSON：${path.basename(file)}`)
  }
  const streams = Array.isArray(info?.streams) ? info.streams : []
  const video = streams.find((stream) => stream.codec_type === 'video')
  const audio = streams.find((stream) => stream.codec_type === 'audio')
  const duration = Number(info?.format?.duration ?? video?.duration ?? audio?.duration ?? 0)
  const [num, den] = String(video?.avg_frame_rate ?? '30/1').split('/').map(Number)
  const fps = Number.isFinite(num) && Number.isFinite(den) && den > 0 ? num / den : 30
  const videoDuration = Number(video?.duration)
  return {
    file,
    width: Number(video?.width) || 0,
    height: Number(video?.height) || 0,
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    videoDuration: Number.isFinite(videoDuration) && videoDuration > 0 ? videoDuration : (Number.isFinite(duration) && duration > 0 ? duration : 0),
    hasVideo: video !== undefined,
    hasAudio: audio !== undefined,
    codec: String(video?.codec_name ?? ''),
    fps: Number.isFinite(fps) && fps > 0 ? fps : 30,
  }
}

/** 单个视频的探测：沿用原来的「没有视频流就报错」。 */
export async function probeVideo(file, options = {}) {
  const info = await probeMedia(file, options)
  if (!info.hasVideo) throw new Error(`没有视频流：${path.basename(file)}`)
  return info
}

/**
 * 把多段 mp4 按顺序拼成一段。
 *
 * 每段先归一化到目标画幅（缩放 + 补黑边）、30fps、48kHz 立体声，
 * 再用 concat demuxer 复制拼接；复制失败时退回重编码。全程本地 CPU，
 * 不调用任何视频模型，也不产生服务商费用。
 */
export async function concatClips({ inputs, output, workDir, targetWidth, targetHeight, fps = 30, ffmpeg, ffprobe, signal } = {}) {
  if (!Array.isArray(inputs) || inputs.length < 2) throw new Error('至少需要 2 段视频')
  const binary = ffmpeg ?? resolveTool(FFMPEG_CANDIDATES, 'ffmpeg')
  const probeBin = ffprobe ?? resolveTool(FFPROBE_CANDIDATES, 'ffprobe')
  await mkdir(workDir, { recursive: true })

  const infos = []
  for (const input of inputs) infos.push(await probeVideo(input, { ffprobe: probeBin, signal }))

  const even = (value) => Math.max(2, Math.round(Number(value) / 2) * 2)
  const width = even(targetWidth ?? infos[0].width)
  const height = even(targetHeight ?? infos[0].height)
  const parts = []

  const expectedDurations = []
  for (const [index, info] of infos.entries()) {
    const part = `part-${index}.mp4`
    const filter = `scale=${width}:${height}:force_original_aspect_ratio=decrease,`
      + `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${fps},format=yuv420p`
    // 归一化后的时长按 30fps 对齐；-t + apad 让音频和画面同长，
    // 不会出现「音频短就把画面截短」或「apad 把音频拖长」两种偏差。
    const frames = Math.max(1, Math.ceil((info.videoDuration || info.duration) * fps))
    const clipDuration = frames / fps
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', info.file]
    if (!info.hasAudio) {
      args.push('-f', 'lavfi', '-t', String(clipDuration), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000')
    }
    args.push(
      '-map', '0:v:0', '-map', info.hasAudio ? '0:a:0' : '1:a:0',
      '-vf', filter,
      '-af', `apad=whole_dur=${clipDuration}`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
      '-t', String(clipDuration), '-movflags', '+faststart', part,
    )
    await runTool(binary, args, { signal, cwd: workDir })
    parts.push(part)
    expectedDurations.push(clipDuration)
  }

  await writeFile(path.join(workDir, 'concat.txt'), parts.map((part) => `file '${part}'`).join('\n') + '\n', 'utf8')
  const expected = expectedDurations.reduce((sum, value) => sum + value, 0)

  const copy = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'concat.txt', '-c', 'copy', '-movflags', '+faststart', output]
  try {
    await runTool(binary, copy, { signal, cwd: workDir })
  } catch {
    const reencode = [
      '-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'concat.txt',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', output,
    ]
    await runTool(binary, reencode, { signal, cwd: workDir })
  }

  const result = await probeVideo(output, { ffprobe: probeBin, signal })
  const tolerance = Math.max(0.5, expected * 0.05)
  if (!(result.duration > 0) || Math.abs(result.duration - expected) > tolerance) {
    throw new Error(`拼接结果时长异常：期望 ${expected.toFixed(1)}s，实际 ${result.duration.toFixed(1)}s`)
  }
  return { duration: result.duration, width: result.width, height: result.height, expectedDuration: expected, clips: infos }
}

/** 抽出视频最后一帧为 jpg（续拍的首帧）。-update 1 保证留下的是最后解码的那一帧。 */
export async function extractLastFrame({ input, output, ffmpeg, signal } = {}) {
  const binary = ffmpeg ?? resolveTool(FFMPEG_CANDIDATES, 'ffmpeg')
  await mkdir(path.dirname(output), { recursive: true })
  const attempt = async (sseof) => {
    await rm(output, { force: true }).catch(() => {})
    await runTool(binary, [
      '-y', '-hide_banner', '-loglevel', 'error', '-sseof', sseof, '-i', input,
      '-update', '1', '-q:v', '2', output,
    ], { signal })
    const info = await stat(output).catch(() => null)
    return info !== null && info.size > 0
  }
  // 正常视频取最后 0.25s；极低帧率的片段可能这段里没有帧，退到最后一秒。
  if (!(await attempt('-0.25'))) {
    if (!(await attempt('-1'))) throw new Error(`没能从视频里抽出末帧：${path.basename(input)}`)
  }
  return output
}

// ---------------------------------------------------------------- 参考视频拆解
/** 参考视频拆解可以一起导入的音频与字幕格式（视频格式见 apply 里的 VIDEO_EXTENSIONS）。 */
export const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.wma', '.aiff'])
export const SUBTITLE_EXTENSIONS = new Set(['.srt', '.vtt', '.ass', '.ssa'])
const MAX_CUES = 600
const MAX_CUE_TEXT = 200

/**
 * 把一条参考视频按「N 段」切开：优先把切点吸附到检测到的镜头切换上，
 * 附近没有切换点就均分；每段至少 0.4 秒，避免切出无法播放的碎片。
 *
 * @param {number} duration 视频总时长（秒）。
 * @param {number} count 目标段数 2–12。
 * @param {number[]} sceneTimes 检测到的镜头切换时间点（秒）。
 * @param {{start:number,end:number}[]} speech 检测到的「有人声」区间（秒）。
 *   切点落在说话中间时，优先挪到这句话的开头或结尾，避免把一句台词切成两半。
 * @returns {{index:number,start:number,end:number,duration:number}[]}
 */
export function planSegments(duration, count, sceneTimes = [], speech = []) {
  const total = Number(duration)
  const n = Number(count)
  if (!Number.isFinite(total) || total <= 0) throw Object.assign(new Error('读不出视频时长'), { status: 400 })
  if (!Number.isInteger(n) || n < 2 || n > 12) throw Object.assign(new Error('分段数必须是 2–12 的整数'), { status: 400 })
  const minGap = Math.max(0.4, (total / n) * 0.25)
  if (total < minGap * n || total / n < 0.4) {
    throw Object.assign(new Error(`视频只有 ${total.toFixed(1)} 秒，切 ${n} 段时每段不足 0.4 秒`), { status: 400 })
  }

  const target = total / n
  const candidates = (Array.isArray(sceneTimes) ? sceneTimes : [])
    .map((time) => Number(time))
    .filter((time) => Number.isFinite(time) && time > 0 && time < total)
    .sort((a, b) => a - b)
  const used = new Set()
  // 每个理想切点找一个最近的、还没被占用的镜头切换；超出容差就留在均分位置。
  const tolerance = Math.min(target * 0.4, 4)
  const picked = []
  for (let index = 1; index < n; index += 1) {
    const ideal = target * index
    let bestIndex = -1
    let bestDistance = Infinity
    for (const [candidateIndex, time] of candidates.entries()) {
      if (used.has(candidateIndex)) continue
      const distance = Math.abs(time - ideal)
      if (distance < bestDistance) {
        bestDistance = distance
        bestIndex = candidateIndex
      }
    }
    if (bestIndex >= 0 && bestDistance <= tolerance) {
      used.add(bestIndex)
      picked.push(candidates[bestIndex])
    } else {
      picked.push(ideal)
    }
  }

  // 台词完整优先：切点如果落在说话中间，挪到这句话的头或尾（最多挪 1.6 秒）。
  const voices = (Array.isArray(speech) ? speech : [])
    .map((part) => ({ start: Number(part?.start), end: Number(part?.end) }))
    .filter((part) => Number.isFinite(part.start) && Number.isFinite(part.end) && part.end > part.start)
  const snapped = picked.map((cut) => snapCutToSpeech(cut, voices, total))

  // 排序后夹到合法区间：每段至少 minGap，最后一段也留足。
  const cuts = []
  let previous = 0
  for (const [index, value] of snapped.entries()) {
    const remaining = n - 1 - index
    const lower = previous + minGap
    const upper = total - minGap * (remaining + 1)
    const cut = Math.min(Math.max(value, lower), Math.max(lower, upper))
    cuts.push(cut)
    previous = cut
  }

  const bounds = [0, ...cuts, total]
  return bounds.slice(0, -1).map((start, index) => ({
    index,
    start,
    end: bounds[index + 1],
    duration: bounds[index + 1] - start,
  }))
}

/** 切点落在人声区间内时，选离它更近的一端；太远就保留原切点。 */
function snapCutToSpeech(cut, speech, total) {
  for (const part of speech) {
    if (!(cut > part.start + 0.06 && cut < part.end - 0.06)) continue
    const candidates = [part.start, part.end].filter((time) => time > 0.3 && time < total - 0.3)
    if (candidates.length === 0) return cut
    const best = candidates.reduce((left, right) => (Math.abs(right - cut) < Math.abs(left - cut) ? right : left))
    return Math.abs(best - cut) <= 1.6 ? best : cut
  }
  return cut
}

/**
 * 用 ffmpeg 的 scene 分数找镜头切换点：缩到 320 宽再比较相邻帧，
 * 长视频也能跑得动。返回切换时间点（秒），检测失败时返回空数组（调用方退回均分）。
 */
export async function detectScenes({ input, ffmpeg, signal, threshold = 0.3 } = {}) {
  const binary = ffmpeg ?? resolveTool(FFMPEG_CANDIDATES, 'ffmpeg')
  try {
    const { stderr } = await runTool(binary, [
      '-hide_banner', '-nostdin', '-loglevel', 'info', '-i', input,
      '-an', '-vf', `scale=320:-2,select='gt(scene,${threshold})',showinfo`,
      '-f', 'null', '-',
    ], { signal, timeoutMs: 20 * 60_000 })
    const times = []
    for (const line of String(stderr).split('\n')) {
      const match = /pts_time:\s*([0-9]+(?:\.[0-9]+)?)/.exec(line)
      if (match) times.push(Number(match[1]))
    }
    return [...new Set(times)].sort((a, b) => a - b)
  } catch {
    // 场景检测是锦上添花：失败就按时间均分，不阻塞拆解。
    return []
  }
}

/** 抽出某一段的关键帧：1024 宽、保持画幅，既够模型看也够当首帧。 */
export async function extractFrameAt({ input, output, time, ffmpeg, signal, width = 1024 } = {}) {
  const binary = ffmpeg ?? resolveTool(FFMPEG_CANDIDATES, 'ffmpeg')
  await mkdir(path.dirname(output), { recursive: true })
  await rm(output, { force: true }).catch(() => {})
  await runTool(binary, [
    '-y', '-hide_banner', '-nostdin', '-loglevel', 'error',
    '-ss', String(Math.max(0, Number(time) || 0)), '-i', input,
    '-frames:v', '1', '-an', '-vf', `scale=${width}:-2`, '-q:v', '2', output,
  ], { signal, timeoutMs: 120_000 })
  const info = await stat(output).catch(() => null)
  if (info === null || info.size === 0) throw new Error('没能抽出这一段的关键帧')
  return output
}

/**
 * 把一段 PCM 包成标准 44 字节头的 16kHz 单声道 wav。
 * @param {Buffer} pcm 小端 PCM16 采样
 * @returns {Buffer} 可以直接喂给转写服务的 wav
 */
export function wavFromPcm(pcm) {
  const bytes = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm ?? [])
  const audio = bytes.subarray(0, bytes.length - (bytes.length % 2))
  const head = Buffer.alloc(44)
  head.write('RIFF', 0, 'ascii')
  head.writeUInt32LE(36 + audio.length, 4)
  head.write('WAVE', 8, 'ascii')
  head.write('fmt ', 12, 'ascii')
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(16000, 24)
  head.writeUInt32LE(32000, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36, 'ascii')
  head.writeUInt32LE(audio.length, 40)
  return Buffer.concat([head, audio])
}

/**
 * 把 ffmpeg 写出的 wav 收成「标准 44 字节头 + PCM」。
 *
 * ffmpeg 会把源文件的元数据（比如 LIST/INFO 里的 com.apple.quicktime 串）
 * 一起写进 wav，data 块就不在第 36 字节了；语音转写服务的 WAV 校验要求
 * 严格的 canonical 形状（RIFF/fmt(16)/PCM/16kHz/mono/16bit/data 紧跟在 36），
 * 不收拾就会被判成 Invalid speech WAV。这里只保留 fmt 和 data，其余块全部丢掉。
 *
 * @param {Buffer} buffer ffmpeg 写出的 wav
 * @returns {Buffer} 标准头 wav；不是 PCM16 或压根没有 fmt/data 时原样返回
 */
export function canonicalWav(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer ?? [])
  if (bytes.length < 44) return bytes
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') return bytes
  let format
  let data
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const id = bytes.toString('ascii', offset, offset + 4)
    const size = bytes.readUInt32LE(offset + 4)
    const body = offset + 8
    if (id === 'fmt ' && size >= 16) format = bytes.subarray(body, Math.min(body + size, bytes.length))
    if (id === 'data') {
      data = bytes.subarray(body, Math.min(body + size, bytes.length))
      break
    }
    offset = body + size + (size % 2)
  }
  if (format === undefined || data === undefined || format.length < 16) return bytes
  if (format.readUInt16LE(0) !== 1 || format.readUInt16LE(2) !== 1) return bytes
  if (format.readUInt32LE(4) !== 16000 || format.readUInt16LE(14) !== 16) return bytes
  return wavFromPcm(data)
}

/** 抽出一段 16kHz 单声道 wav：本地语音转写只吃这个形状。 */
export async function extractAudioWav({ input, output, start, duration, ffmpeg, signal } = {}) {
  const binary = ffmpeg ?? resolveTool(FFMPEG_CANDIDATES, 'ffmpeg')
  await mkdir(path.dirname(output), { recursive: true })
  await rm(output, { force: true }).catch(() => {})
  await runTool(binary, [
    '-y', '-hide_banner', '-nostdin', '-loglevel', 'error',
    '-ss', String(Math.max(0, Number(start) || 0)), '-t', String(Math.max(0.2, Number(duration) || 0)),
    '-i', input, '-vn', '-map_metadata', '-1', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', output,
  ], { signal, timeoutMs: 120_000 })
  const info = await stat(output).catch(() => null)
  if (info === null || info.size <= 44) throw new Error('这一段没有可转写的声音')
  // 源文件带元数据时 ffmpeg 会多写 LIST 块，转写服务只认标准 44 字节头。
  const raw = await readFile(output)
  const canonical = canonicalWav(raw)
  if (!canonical.equals(raw)) await writeFile(output, canonical)
  if (canonical.length <= 44) throw new Error('这一段没有可转写的声音')
  return output
}

/** 按时间范围把参考视频切成一段可播放的 mp4（本地重编码，准确到帧）。 */
export async function cutClipFile({ input, output, start, duration, ffmpeg, signal } = {}) {
  const binary = ffmpeg ?? resolveTool(FFMPEG_CANDIDATES, 'ffmpeg')
  await mkdir(path.dirname(output), { recursive: true })
  await rm(output, { force: true }).catch(() => {})
  await runTool(binary, [
    '-y', '-hide_banner', '-nostdin', '-loglevel', 'error',
    '-ss', String(Math.max(0, Number(start) || 0)), '-i', input,
    '-t', String(Math.max(0.1, Number(duration) || 0.1)),
    '-map', '0:v:0', '-map', '0:a?',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-avoid_negative_ts', 'make_zero',
    output,
  ], { signal, timeoutMs: 20 * 60_000 })
  const info = await stat(output).catch(() => null)
  if (info === null || info.size === 0) throw new Error('切片段失败：没有生成文件')
  return output
}

/** 拆解分析用的提示词。标题只要画面标签，脚本要能直接喂回文生视频模型。 */
export function shotPrompts({ language = 'zh', index, count, start, end, duration, brief = '', dialogue = '', hasSpeech = false, transcriptSource = '' } = {}) {
  const range = `${start.toFixed(2)}–${end.toFixed(2)} 秒（${duration.toFixed(2)} 秒）`
  const line = String(dialogue ?? '').trim()
  const english = String(language).toLowerCase().startsWith('en')
  if (english) {
    const audio = line
      ? `Dialogue heard in this shot (for meaning and tone only; never quote it): ${line}`
      : hasSpeech
        ? 'This shot has audio activity (possibly speech), but its dialogue was not transcribed. Do not invent any lines.'
        : 'This shot has no dialogue.'
    return {
      system: [
        'You are a short-video shot planner. You receive the keyframe of one shot from a reference video and where it sits in that video.',
        'Write two things that let a text-to-video model recreate a similar shot:',
        '1. title: a short label of what the frame shows, at most 8 words. No quotes, no trailing period, no shot number.',
        '2. script: a 60–120 word shot script usable as a text-to-video prompt. Cover subject and action, shot size and camera position, camera movement, light and color, setting, and style. Never mention the reference video or the keyframe, and do not describe cuts or transitions.',
        'If dialogue is given, use it only to understand the scene and the performance; do not repeat the line, quote it, or write subtitles. Never invent dialogue that is not in the input.',
        'Return only JSON: {"title":"…","script":"…"}',
      ].join('\n'),
      user: [
        `Reference video: ${count} shots in total. This is shot ${index + 1}: ${range}.`,
        brief ? `Creative direction: ${brief}` : '',
        audio,
        'The keyframe is attached.',
      ].filter(Boolean).join('\n'),
    }
  }
  const audio = line
    ? `这一段的台词（只用来理解内容与语气，不要复述、不要当字幕写）：${line}`
    : hasSpeech
      ? '这一段有声音（可能是对白，但台词没有转写）：脚本只写画面与表演，不要编造具体台词。'
      : '这一段没有对白。'
  return {
    system: [
      '你是一位短视频分镜师。用户给你一条参考视频里某个镜头的关键帧，以及这个镜头在参考片里的位置。',
      '请写两样东西，让文生视频模型能照着重新创作一条类似的镜头：',
      '1. title：这个画面的一句话标签，不超过 16 个汉字；不要引号、不要句号、不要「镜头N」。',
      '2. script：一段 100–180 字的拍摄脚本，可以直接当作文生视频的提示词。要写清主体与动作、景别与机位、镜头运动、光线与色彩、场景与时代/风格；不要提「参考视频」「关键帧」「这一段」，也不要写剪辑点或转场。',
      '如果给了台词：只用它理解人物在说什么、什么情绪，让表演描述与台词贴合；不要复述台词、不要写成字幕，也不要编造输入里没有的台词。',
      '只输出 JSON：{"title":"…","script":"…"}',
    ].join('\n'),
    user: [
      `参考视频共 ${count} 段。这是第 ${index + 1} 段：${range}。`,
      brief ? `创作方向：${brief}` : '',
      audio,
      '关键帧画面如下。',
    ].filter(Boolean).join('\n'),
  }
}

/** 解析模型输出里的 { title, script }；容忍 ```json 围栏和前后废话。 */
export function parseShotOutput(text) {
  const cleaned = String(text ?? '').replace(/```[a-zA-Z]*/gu, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('模型没有返回 JSON')
  let parsed
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    throw new Error('模型返回的 JSON 解析失败')
  }
  const title = String(parsed?.title ?? '').replace(/\s+/gu, ' ').trim().slice(0, 60)
  const script = String(parsed?.script ?? '').replace(/\s+\n/gu, '\n').trim().slice(0, 2000)
  if (!title && !script) throw new Error('模型返回的标题和脚本都是空的')
  return { title, script }
}

/**
 * 字幕文件 → 时间轴台词。支持 SRT / WebVTT / ASS / SSA：
 * 只取时间码和文本，样式指令一律丢掉。台词是拆解里的「对白」来源，
 * 和画面分开存，避免脚本凭空编台词。
 *
 * @param {string|Buffer} input 字幕内容（Buffer 时自动试 UTF-8 / GBK）。
 * @param {string} ext 扩展名，决定解析器。
 * @returns {{start:number,end:number,text:string}[]}
 */
export function parseSubtitle(input, ext = '.srt') {
  const source = (Buffer.isBuffer(input) ? decodeSubtitle(input) : String(input ?? ''))
    .replace(/^\uFEFF/u, '')
    .replace(/\r\n?/g, '\n')
  const suffix = String(ext ?? '').toLowerCase()
  const cues = []
  if (suffix === '.ass' || suffix === '.ssa') {
    for (const raw of source.split('\n')) {
      const line = raw.trim()
      if (!/^Dialogue\s*:/i.test(line)) continue
      const parts = line.slice(line.indexOf(':') + 1).split(',')
      if (parts.length < 10) continue
      const start = subtitleTime(parts[1])
      const end = subtitleTime(parts[2])
      const text = cleanCue(parts.slice(9).join(','))
      if (Number.isFinite(start) && Number.isFinite(end) && end > start && text) {
        cues.push({ start, end, text })
      }
    }
  } else {
    let start = null
    let end = null
    let buffer = []
    const flush = () => {
      if (start !== null && end !== null && end > start) {
        const text = cleanCue(buffer.join(' '))
        if (text) cues.push({ start, end, text })
      }
      start = null
      end = null
      buffer = []
    }
    for (const raw of source.split('\n')) {
      const line = raw.trim()
      const match = /^([0-9]{1,2}:[0-9]{2}:[0-9]{2}[.,][0-9]{1,3})\s*-->\s*([0-9]{1,2}:[0-9]{2}:[0-9]{2}[.,][0-9]{1,3})/.exec(line)
      if (match !== null) {
        flush()
        start = subtitleTime(match[1])
        end = subtitleTime(match[2])
        continue
      }
      if (start === null) continue
      if (line === '') { flush(); continue }
      if (/^[0-9]+$/.test(line)) continue
      if (/^(WEBVTT|NOTE\b|STYLE\b|REGION\b|Kind\s*:|Language\s*:)/i.test(line)) continue
      buffer.push(line)
    }
    flush()
  }
  const seen = new Set()
  return cues
    .filter((cue) => {
      const key = `${cue.start.toFixed(2)}:${cue.end.toFixed(2)}:${cue.text}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .slice(0, MAX_CUES)
    .map((cue) => ({ ...cue, text: cue.text.slice(0, MAX_CUE_TEXT) }))
}

function decodeSubtitle(bytes) {
  const utf8 = new TextDecoder('utf-8').decode(bytes)
  if (!utf8.includes('\uFFFD')) return utf8
  try {
    return new TextDecoder('gbk').decode(bytes)
  } catch {
    return utf8
  }
}

function subtitleTime(value) {
  const match = /^(\d{1,2}):(\d{2}):(\d{2})[.,](\d{1,3})$/.exec(String(value ?? '').trim())
  if (match === null) return NaN
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
    + Number(match[4].padEnd(3, '0')) / 1000
}

function cleanCue(value) {
  return String(value ?? '')
    .replace(/\{[^}]*\}/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\\N/gi, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
}

/**
 * 用 ffmpeg 的 silencedetect 找「有人在说话」的区间。
 * 没有音轨或检测失败时返回空数组：切点退回镜头切换/均分，不阻塞拆解。
 */
export async function detectSpeech({ input, ffmpeg, signal, duration = 0, noise = '-32dB', minSilence = 0.35 } = {}) {
  const binary = ffmpeg ?? resolveTool(FFMPEG_CANDIDATES, 'ffmpeg')
  let stderr = ''
  try {
    ;({ stderr } = await runTool(binary, [
      '-hide_banner', '-nostdin', '-loglevel', 'info', '-i', input,
      '-vn', '-af', `silencedetect=noise=${noise}:d=${minSilence}`, '-f', 'null', '-',
    ], { signal, timeoutMs: 20 * 60_000 }))
  } catch {
    return []
  }
  const end = Number(duration) > 0 ? Number(duration) : 0
  if (end <= 0) return []
  const events = []
  for (const line of String(stderr).split('\n')) {
    const start = /silence_start:\s*(-?[0-9.]+)/.exec(line)
    if (start !== null) events.push({ type: 'start', at: Math.max(0, Number(start[1])) })
    const stop = /silence_end:\s*([0-9.]+)/.exec(line)
    if (stop !== null) events.push({ type: 'end', at: Number(stop[1]) })
  }
  const speech = []
  let cursor = 0
  for (const event of events) {
    if (event.type === 'start') {
      if (event.at > cursor + 0.08) speech.push({ start: Math.round(cursor * 100) / 100, end: Math.round(event.at * 100) / 100 })
      continue
    }
    cursor = event.at
  }
  if (cursor < end - 0.08) speech.push({ start: Math.round(cursor * 100) / 100, end: Math.round(end * 100) / 100 })
  return speech.filter((part) => part.end > part.start)
}

/**
 * 把 16kHz 单声道 PCM 压成一条能量曲线，每帧一个 RMS。
 *
 * 铺了背景音乐的片子几乎没有「静音」，silencedetect 找不到停顿；但两句话之间
 * 总还有一个几十毫秒的能量凹陷。切句时把切点挪到最近的凹陷上，比按固定秒数
 * 硬切要少把句子拦腰截断。
 *
 * @param {Buffer} pcm 小端 PCM16 采样
 * @param {number} hopSeconds 每帧时长
 * @returns {Float32Array} 每帧的 RMS（0–1）
 */
export function energyProfile(pcm, hopSeconds = 0.02) {
  const bytes = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm ?? [])
  const samples = Math.floor(bytes.length / 2)
  const hop = Math.max(1, Math.round(16000 * hopSeconds))
  const frames = Math.max(0, Math.floor(samples / hop))
  const profile = new Float32Array(frames)
  for (let frame = 0; frame < frames; frame += 1) {
    let sum = 0
    const base = frame * hop
    for (let index = 0; index < hop; index += 1) {
      const value = bytes.readInt16LE((base + index) * 2) / 32768
      sum += value * value
    }
    profile[frame] = Math.sqrt(sum / hop)
  }
  return profile
}

/**
 * 在目标时间附近找一个能量最低点当切点。
 * @param {Float32Array} profile energyProfile 的输出
 * @param {number} time 期望的切点（秒）
 * @param {{hopSeconds?:number,windowSeconds?:number}} options 帧长与搜索半径
 * @returns {number} 吸附后的切点（秒）；曲线为空时原样返回
 */
export function snapToDip(profile, time, { hopSeconds = 0.02, windowSeconds = 2 } = {}) {
  const target = Number(time)
  const frames = profile?.length ?? 0
  if (!Array.isArray(profile) && frames === 0) return target
  if (!Number.isFinite(target) || frames === 0) return target
  const hop = Math.max(0.001, Number(hopSeconds) || 0.02)
  const span = Math.max(1, Math.round((Number(windowSeconds) || 2) / hop))
  const center = Math.round(target / hop)
  const from = Math.max(0, center - span)
  const to = Math.min(frames - 1, center + span)
  let best = center
  let level = Number.POSITIVE_INFINITY
  for (let frame = from; frame <= to; frame += 1) {
    const value = profile[frame]
    if (value < level) {
      level = value
      best = frame
    }
  }
  return Math.round((best + 0.5) * hop * 100) / 100
}

/**
 * 把「有声音」的区间整理成一句一句的转写单位。
 *
 * 语音服务一次只回一段文本、不带词级时间码，所以句子边界只能靠停顿来定：
 * 太短的响动（咳嗽、撞击）丢掉，间隔很短的合并成一句，过长（一口气念完）的
 * 均分成几段，免得一句话长到装不进请求。切长的区间时可以给一个 snap 回调，
 * 把切点从「固定秒数」挪到能量凹陷上。整条都没有停顿可用时退回固定窗口，
 * 至少还能给出一根时间轴。
 *
 * @param {Array<{start:number,end:number}>} speech detectSpeech 给出的有声区间
 * @param {number} duration 音轨总时长
 * @param {{pad?:number,mergeGap?:number,minSeconds?:number,maxSeconds?:number,snap?:(time:number)=>number}} options 切句参数
 * @returns {Array<{start:number,end:number}>} 按时间排好的句子区间
 */
export function planUtterances(speech, duration, { pad = 0.12, mergeGap = 0.4, minSeconds = 0.35, maxSeconds = 20, snap } = {}) {
  const total = Number(duration) > 0 ? Number(duration) : 0
  const round = (value) => Math.round(value * 100) / 100
  const parts = (Array.isArray(speech) ? speech : [])
    .map((part) => ({ start: Math.max(0, Number(part?.start ?? 0) - pad), end: Number(part?.end ?? 0) + pad }))
    .filter((part) => Number.isFinite(part.start) && Number.isFinite(part.end) && part.end > part.start)
    .sort((a, b) => a.start - b.start)
  const merged = []
  for (const part of parts) {
    const last = merged[merged.length - 1]
    if (last !== undefined && part.start - last.end < mergeGap) last.end = Math.max(last.end, part.end)
    else merged.push({ ...part })
  }
  const utterances = []
  for (const part of merged) {
    if (part.end - part.start < minSeconds) continue
    if (part.end - part.start <= maxSeconds) {
      utterances.push({ start: round(part.start), end: round(part.end) })
      continue
    }
    // 长段按 maxSeconds 切开；切点先取在目标前一点，再交给 snap 吸附到凹陷上。
    // 吸附结果离得太近或太远都退回目标点，免得切出一串碎句。
    let start = part.start
    while (part.end - start > maxSeconds) {
      const goal = Math.min(part.end - 1, Math.max(start + maxSeconds / 2, start + maxSeconds - 1.5))
      const shortest = Math.min(6, (part.end - part.start) / 2)
      const snapped = typeof snap === 'function' ? Number(snap(goal)) : Number.NaN
      const usable = Number.isFinite(snapped) && snapped >= start + shortest && snapped <= start + maxSeconds
      const cut = round(usable ? snapped : goal)
      utterances.push({ start: round(start), end: cut })
      start = cut
    }
    utterances.push({ start: round(start), end: round(part.end) })
  }
  if (utterances.length === 0 && total > 0) {
    const window = Math.min(20, Math.max(4, total))
    for (let start = 0; start < total; start += window) {
      utterances.push({ start: round(start), end: round(Math.min(total, start + window)) })
    }
  }
  return utterances
}

/**
 * 收拾一句转写结果：压空白、去掉句首句尾孤立的标点，没有实际文字就丢掉。
 * @param {unknown} value 识别器返回的文本
 * @returns {string} 可直接当台词的文本，空串表示这一句没有内容
 */
export function cleanUtterance(value) {
  const text = String(value ?? '')
    .replace(/\s+/gu, ' ')
    .replace(/^[\s.。,，、!！?？:：;；~～-]+/u, '')
    .replace(/[\s.。,，、~～-]+$/u, '')
    .trim()
  return /[\p{L}\p{N}]/u.test(text) ? text : ''
}

/**
 * 把被切点劈开的半句接回去。
 *
 * 转写窗口是按时长切的，切点未必落在句号上：前一段结尾没有句末标点、下一段
 * 又紧接着开始，那多半是同一句话被劈成两半。这里把这种碎句按时间顺序拼回去，
 * 拼回去的那句归给时间跨度更大的那一段（按重叠归属时自然落在主要的那一镜）。
 *
 * @param {Array<{start:number,end:number,text:string}>} cues 逐窗口的转写结果
 * @param {{maxGap?:number,maxLength?:number}} options 允许拼接的最大间隔与最大合并长度
 * @returns {Array<{start:number,end:number,text:string}>} 合并后的句子
 */
export function mergeCueFragments(cues, { maxGap = 1.5, maxLength = 400 } = {}) {
  const merged = []
  const joined = new Set()
  for (const cue of Array.isArray(cues) ? cues : []) {
    const text = String(cue?.text ?? '').trim()
    if (text === '') continue
    const index = merged.length - 1
    const last = merged[index]
    const previousComplete = last !== undefined && /[。！？!?；;…]$/u.test(last.text)
    const close = last !== undefined && Number(cue.start) - last.end <= maxGap
    // 只接一层：接过的句子不再继续接下去，否则一条片子会被拼成一大段。
    if (last !== undefined && !previousComplete && close && !joined.has(index) && last.text.length + text.length <= maxLength) {
      last.text = `${last.text}${text}`
      last.end = Number(cue.end)
      joined.add(index)
      continue
    }
    merged.push({ start: Number(cue.start), end: Number(cue.end), text })
  }
  return merged
}

/**
 * 把一段台词拆成一行的句子：句末标点后断行，方便面板逐句读。
 * @param {unknown} value 台词文本
 * @returns {string[]} 句子数组
 */
export function splitSentences(value) {
  const text = String(value ?? '').replace(/\s+/gu, ' ').trim()
  if (text === '') return []
  const sentences = []
  let buffer = ''
  for (const char of text) {
    buffer += char
    if ('。！？!?；;…'.includes(char)) {
      const sentence = buffer.trim()
      if (sentence !== '') sentences.push(sentence)
      buffer = ''
    }
  }
  if (buffer.trim() !== '') sentences.push(buffer.trim())
  return sentences
}

/**
 * 把台词按「重叠最多」分给某一段，并把「有人声」标出来。
 * 台词和脚本分开：脚本仍由模型写画面，台词只作为理解语气/内容的上下文。
 */
export function annotateShots(shots, cues = [], speech = []) {
  const list = Array.isArray(shots) ? shots : []
  for (const shot of list) {
    shot.dialogue = ''
    shot.hasSpeech = false
  }
  for (const cue of Array.isArray(cues) ? cues : []) {
    let target = null
    let best = 0
    for (const shot of list) {
      const overlap = Math.min(shot.end, cue.end) - Math.max(shot.start, cue.start)
      if (overlap > best) {
        best = overlap
        target = shot
      }
    }
    if (target !== null && best >= 0.12) {
      target.dialogue = target.dialogue ? `${target.dialogue}\n${cue.text}` : cue.text
    }
  }
  for (const shot of list) {
    // 台词一行一句：面板里逐句读得清，模型也更容易看出语气的变化。
    // 一镜可能十几句，上限放到 900 字；仍留上限，免得台词挤掉画面描述的位置。
    shot.dialogue = splitSentences(shot.dialogue).join('\n').slice(0, 900)
    const voiced = (Array.isArray(speech) ? speech : []).some(
      (part) => Math.min(shot.end, part.end) - Math.max(shot.start, part.start) > 0.2,
    )
    shot.hasSpeech = Boolean(shot.dialogue) || voiced
  }
  return list
}

/**
 * 整体分析的提示词：不再只看单帧，而是把所有片段的画面摘要和台词放在一起，
 * 让模型说清这条参考片在讲什么、每个片段在整条片里起什么作用，
 * 下一批片段才不是 6 张互不相干的图。
 */
export function overviewPrompt({ language = 'zh', brief = '', duration = 0, shots = [] } = {}) {
  const rows = (Array.isArray(shots) ? shots : []).map((shot) => {
    const head = `#${Number(shot.index) + 1} ${Number(shot.start).toFixed(1)}-${Number(shot.end).toFixed(1)}s`
    const line = shot.dialogue ? ` | 台词：${shot.dialogue}` : ''
    return `${head} | ${shot.title || '未命名'} | ${shot.script || '（无脚本）'}${line}`
  }).join('\n')
  if (String(language).toLowerCase().startsWith('en')) {
    return {
      system: [
        'You are reviewing the shot list of a reference film as a whole, not one frame at a time.',
        'Return JSON only: {"overview":"…","beats":[{"index":1,"role":"…","note":"…"}]}',
        'overview: 60–120 words on what the whole sequence is doing: story or idea, visual progression, how the shots connect.',
        'beats: one entry per shot. role is a short label such as establishing / action / reaction / insert / transition. note is one sentence on what this shot contributes to the sequence.',
        'Use the dialogue only as context. Never invent a shot that is not in the input.',
      ].join('\n'),
      user: [
        `Reference: ${(Array.isArray(shots) ? shots : []).length} shots, ${Number(duration).toFixed(1)}s total.`,
        brief ? `Creative direction: ${brief}` : '',
        rows,
      ].filter(Boolean).join('\n\n'),
    }
  }
  return {
    system: [
      '你在通读一条参考片的镜头表，不是逐帧看图。',
      '只输出 JSON：{"overview":"…","beats":[{"index":1,"role":"…","note":"…"}]}',
      'overview：100–200 字，说清整条片子/整组镜头在讲什么：叙事或情绪怎么推进、镜头之间怎么衔接。',
      'beats：每段一条。role 是短标签，例如 建立 / 动作 / 反应 / 细节 / 转场；note 用一句话说这一段对整条片的贡献。',
      '台词只当上下文，不要编造输入里没有的镜头或台词。',
    ].join('\n'),
    user: [
      `参考片共 ${(Array.isArray(shots) ? shots : []).length} 段，总长 ${Number(duration).toFixed(1)} 秒。`,
      brief ? `创作方向：${brief}` : '',
      rows,
    ].filter(Boolean).join('\n\n'),
  }
}

/** 解析整体分析：缺字段不报错（整体分析是锦上添花，不该拖垮逐段结果）。 */
export function parseOverview(text) {
  const cleaned = String(text ?? '').replace(/```[a-zA-Z]*/gu, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  let parsed
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    return null
  }
  const overview = String(parsed?.overview ?? '').replace(/\s+/gu, ' ').trim().slice(0, 800)
  const beats = (Array.isArray(parsed?.beats) ? parsed.beats : [])
    .map((beat) => ({
      index: Number(beat?.index),
      role: String(beat?.role ?? '').replace(/\s+/gu, ' ').trim().slice(0, 12),
      note: String(beat?.note ?? '').replace(/\s+/gu, ' ').trim().slice(0, 120),
    }))
    .filter((beat) => Number.isInteger(beat.index) && beat.index >= 1)
  if (!overview && beats.length === 0) return null
  return { overview, beats }
}

/** 关键帧图片：服务商接受的格式与大小上限（H3：256–5760px，宽高比 0.4–2.5）。 */
const IMAGE_MIME = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const KEYFRAME_MAX_BYTES = 15 * 1024 * 1024
/** 作品级角色表：数量、文案与参考图的边界。角色参考图直接进 base64 请求体，所以单张比关键帧更克制。 */
const CHARACTER_LIMIT = 8
const CHARACTER_NAME_LIMIT = 30
const CHARACTER_DESC_LIMIT = 300
const CHARACTER_REF_LIMIT = 3
const CHARACTER_REF_MAX_BYTES = 10 * 1024 * 1024

/** 校验一张图片（首帧 / 角色参考图）：尺寸与宽高比要在服务商允许的范围内。 */
export async function probeImage(file, { ffprobe, signal, label = '首帧图片' } = {}) {
  const info = await probeVideo(file, { ffprobe, signal })
  const badRequest = (message) => Object.assign(new Error(message), { status: 400 })
  if (!info.width || !info.height) throw badRequest(`无法读取${label}尺寸`)
  const ratio = info.width / info.height
  if (info.width < 256 || info.height < 256 || info.width > 5760 || info.height > 5760) {
    throw badRequest(`${label}的宽高需在 256–5760px 之间`)
  }
  if (ratio < 0.4 || ratio > 2.5) throw badRequest(`${label}的宽高比需在 0.4–2.5 之间`)
  return info
}

/**
 * 插件实例。一个 profile 里只有一行，所以状态直接放在闭包里；
 * 面板和工具都通过这组函数访问它。
 */
export function apply(ctx, config = {}) {
  const settings = { ...DEFAULTS, ...config }
  const PROVIDERS = createCatalog(settings)
  const dataDir = path.resolve(String(settings.dataDir))
  const videosDir = path.join(dataDir, 'videos')
  const framesDir = path.join(dataDir, 'frames')
  const keyframesDir = path.join(dataDir, 'keyframes')
  /** 角色参考图：作品里的「全片角色」各存 1–3 张，生成时随请求发送。 */
  const charactersDir = path.join(dataDir, 'characters')
  /** 导进来的参考视频；拆解出的关键帧和懒切片段按拆解 id 分目录。 */
  const importsDir = path.join(dataDir, 'imports')
  const breakdownsDir = path.join(dataDir, 'breakdowns')
  const statePath = path.join(dataDir, 'state.json')

  // 0.20 改名前的数据目录（先尝试 cutdesk，再尝试更早的 text2video）。
  migrateLegacyDataDir(dataDir)

  const ffmpegBin = resolveTool(FFMPEG_CANDIDATES, 'ffmpeg')
  const ffprobeBin = resolveTool(FFPROBE_CANDIDATES, 'ffprobe')
  const defaultProvider = PROVIDERS[settings.provider] ? settings.provider : 'minimax'
  const runtime = {
    state: {
      settings: { provider: defaultProvider, params: {} },
      history: [],
      keyframes: [],
      breakdowns: [],
      // 作品 = 有序的片段列表 + 全片角色表。片段是创作单位，成片是它的一次「版本」。
      works: [],
    },
    ready: null,
    writeChain: Promise.resolve(),
    jobs: new Map(),
    /** 正在跑的拆解：id → Promise，用来等它结束或避免重复启动。 */
    breakdowns: new Map(),
    /** 懒切片段的并发锁：`${id}:${index}` → Promise。 */
    clips: new Map(),
    ticking: false,
    /** 面板页脚显示的版本号，取自本插件 package.json，发版后自动跟着走。 */
    version: '',
  }

  const baseUrlOf = (id) => id === 'minimax'
    ? String(settings.minimaxBaseUrl)
    : String(settings.dashscopeBaseUrl)
  /** 所有可选模型 id（工具参数 enum 用）。 */
  const MODEL_IDS = Object.values(PROVIDERS).flatMap((def) => Object.keys(def.models))
  const currencyOf = (id) => PROVIDERS[id].currency
  const priceFor = (providerId, modelId, resolution) => {
    const value = PROVIDERS[providerId]?.models?.[modelId]?.price?.[resolution]
    return Number.isFinite(Number(value)) ? Number(value) : undefined
  }
  /** 估算一次生成的原生币种费用与折合人民币。 */
  const estimateFor = (providerId, modelId, resolution, duration) => {
    const unitPrice = priceFor(providerId, modelId, resolution)
    const seconds = Number(duration)
    if (unitPrice === undefined || !Number.isFinite(seconds) || seconds <= 0) return undefined
    const currency = currencyOf(providerId)
    const configured = Number(settings.usdToCny)
    const fx = Number.isFinite(configured) && configured > 0 ? configured : DEFAULTS.usdToCny
    const amount = Math.round(unitPrice * seconds * 1e6) / 1e6
    const cny = currency === 'USD' ? Math.round(amount * fx * 1e6) / 1e6 : amount
    return {
      currency,
      unitPrice,
      seconds,
      amount,
      cny,
      ...currency === 'USD' ? { fx } : {},
    }
  }

  // ---------------------------------------------------------------- 状态文件
  runtime.ready = (async () => {
    // 版本号以 package.json 为准，面板页脚只读它，避免界面里再抄一份会漂的常量。
    try {
      const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'))
      if (pkg?.version) runtime.version = String(pkg.version)
    } catch {
      // 读不到就不显示版本号，不影响其它功能。
    }
    try {
      const raw = await readFile(statePath, 'utf8')
      const parsed = JSON.parse(raw)
      const state = parsed?.settings
      if (state && PROVIDERS[state.provider]) {
        runtime.state.settings = {
          ...runtime.state.settings,
          provider: state.provider,
          params: state.params && typeof state.params === 'object' ? state.params : {},
        }
      }
      // 先整段读进来：被片段引用的成片由 trimHistory 保住，不能在这里先切掉。
      if (Array.isArray(parsed?.history)) runtime.state.history = parsed.history.slice(0, 200)
      if (Array.isArray(parsed?.keyframes)) {
        runtime.state.keyframes = parsed.keyframes
          .filter((item) => item && typeof item.file === 'string' && existsSync(path.join(keyframesDir, item.file)))
          .slice(0, 40)
      }
      if (Array.isArray(parsed?.breakdowns)) {
        const limit = Math.max(1, Number(settings.breakdownLimit) || DEFAULTS.breakdownLimit)
        runtime.state.breakdowns = parsed.breakdowns
          .filter((item) => {
            if (!item || typeof item.id !== 'string') return false
            const hasMain = typeof item.file === 'string' && item.file.length > 0
              && existsSync(path.join(importsDir, item.file))
            // 草稿（多文件上传还没点开始）没有工作视频，但来源还在；留着让用户删。
            const hasSources = Array.isArray(item.sources) && item.sources.some((source) => source
              && typeof source.file === 'string' && existsSync(path.join(importsDir, source.file)))
            return hasMain || hasSources
          })
          .slice(0, limit)
          .map((item) => ({
            ...item,
            sources: Array.isArray(item.sources) ? item.sources : [],
            transcript: Array.isArray(item.transcript) ? item.transcript : [],
            shots: Array.isArray(item.shots) ? item.shots : [],
            hasSpeech: Boolean(item.hasSpeech),
            overview: typeof item.overview === 'string' ? item.overview : '',
            transcriptSource: typeof item.transcriptSource === 'string' ? item.transcriptSource : '',
          }))
        // 进程内没有跑着的拆解：上次退出时还在「拆解中/上传中」的记录只能收尾成失败，
        // 否则面板会永远转圈。
        for (const entry of runtime.state.breakdowns) {
          if (entry.status !== 'running' && entry.status !== 'draft') continue
          const interruptedUpload = entry.status === 'draft'
          entry.status = 'failed'
          entry.stage = 'done'
          entry.error = interruptedUpload
            ? '上次的文件没有上传完；删掉这条重新导入'
            : '插件重启，拆解中断；可以点「重试」重新拆一次'
          entry.finishedAt = Date.now()
        }
      }
      if (Array.isArray(parsed?.works)) {
        runtime.state.works = parsed.works
          .filter((work) => work && typeof work.id === 'string')
          .slice(0, 12)
          .map((work) => {
            const characters = (Array.isArray(work.characters) ? work.characters : [])
              .filter((character) => character && typeof character.id === 'string'
                && typeof character.name === 'string' && character.name.trim())
              .slice(0, CHARACTER_LIMIT)
              .map((character) => ({
                ...character,
                name: character.name.replace(/\s+/gu, ' ').trim().slice(0, CHARACTER_NAME_LIMIT),
                description: typeof character.description === 'string' ? character.description.slice(0, CHARACTER_DESC_LIMIT) : '',
                series: character.series !== false,
                refs: Array.isArray(character.refs)
                  ? character.refs
                    .filter((ref) => ref && typeof ref.id === 'string' && typeof ref.file === 'string'
                      && existsSync(path.join(charactersDir, ref.file)))
                    .slice(0, CHARACTER_REF_LIMIT)
                  : [],
                createdAt: Number(character.createdAt) || 0,
                updatedAt: Number(character.updatedAt) || Number(character.createdAt) || 0,
              }))
            const knownCharacters = new Set(characters.map((character) => character.id))
            const clips = Array.isArray(work.clips)
              ? work.clips.filter((clip) => clip && typeof clip.id === 'string').slice(0, 30).map((clip) => {
                // 手改过或早期写坏的片段不该让整个面板崩：缺的字段用当前默认值补齐。
                const provider = PROVIDERS[clip.provider] ? clip.provider : defaultProvider
                const params = currentParams(provider)
                const normalized = {
                  ...clip,
                  title: typeof clip.title === 'string' ? clip.title : '',
                  script: typeof clip.script === 'string' ? clip.script : '',
                  keyframeId: typeof clip.keyframeId === 'string' ? clip.keyframeId : '',
                  firstFrameName: typeof clip.firstFrameName === 'string' ? clip.firstFrameName : '',
                  firstFrameFrom: typeof clip.firstFrameFrom === 'string' ? clip.firstFrameFrom : '',
                  lastFrameId: typeof clip.lastFrameId === 'string' ? clip.lastFrameId : '',
                  lastFrameName: typeof clip.lastFrameName === 'string' ? clip.lastFrameName : '',
                  provider,
                  model: PROVIDERS[provider].models[clip.model] ? clip.model : params.model,
                  duration: Number.isFinite(Number(clip.duration)) ? Number(clip.duration) : params.duration,
                  ratio: typeof clip.ratio === 'string' && clip.ratio ? clip.ratio : params.ratio,
                  resolution: typeof clip.resolution === 'string' && clip.resolution ? clip.resolution : params.resolution,
                  takeId: typeof clip.takeId === 'string' ? clip.takeId : '',
                  takes: Array.isArray(clip.takes) ? clip.takes.filter((id) => typeof id === 'string') : [],
                  characterIds: Array.isArray(clip.characterIds)
                    ? [...new Set(clip.characterIds.map(String).filter((id) => knownCharacters.has(id)))]
                    : [],
                  generationMode: clip.generationMode === 'reference' || clip.generationMode === 'frames' ? clip.generationMode : '',
                }
                reconcileClipMode(normalized)
                return normalized
              })
              : []
            return {
              ...work,
              title: typeof work.title === 'string' ? work.title : '',
              characters,
              clips,
            }
          })
      }
      // 作品和片段都就位后再轮转：被引用的成片不会被 40 条上限挤掉。
      trimHistory()
    } catch {
      // 首次运行或文件损坏：用默认值，不阻塞插件激活。
    }
  })()

  function persist() {
    const payload = JSON.stringify(runtime.state, null, 2)
    runtime.writeChain = runtime.writeChain
      .then(async () => {
        await mkdir(dataDir, { recursive: true })
        const tmp = `${statePath}.tmp`
        await writeFile(tmp, payload, 'utf8')
        await rename(tmp, statePath)
      })
      .catch(() => {})
    return runtime.writeChain
  }

  // ---------------------------------------------------------------- 凭证
  /** credentials 可能比本插件晚激活，所以每次惰性取。 */
  const credentials = () => ctx.get('credentials')

  async function resolveKey(ref) {
    const store = credentials()
    if (store !== undefined) {
      try {
        const hit = await store.resolve(ref)
        if (hit?.value) return { value: hit.value, source: hit.source }
      } catch {
        // 存储不可读时回退到环境变量。
      }
    }
    const value = process.env[ref]
    return value ? { value, source: 'environment' } : undefined
  }

  async function keyStatus(ref) {
    const store = credentials()
    if (store !== undefined) {
      try {
        const info = await store.describe(ref)
        if (info) {
          return {
            configured: Boolean(info.configured),
            source: info.source ?? '',
            masked: info.masked ?? '',
            writable: Boolean(info.writable),
            ref,
            service: true,
          }
        }
      } catch {
        // 落到下面的环境变量检查。
      }
    }
    const value = process.env[ref]
    return {
      configured: Boolean(value),
      source: value ? 'environment' : '',
      masked: '',
      writable: false,
      ref,
      service: store !== undefined,
    }
  }

  // ---------------------------------------------------------------- 关键帧
  const keyframeView = (entry) => ({
    id: entry.id,
    name: entry.name,
    url: `${ROUTE_BASE}/keyframe/${entry.id}`,
    width: entry.width,
    height: entry.height,
    bytes: entry.bytes,
    createdAt: entry.createdAt,
  })

  /** 把一张图片写进关键帧库：校验格式/大小/尺寸，登记索引，超 40 条清旧文件。 */
  async function saveKeyframeBuffer(buffer, mime, name) {
    if (!IMAGE_MIME[mime]) throw badRequest(`不支持的首帧格式：${mime}`)
    if (buffer.length > KEYFRAME_MAX_BYTES) throw badRequest('首帧图片不能超过 15 MB')
    const id = randomUUID().slice(0, 8)
    const file = `${id}.${IMAGE_MIME[mime]}`
    const target = path.join(keyframesDir, file)
    await mkdir(keyframesDir, { recursive: true })
    await writeFile(target, buffer)
    try {
      const info = await probeImage(target, { ffprobe: ffprobeBin })
      const entry = {
        id,
        name: String(name ?? '关键帧').slice(0, 60),
        file,
        mime,
        width: info.width,
        height: info.height,
        bytes: buffer.length,
        createdAt: Date.now(),
      }
      runtime.state.keyframes = [entry, ...runtime.state.keyframes]
      const removed = runtime.state.keyframes.slice(40)
      runtime.state.keyframes = runtime.state.keyframes.slice(0, 40)
      for (const old of removed) {
        await rm(path.join(keyframesDir, old.file), { force: true }).catch(() => {})
      }
      await persist()
      return entry
    } catch (error) {
      await rm(target, { force: true }).catch(() => {})
      throw error
    }
  }

  /** 面板上传：data URL → 关键帧库。 */
  async function saveKeyframe({ dataUrl, name } = {}) {
    const match = /^data:(image\/[a-z+]+);base64,(.+)$/s.exec(String(dataUrl ?? ''))
    if (!match) throw badRequest('不是合法的图片 data URL')
    if (!IMAGE_MIME[match[1]]) throw badRequest('首帧图片只支持 JPEG / PNG / WebP')
    const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64')
    return saveKeyframeBuffer(buffer, match[1], name)
  }

  /** 工具传本地路径：校验后复制进关键帧库，方便面板里复用。 */
  async function importKeyframeFile(filePath) {
    const resolved = path.resolve(String(filePath ?? ''))
    const info = await stat(resolved).catch(() => null)
    if (info === null || !info.isFile()) throw badRequest(`首帧图片不存在：${filePath}`)
    if (info.size > KEYFRAME_MAX_BYTES) throw badRequest('首帧图片不能超过 15 MB')
    const ext = path.extname(resolved).slice(1).toLowerCase()
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg'
      : ext === 'png' ? 'image/png'
        : ext === 'webp' ? 'image/webp' : ''
    if (!mime) throw badRequest('首帧图片只支持 JPEG / PNG / WebP')
    const buffer = await readFile(resolved)
    return saveKeyframeBuffer(buffer, mime, path.basename(resolved).replace(/\.[^.]+$/, ''))
  }

  async function deleteKeyframe(id) {
    const entry = runtime.state.keyframes.find((item) => item.id === id)
    if (entry === undefined) return false
    runtime.state.keyframes = runtime.state.keyframes.filter((item) => item.id !== id)
    // 被片段选作首帧/尾帧的图删了，引用也一起清掉，别留下点开才报 404 的指针。
    for (const work of runtime.state.works ?? []) {
      for (const clip of work.clips ?? []) {
        if (clip.keyframeId === id) {
          clip.keyframeId = ''
          clip.firstFrameName = ''
        }
        if (clip.lastFrameId === id) {
          clip.lastFrameId = ''
          clip.lastFrameName = ''
        }
      }
    }
    await rm(path.join(keyframesDir, entry.file), { force: true }).catch(() => {})
    await persist()
    return true
  }

  // ---------------------------------------------------------------- 全片角色
  // 角色表挂在作品上，不属于单个片段。每个角色存 1–3 张参考图和一段外貌设定；
  // 生成时把参考图作为 reference_image、把设定文字附加到脚本里，旧版成片不受影响。
  function reconcileClipMode(clip, { prefer = 'reference' } = {}) {
    const ids = Array.isArray(clip.characterIds) ? clip.characterIds : []
    const hasFrames = Boolean(clip.keyframeId || clip.firstFrameFrom || clip.lastFrameId)
    if (ids.length === 0) {
      if (clip.generationMode === 'reference') clip.generationMode = ''
      return
    }
    if (hasFrames && !clip.generationMode) clip.generationMode = prefer
    if (!hasFrames && clip.generationMode === 'frames') clip.generationMode = ''
  }

  function normalizeCharacterName(value) {
    const name = String(value ?? '').replace(/\s+/gu, ' ').trim().slice(0, CHARACTER_NAME_LIMIT)
    if (!name) throw badRequest('角色名不能为空')
    return name
  }

  function normalizeCharacterDescription(value) {
    return String(value ?? '').replace(/\r\n?/gu, '\n').trim().slice(0, CHARACTER_DESC_LIMIT)
  }

  function findCharacter(work, id) {
    return (work?.characters ?? []).find((item) => item.id === String(id ?? ''))
  }

  function assertCharacterNameFree(work, name, exceptId = '') {
    const taken = (work?.characters ?? []).some((item) => item.name === name && item.id !== exceptId)
    if (taken) throw badRequest(`这个作品里已经有同名角色：${name}`)
  }

  function characterView(character) {
    return {
      id: character.id,
      name: character.name,
      description: character.description ?? '',
      series: character.series !== false,
      refs: (character.refs ?? []).map((ref) => ({
        id: ref.id,
        name: ref.name,
        url: `${ROUTE_BASE}/character/${encodeURIComponent(character.id)}/${encodeURIComponent(ref.id)}`,
        width: ref.width,
        height: ref.height,
        mime: ref.mime,
        createdAt: ref.createdAt,
      })),
      createdAt: character.createdAt,
      updatedAt: character.updatedAt,
    }
  }

  /** 处理一张角色参考图：校验格式、体积、尺寸，写进 characters/。 */
  async function saveCharacterRef(characterId, dataUrl, rawName) {
    const match = /^data:(image\/[a-z+]+);base64,(.+)$/s.exec(String(dataUrl ?? ''))
    if (!match) throw badRequest('不是合法的角色参考图 data URL')
    if (!IMAGE_MIME[match[1]]) throw badRequest('角色参考图只支持 JPEG / PNG / WebP')
    const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64')
    if (buffer.length === 0) throw badRequest('角色参考图是空文件')
    if (buffer.length > CHARACTER_REF_MAX_BYTES) throw badRequest('单张角色参考图不能超过 10 MB')
    const refId = randomUUID().slice(0, 8)
    const file = `${characterId}-${refId}.${IMAGE_MIME[match[1]]}`
    const target = path.join(charactersDir, file)
    await mkdir(charactersDir, { recursive: true })
    await writeFile(target, buffer)
    try {
      const info = await probeImage(target, { ffprobe: ffprobeBin, label: '角色参考图' })
      return {
        id: refId,
        file,
        name: String(rawName ?? '参考图').trim().slice(0, 60) || '参考图',
        mime: match[1],
        width: info.width,
        height: info.height,
        bytes: buffer.length,
        createdAt: Date.now(),
      }
    } catch (error) {
      await rm(target, { force: true }).catch(() => {})
      throw error
    }
  }

  async function removeCharacterFiles(character) {
    for (const ref of character?.refs ?? []) {
      await rm(path.join(charactersDir, ref.file), { force: true }).catch(() => {})
    }
  }

  /** 把一个角色加进作品里所有片段；已有且手动选了「首尾帧」的片段保持首尾帧，不抢用户的显式选择。 */
  function applyCharacterToWork(work, id, options = {}) {
    let changed = 0
    for (const clip of work.clips ?? []) {
      const ids = Array.isArray(clip.characterIds) ? clip.characterIds : []
      let touched = false
      if (!ids.includes(id)) {
        clip.characterIds = [...ids, id]
        touched = true
      }
      const beforeMode = clip.generationMode ?? ''
      reconcileClipMode(clip, options)
      if ((clip.generationMode ?? '') !== beforeMode) touched = true
      if (touched) {
        clip.updatedAt = Date.now()
        changed += 1
      }
    }
    return changed
  }

  function applySeriesCharacters(work) {
    let changed = 0
    for (const character of work.characters ?? []) {
      if (character.series !== false) changed += applyCharacterToWork(work, character.id)
    }
    if (changed > 0) work.updatedAt = Date.now()
    return changed
  }

  async function createCharacter(work, body = {}) {
    if (!Array.isArray(work.characters)) work.characters = []
    if (work.characters.length >= CHARACTER_LIMIT) {
      throw badRequest(`一个作品最多 ${CHARACTER_LIMIT} 个角色`)
    }
    const name = normalizeCharacterName(body.name)
    assertCharacterNameFree(work, name)
    const description = normalizeCharacterDescription(body.description)
    const series = body.series !== false
    const inputs = Array.isArray(body.refs) ? body.refs : []
    if (inputs.length === 0) throw badRequest('角色至少需要一张参考图')
    if (inputs.length > CHARACTER_REF_LIMIT) throw badRequest(`每个角色最多 ${CHARACTER_REF_LIMIT} 张参考图`)
    let id = randomUUID().slice(0, 8)
    while (work.characters.some((item) => item.id === id)) id = randomUUID().slice(0, 8)
    const refs = []
    try {
      for (const input of inputs) refs.push(await saveCharacterRef(id, input?.dataUrl, input?.name))
    } catch (error) {
      for (const ref of refs) await rm(path.join(charactersDir, ref.file), { force: true }).catch(() => {})
      throw error
    }
    const now = Date.now()
    const character = { id, name, description, series, refs, createdAt: now, updatedAt: now }
    work.characters.push(character)
    if (series) applyCharacterToWork(work, id)
    work.updatedAt = now
    return character
  }

  async function updateCharacter(work, body = {}) {
    const character = findCharacter(work, body.id)
    if (character === undefined) throw Object.assign(new Error('没有这个角色'), { status: 404 })
    const nextName = body.name !== undefined ? normalizeCharacterName(body.name) : character.name
    assertCharacterNameFree(work, nextName, character.id)
    const nextDescription = body.description !== undefined ? normalizeCharacterDescription(body.description) : character.description
    const wasSeries = character.series !== false
    const nextSeries = body.series !== undefined ? Boolean(body.series) : wasSeries
    const removeIds = new Set((Array.isArray(body.removeRefIds) ? body.removeRefIds : []).map(String))
    const keep = (character.refs ?? []).filter((ref) => !removeIds.has(ref.id))
    const addInputs = Array.isArray(body.addRefs) ? body.addRefs : []
    const finalCount = keep.length + addInputs.length
    if (finalCount < 1) throw badRequest('角色至少需要一张参考图')
    if (finalCount > CHARACTER_REF_LIMIT) throw badRequest(`每个角色最多 ${CHARACTER_REF_LIMIT} 张参考图`)
    const added = []
    try {
      for (const input of addInputs) added.push(await saveCharacterRef(character.id, input?.dataUrl, input?.name))
    } catch (error) {
      for (const ref of added) await rm(path.join(charactersDir, ref.file), { force: true }).catch(() => {})
      throw error
    }
    const removed = (character.refs ?? []).filter((ref) => removeIds.has(ref.id))
    character.name = nextName
    character.description = nextDescription
    character.series = nextSeries
    character.refs = [...keep, ...added]
    character.updatedAt = Date.now()
    work.updatedAt = character.updatedAt
    for (const ref of removed) await rm(path.join(charactersDir, ref.file), { force: true }).catch(() => {})
    // 只在「按片段选择」切到「全片出场」时补到所有片段；改名、换图不该把用户手动关掉的片段重新打开。
    if (nextSeries && !wasSeries) applyCharacterToWork(work, character.id)
    return character
  }

  async function deleteCharacter(work, id) {
    const character = findCharacter(work, id)
    if (character === undefined) throw Object.assign(new Error('没有这个角色'), { status: 404 })
    work.characters = (work.characters ?? []).filter((item) => item.id !== character.id)
    const now = Date.now()
    for (const clip of work.clips ?? []) {
      if (!Array.isArray(clip.characterIds) || !clip.characterIds.includes(character.id)) continue
      clip.characterIds = clip.characterIds.filter((item) => item !== character.id)
      reconcileClipMode(clip)
      clip.updatedAt = now
    }
    await removeCharacterFiles(character)
    work.updatedAt = now
    return character
  }

  /**
   * 把「角色设定」附加到用户脚本前面。用户写的是这一段的动作与镜头，角色卡写的是全片不变的长相；
   * 两者分开存，生成时再拼，旧成片和脚本正文都不会被改写。
   */
  function composeCharacterPrompt(prompt, characters, provider) {
    if (!Array.isArray(characters) || characters.length === 0) return prompt
    const lines = []
    let imageNo = 1
    for (const character of characters) {
      const count = character.refs?.length ?? 0
      const label = provider === 'dashscope'
        ? Array.from({ length: count }, () => `图${imageNo++}`).join('、')
        : '参考图'
      const description = String(character.description ?? '').trim()
        || '保持参考图中人物的面部、发型、体型与固定服饰'
      lines.push(provider === 'dashscope'
        ? `- ${label} 是「${character.name}」：${description}`
        : `- 「${character.name}」（${label}）：${description}`)
    }
    const tail = provider === 'dashscope'
      ? '生成时始终使用对应参考图中人物的面部、发型、体型与固定服饰，不要改变角色身份。'
      : '生成时保持参考图中对应人物的面部、发型、体型与固定服饰，不要改变角色身份。'
    return [
      '角色设定（全片统一，请保持长相一致）：',
      ...lines,
      tail,
      '',
      '本段脚本：',
      prompt,
    ].join('\n')
  }

  /** 把角色卡上的参考图读成 data URL，顺序必须和 composeCharacterPrompt 里的图1、图2…一致。 */
  async function resolveCharacterReferences(characters) {
    const references = []
    for (const character of characters) {
      for (const ref of character.refs ?? []) {
        const file = path.join(charactersDir, ref.file)
        if (!existsSync(file)) {
          throw badRequest(`角色「${character.name}」的参考图文件不存在，请到角色表重新上传`)
        }
        const bytes = await readFile(file)
        references.push({
          characterId: character.id,
          characterName: character.name,
          refId: ref.id,
          dataUrl: `data:${ref.mime};base64,${bytes.toString('base64')}`,
        })
      }
    }
    return references
  }

  /** 三种首帧来源统一成 data URL：续拍某段末帧 / 已上传关键帧 / 本地图片路径。 */
  async function resolveFirstFrame(request, signal) {
    const sources = [request.firstFrameFrom, request.keyframeId, request.firstFramePath].filter(Boolean)
    if (sources.length > 1) throw badRequest('首帧只能指定一个来源：firstFrameFrom / keyframeId / firstFramePath')
    if (sources.length === 0) return {}
    if (request.provider !== 'minimax') {
      throw badRequest('首帧续拍/关键帧目前只支持 MiniMax；请把服务商切到 MiniMax')
    }
    if (request.firstFrameFrom) {
      const entry = runtime.state.history.find((item) => item.id === request.firstFrameFrom)
      if (entry === undefined) throw badRequest(`找不到用来续拍的片段：${request.firstFrameFrom}`)
      const source = path.join(videosDir, entry.file)
      if (!existsSync(source)) throw badRequest(`续拍片段的文件不存在：${path.basename(source)}`)
      const frame = await extractLastFrame({
        input: source, output: path.join(framesDir, `${entry.id}.jpg`), ffmpeg: ffmpegBin, signal,
      })
      const bytes = await readFile(frame)
      return {
        dataUrl: `data:image/jpeg;base64,${bytes.toString('base64')}`,
        fields: { firstFrameFrom: entry.id },
      }
    }
    if (request.keyframeId) {
      const entry = runtime.state.keyframes.find((item) => item.id === request.keyframeId)
      if (entry === undefined) throw badRequest(`找不到这张关键帧：${request.keyframeId}`)
      const target = path.join(keyframesDir, entry.file)
      if (!existsSync(target)) throw badRequest(`关键帧文件不存在：${entry.file}`)
      const bytes = await readFile(target)
      return {
        dataUrl: `data:${entry.mime};base64,${bytes.toString('base64')}`,
        fields: { keyframeId: entry.id, firstFrameName: entry.name },
      }
    }
    const entry = await importKeyframeFile(request.firstFramePath)
    const bytes = await readFile(path.join(keyframesDir, entry.file))
    return {
      dataUrl: `data:${entry.mime};base64,${bytes.toString('base64')}`,
      fields: { keyframeId: entry.id, firstFrameName: entry.name },
    }
  }

  /** 尾帧：从已经上传的关键帧库选，或把本地图片收进关键帧库，再统一成 data URL。 */
  async function resolveLastFrame(request) {
    const sources = [request.lastFrameId, request.lastFramePath].filter(Boolean)
    if (sources.length > 1) throw badRequest('尾帧只能指定一个来源：lastFrameId / lastFramePath')
    if (sources.length === 0) return {}
    if (request.provider !== 'minimax') {
      throw badRequest('尾帧目前只支持 MiniMax；请把服务商切到 MiniMax')
    }
    if (request.lastFrameId) {
      const entry = runtime.state.keyframes.find((item) => item.id === request.lastFrameId)
      if (entry === undefined) throw badRequest(`找不到这张尾帧：${request.lastFrameId}`)
      const target = path.join(keyframesDir, entry.file)
      if (!existsSync(target)) throw badRequest(`尾帧文件不存在：${entry.file}`)
      const bytes = await readFile(target)
      return {
        dataUrl: `data:${entry.mime};base64,${bytes.toString('base64')}`,
        fields: { lastFrameId: entry.id, lastFrameName: entry.name },
      }
    }
    const entry = await importKeyframeFile(request.lastFramePath)
    const bytes = await readFile(path.join(keyframesDir, entry.file))
    return {
      dataUrl: `data:${entry.mime};base64,${bytes.toString('base64')}`,
      fields: { lastFrameId: entry.id, lastFrameName: entry.name },
    }
  }

  // ---------------------------------------------------------------- 参考视频拆解
  /** 合法的参考视频扩展名；其它一律存成 .mp4，让 ffmpeg 按内容识别。 */
  const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi', '.mpg', '.mpeg', '.flv', '.wmv'])
  const round2 = (value) => Math.round(Number(value) * 100) / 100

  const breakdownView = (entry) => {
    const base = `${ROUTE_BASE}/breakdown/${entry.id}`
    return {
      ...entry,
      sourcePath: entry.file ? path.join(importsDir, entry.file) : '',
      shots: (entry.shots ?? []).map((shot) => ({
        ...shot,
        keyframeUrl: `${base}/frame/${shot.index}.jpg`,
        clipUrl: `${base}/clip/${shot.index}.mp4`,
        keyframePath: path.join(breakdownsDir, entry.id, shot.file),
      })),
    }
  }

  /** 找一个能看图的模型：显式配置 → 当前默认模型 → 第一个声明支持图片输入的已注册模型。 */
  async function resolveAnalysisRoute() {
    const llm = ctx.get('llm')
    if (llm === undefined) {
      return { error: '当前 profile 没有 llm 服务：关掉「让模型写标题/脚本」可以做纯切分，或先启用模型服务' }
    }
    const explicitProvider = String(settings.analysisProvider ?? '').trim()
    const explicitModel = String(settings.analysisModel ?? '').trim()
    if (explicitProvider && explicitModel) return { provider: explicitProvider, model: explicitModel, source: 'config' }
    if (explicitProvider || explicitModel) {
      return { error: 'analysisProvider 与 analysisModel 必须成对配置' }
    }

    const candidates = []
    const selection = ctx.get('agentDefaultModel')?.currentSelection?.()
    if (selection?.provider && selection?.model) candidates.push({ ...selection, source: 'default' })
    for (const provider of llm.listProviders?.() ?? []) {
      if (candidates.some((item) => item.provider === provider.id)) continue
      let models = []
      try {
        models = await llm.listModels(provider.id)
      } catch {
        models = []
      }
      const visual = models.find((model) => Array.isArray(model.inputModalities) && model.inputModalities.includes('image'))
      if (visual !== undefined) candidates.push({ provider: provider.id, model: visual.id, source: 'auto' })
    }

    for (const candidate of candidates) {
      let info
      try {
        info = await llm.resolveModelInfo(candidate.provider, candidate.model)
      } catch {
        continue
      }
      const modalities = info?.inputModalities
      if (Array.isArray(modalities) && !modalities.includes('image')) continue
      // 能力未知的模型只在用户显式配置时才冒险；自动挑选必须是明确的「支持图片」。
      if (modalities === undefined && candidate.source !== 'config') continue
      return { provider: candidate.provider, model: candidate.model, source: candidate.source }
    }
    return { error: '没有找到支持图片输入的模型：可以在插件配置里指定 analysisProvider / analysisModel，或关掉「让模型写标题/脚本」只做切分' }
  }

  /**
   * 让视觉模型看一张关键帧，写这一段的标题和可复用脚本。
   * 只发一张图 + 一段文字，按镜头独立请求：某一段失败不影响其它段。
   */
  async function analyzeShot(entry, shot, route, signal) {
    const llm = ctx.get('llm')
    const attachments = ctx.get('attachments')
    if (llm === undefined || attachments === undefined) {
      throw new Error('缺少 llm / attachments 服务，无法分析画面')
    }
    const file = path.join(breakdownsDir, entry.id, shot.file)
    const bytes = await readFile(file)
    const image = await attachments.saveImage({
      data: new Uint8Array(bytes),
      mediaType: 'image/jpeg',
      name: `${entry.name.slice(0, 40)}-shot-${shot.index + 1}`,
    })
    const prompts = shotPrompts({
      language: entry.language,
      index: shot.index,
      count: entry.shots.length,
      start: shot.start,
      end: shot.end,
      duration: shot.duration,
      brief: entry.brief,
      dialogue: shot.dialogue ?? '',
      hasSpeech: Boolean(shot.hasSpeech),
      transcriptSource: entry.transcriptSource ?? '',
    })
    const call = await llm.prepareCall({ provider: route.provider, model: route.model, maxTokens: 900 }, signal, (controls, model) => {
      // 看画面写脚本不需要最深的推理档：用该模型支持的最低一档，快且省。
      const effort = model?.reasoning?.efforts?.[0]?.id
      return effort === undefined ? controls : { ...controls, reasoningEffort: effort }
    })
    const options = {
      ...call.config,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompts.user },
          { type: 'image', attachment: image },
        ],
      }],
      system: prompts.system,
      signal,
    }
    let text = ''
    let reason
    for await (const chunk of call.stream(options)) {
      if (chunk.type === 'text-delta') text += chunk.text
      else if (chunk.type === 'finish') reason = chunk.reason
    }
    if (reason?.kind === 'error' || reason?.kind === 'aborted') {
      throw new Error(reason.failure?.message || '模型调用失败')
    }
    if (reason?.kind === 'max-tokens') throw new Error('模型输出被截断，请减少分段数或换个模型')
    return parseShotOutput(text)
  }

  /** 整体分析：一次纯文本请求，给整条参考片写 overview 和每段的 role/note。 */
  async function analyzeOverview(entry, route, signal) {
    const llm = ctx.get('llm')
    if (llm === undefined) throw new Error('缺少 llm 服务，无法做整体分析')
    const prompts = overviewPrompt({
      language: entry.language,
      brief: entry.brief,
      duration: entry.duration,
      shots: entry.shots,
    })
    const call = await llm.prepareCall({ provider: route.provider, model: route.model, maxTokens: 1200 }, signal, (controls, model) => {
      const effort = model?.reasoning?.efforts?.[1]?.id ?? model?.reasoning?.efforts?.[0]?.id
      return effort === undefined ? controls : { ...controls, reasoningEffort: effort }
    })
    let text = ''
    let reason
    for await (const chunk of call.stream({
      ...call.config,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompts.user }] }],
      system: prompts.system,
      signal,
    })) {
      if (chunk.type === 'text-delta') text += chunk.text
      else if (chunk.type === 'finish') reason = chunk.reason
    }
    if (reason?.kind === 'error' || reason?.kind === 'aborted') {
      throw new Error(reason.failure?.message || '整体分析失败')
    }
    return parseOverview(text)
  }

  /** 删掉一条拆解留下的源视频、关键帧和懒切片段。 */
  async function removeBreakdownFiles(entry) {
    const files = new Set()
    if (entry.file) files.add(entry.file)
    for (const source of entry.sources ?? []) if (source?.file) files.add(source.file)
    for (const file of files) await rm(path.join(importsDir, file), { force: true }).catch(() => {})
    await rm(path.join(breakdownsDir, entry.id), { recursive: true, force: true }).catch(() => {})
  }

  /**
   * 参考视频按一次性素材处理：这一条跑完（无论成败），其它已经结束的记录
   * 连同源视频副本、关键帧、导出片段一起清掉，磁盘上只留最新一份，不留历史。
   * 还在跑的不动，免得把别的任务从列表里抽走。
   */
  async function supersedeOtherBreakdowns(entry) {
    const stale = runtime.state.breakdowns.filter((item) => item.id !== entry.id && !runtime.breakdowns.has(item.id))
    if (stale.length === 0) return
    const staleIds = new Set(stale.map((item) => item.id))
    runtime.state.breakdowns = runtime.state.breakdowns.filter((item) => !staleIds.has(item.id))
    for (const dropped of stale) await removeBreakdownFiles(dropped)
    await persist()
  }

  /** 超出保留上限时删旧的；正在跑的那条先留着。 */
  async function pruneBreakdowns() {
    const limit = Math.max(1, Number(settings.breakdownLimit) || DEFAULTS.breakdownLimit)
    const keep = []
    const drop = []
    for (const entry of runtime.state.breakdowns) {
      if (keep.length < limit || runtime.breakdowns.has(entry.id)) keep.push(entry)
      else drop.push(entry)
    }
    if (drop.length === 0) return
    runtime.state.breakdowns = keep
    for (const entry of drop) await removeBreakdownFiles(entry)
    await persist()
  }

  /** 拆解流水线：探镜头切换 → 抽关键帧 → 逐段写标题/脚本。 */
  async function runBreakdown(entry) {
    const controller = new AbortController()
    const timeoutMs = Math.max(30_000, Number(settings.analysisTimeoutMs) || DEFAULTS.analysisTimeoutMs)
    const timer = setTimeout(() => controller.abort(new Error('拆解超时，请减少分段数或稍后重试')), timeoutMs)
    const signal = controller.signal
    const dir = path.join(breakdownsDir, entry.id)
    let source = entry.file ? path.join(importsDir, entry.file) : ''
    try {
      entry.status = 'running'
      entry.error = ''
      entry.hint = ''
      entry.analysisError = ''
      entry.shots = []
      entry.overview = ''
      entry.hasSpeech = false
      entry.updatedAt = Date.now()

      // 多文件草稿：先把来源合成一条工作视频（拼视频段 / 盖音轨 / 读字幕）。
      if (!source && Array.isArray(entry.sources) && entry.sources.length > 0) {
        entry.stage = 'compose'
        await persist()
        const composed = await composeSources(entry, signal)
        entry.file = composed.file
        entry.duration = round2(composed.info.duration)
        entry.width = composed.info.width
        entry.height = composed.info.height
        entry.hasAudio = Boolean(composed.info.hasAudio)
        entry.transcript = composed.transcript
        entry.transcriptSource = composed.transcriptSource
        source = path.join(importsDir, entry.file)
      }
      if (!source) throw new Error('缺参考视频文件')
      entry.stage = 'detect'
      entry.updatedAt = Date.now()
      await persist()

      const scenes = await detectScenes({ input: source, ffmpeg: ffmpegBin, signal })
      // 人声/静音检测只读音频，不花钱；没有音轨时返回空数组，切点退回镜头切换/均分。
      const speech = entry.hasAudio
        ? await detectSpeech({ input: source, ffmpeg: ffmpegBin, signal, duration: entry.duration })
        : []
      const plan = planSegments(entry.duration, entry.segments, scenes, speech)

      entry.stage = 'frames'
      await persist()
      await mkdir(dir, { recursive: true })
      for (const part of plan) {
        const file = `shot-${part.index + 1}.jpg`
        const at = Math.min(Math.max(part.start + part.duration * 0.35, part.start + 0.05), part.end - 0.05)
        await extractFrameAt({ input: source, output: path.join(dir, file), time: at, ffmpeg: ffmpegBin, signal })
        entry.shots.push({
          index: part.index,
          start: round2(part.start),
          end: round2(part.end),
          duration: round2(part.duration),
          file,
          title: '',
          script: '',
          dialogue: '',
          hasSpeech: false,
          role: '',
          note: '',
          error: '',
        })
        await persist()
      }
  /**
   * 用 Host 的本地语音转写（speechToText 服务）转写整条音轨，再按时间码分给各段。
   *
   * 只在这个前提下跑：没有字幕、有音轨、没有配 transcribeCommand。转写以「一句」为单位：
   * 先用 silencedetect 把音轨按停顿切开，逐句转写、每句带自己的起止时间，最后仍由
   * annotateShots 按重叠归属到镜头。整段整段地转写会在镜头边界把句子拦腰截断
   * （「…消费者权益。」「保护法第 20 条规定…」），按停顿切句就不会。
   * 服务不在（没启用本地转写插件）或首次下载模型失败时返回空，不影响拆解本身。
   */
  async function transcribeTrackWithService(entry, source, signal) {
    const speech = ctx.get('speechToText')
    if (speech === undefined) {
      return { cues: [], source: '', error: '当前 profile 没有启用本地语音转写，台词只能来自字幕' }
    }
    const providerId = String(speech.snapshot?.()?.selection?.providerId ?? '')
    if (!providerId) return { cues: [], source: '', error: '本地语音转写没有可用的识别器' }
    const known = (speech.snapshot?.()?.providers ?? []).some((item) => item.id === providerId)
    if (!known) return { cues: [], source: '', error: `本地语音转写里没有识别器「${providerId}」` }
    // 首次使用要下载运行库/模型，这里等它就绪；等不到就退回「有声音（未转写）」。
    const ready = await ensureSpeechReady(speech, providerId, signal)
    if (!ready) return { cues: [], source: '', error: '本地语音转写没准备好（首次使用需要下载模型），这次先不配台词' }
    // auto 让识别器自己判中英，避免 provider 只声明了部分语言时整条失败。
    const language = 'auto'
    const duration = Number(entry.duration) > 0 ? Number(entry.duration) : 0
    const voiced = await detectSpeech({ input: source, ffmpeg: ffmpegBin, signal, duration })
    const dir = path.join(breakdownsDir, entry.id)
    // 长片子整条解码会吃内存：15 分钟以内一次解码完，切句时把切点吸附到能量凹陷上；
    // 更长的片子按句各自抽音频，不吸附（切点仍是固定秒数）。
    const whole = duration > 0 && duration <= 900
    const pcm = whole ? await readTrackPcm(entry, source, signal) : null
    const profile = pcm === null ? null : energyProfile(pcm)
    const snap = profile === null
      ? undefined
      : (time) => snapToDip(profile, time, { hopSeconds: 0.02, windowSeconds: 2 })
    const utterances = planUtterances(voiced, duration, snap === undefined ? {} : { snap })
    const cues = []
    let firstError = ''
    for (const [index, utterance] of utterances.entries()) {
      signal.throwIfAborted()
      let wav = ''
      try {
        let audio
        if (pcm !== null) {
          const from = Math.max(0, Math.round(utterance.start * 32000))
          const to = Math.min(pcm.length, Math.round(utterance.end * 32000))
          if (to - from < 640) continue
          audio = wavFromPcm(pcm.subarray(from, to))
        } else {
          wav = path.join(dir, `asr-${index + 1}.wav`)
          await extractAudioWav({
            input: source, output: wav,
            start: utterance.start, duration: utterance.end - utterance.start,
            ffmpeg: ffmpegBin, signal,
          })
          audio = await readFile(wav)
        }
        const text = cleanUtterance((await speech.transcribe(speech.resolve({ audio, language }), signal))?.text)
        if (text) cues.push({ start: utterance.start, end: utterance.end, text })
      } catch (error) {
        if (signal.aborted) throw error
        // 单句失败不该让整条拆解失败：跳过这一句。
        if (!firstError) firstError = `第 ${index + 1} 句（${utterance.start.toFixed(1)}s）：${error?.message ?? error}`
      } finally {
        if (wav) await rm(wav, { force: true }).catch(() => {})
      }
    }
    // 切点处的半句接回去，再交出去按重叠分给镜头。
    if (cues.length > 0) return { cues: mergeCueFragments(cues), source: 'speech-to-text', error: '' }
    return { cues, source: '', error: firstError || '这条音轨里没识别出人声' }
  }

  /** 整条音轨解码成 16kHz 单声道 PCM；解不出来返回 null，退回逐句抽音频。 */
  async function readTrackPcm(entry, source, signal) {
    const wav = path.join(breakdownsDir, entry.id, 'asr-track.wav')
    try {
      await extractAudioWav({
        input: source, output: wav, start: 0,
        duration: Number(entry.duration) > 0 ? Number(entry.duration) : 0,
        ffmpeg: ffmpegBin, signal,
      })
      const bytes = canonicalWav(await readFile(wav))
      return bytes.length > 44 ? Buffer.from(bytes.subarray(44)) : null
    } catch (error) {
      if (signal.aborted) throw error
      return null
    } finally {
      await rm(wav, { force: true }).catch(() => {})
    }
  }

  /** 等本地识别器进入 ready/standby；首次会触发模型下载。 */
  async function ensureSpeechReady(speech, providerId, signal) {
    const phaseOf = () => {
      const snapshot = speech.snapshot?.() ?? {}
      const provider = (snapshot.providers ?? []).find((item) => item.id === providerId)
      return provider?.preparation?.phase ?? 'ready'
    }
    const usable = () => ['ready', 'standby'].includes(phaseOf())
    if (usable()) return true
    try {
      speech.prepare(providerId)
    } catch {
      return false
    }
    const limit = Date.now() + 10 * 60_000
    while (!signal.aborted && Date.now() < limit) {
      if (usable()) return true
      if (['failed', 'cancelled', 'unprepared'].includes(phaseOf())) return false
      await sleep(700, signal)
    }
    return usable()
  }

      // 没有字幕、也没配转写命令时，用 Host 的本机语音转写给每段配上台词。
      if ((entry.transcript ?? []).length === 0 && entry.hasAudio && !String(settings.transcribeCommand ?? '').trim()) {
        entry.stage = 'transcribe'
        entry.updatedAt = Date.now()
        await persist()
        const asr = await transcribeTrackWithService(entry, source, signal)
        if (asr.cues.length > 0) {
          entry.transcript = asr.cues
          entry.transcriptSource = asr.source
          entry.transcriptError = ''
          entry.hasSpeech = true
        } else if (asr.error) {
          entry.transcriptError = asr.error
        }
        await persist()
      }
      // 台词按重叠分给某一段；没有台词时也标出「这一段有人声」。
      annotateShots(entry.shots, entry.transcript ?? [], speech)
      await persist()

      if (entry.analyze) {
        entry.stage = 'analyze'
        await persist()
        const route = await resolveAnalysisRoute()
        if (route.error) {
          entry.analysisError = route.error
        } else {
          entry.analysis = { provider: route.provider, model: route.model, source: route.source }
          for (const shot of entry.shots) {
            let lastError
            // 解析失败（模型偶尔不守 JSON 格式）重试一次；网络/鉴权失败也重试一次。
            for (let attempt = 0; attempt < 2; attempt += 1) {
              try {
                const result = await analyzeShot(entry, shot, route, signal)
                shot.title = result.title
                shot.script = result.script
                shot.error = ''
                lastError = undefined
                break
              } catch (error) {
                lastError = error
                if (signal.aborted) break
              }
            }
            if (lastError !== undefined) {
              shot.error = String(lastError?.message ?? lastError)
              if (!entry.analysisError) entry.analysisError = shot.error
            }
            entry.updatedAt = Date.now()
            await persist()
          }

          // 逐段写完后再通读一遍：整体结构 + 每段的 role/note。失败不影响逐段结果。
          if (entry.overviewRequested && entry.shots.length > 0) {
            entry.stage = 'overview'
            await persist()
            try {
              const overview = await analyzeOverview(entry, route, signal)
              if (overview !== null) {
                entry.overview = overview.overview
                for (const beat of overview.beats) {
                  const shot = entry.shots.find((item) => item.index === beat.index - 1)
                  if (shot === undefined) continue
                  if (beat.role) shot.role = beat.role
                  if (beat.note) shot.note = beat.note
                }
              }
            } catch (error) {
              if (!entry.analysisError) entry.analysisError = String(error?.message ?? error)
            }
          }
        }
      }

      entry.status = 'succeeded'
      entry.stage = 'done'
      entry.finishedAt = Date.now()
    } catch (error) {
      entry.status = 'failed'
      entry.stage = 'done'
      entry.error = String(error?.message ?? error)
      entry.hint = String(error?.hint ?? '')
      entry.finishedAt = Date.now()
    } finally {
      clearTimeout(timer)
      entry.updatedAt = Date.now()
      await persist()
    }
  }

  function startBreakdown(entry) {
    const promise = runBreakdown(entry)
      .catch(() => {})
      .finally(() => {
        runtime.breakdowns.delete(entry.id)
        void supersedeOtherBreakdowns(entry)
        void pruneBreakdowns()
      })
    runtime.breakdowns.set(entry.id, promise)
    return promise
  }

  /** 等一次拆解跑完；超时返回当前记录（后台继续）。 */
  async function awaitBreakdown(entry, { timeoutMs = Number(settings.analysisTimeoutMs) + 60_000, signal } = {}) {
    const deadline = Date.now() + Math.max(1_000, timeoutMs)
    while (runtime.breakdowns.has(entry.id)) {
      if (signal?.aborted || Date.now() >= deadline) return entry
      await sleep(500, signal)
    }
    return entry
  }

  /** 落一条拆解记录并开始跑；源视频已经放到 imports/ 里。 */
  function createBreakdown({
    id, file, name, info, bytes, segments, analyze, language, brief,
    overviewRequested = true, sources = [], transcript = [], transcriptSource = '',
  }) {
    const entry = {
      id,
      name: normalizeTitle(name) || '参考视频',
      file,
      bytes,
      duration: round2(info.duration),
      width: info.width,
      height: info.height,
      segments,
      analyze: Boolean(analyze),
      overviewRequested: Boolean(overviewRequested),
      language,
      brief,
      sources,
      transcript,
      transcriptSource,
      transcriptError: '',
      hasAudio: Boolean(info.hasAudio),
      hasSpeech: false,
      overview: '',
      status: 'running',
      stage: 'detect',
      analysis: null,
      analysisError: '',
      error: '',
      hint: '',
      shots: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      finishedAt: null,
    }
    const limit = Math.max(1, Number(settings.breakdownLimit) || DEFAULTS.breakdownLimit)
    const next = [entry, ...runtime.state.breakdowns]
    runtime.state.breakdowns = next.slice(0, limit)
    void persist()
    startBreakdown(entry)
    return entry
  }

  /** 归一化一次拆解请求；面板与工具共用。 */
  function normalizeBreakdownInput(input = {}) {
    const segments = input.segments === undefined || input.segments === null || input.segments === ''
      ? 6 : Number(input.segments)
    if (!Number.isInteger(segments) || segments < 2 || segments > 12) {
      throw badRequest('分段数必须是 2–12 的整数')
    }
    return {
      segments,
      analyze: input.analyze === undefined ? true : Boolean(input.analyze),
      overviewRequested: input.overview === undefined ? true : Boolean(input.overview),
      language: String(input.language ?? '').toLowerCase().startsWith('en') ? 'en' : 'zh',
      brief: String(input.brief ?? '').replace(/\s+/gu, ' ').trim().slice(0, 200),
    }
  }

  /** 把上传的视频流式写进 imports/，超过上限就中断并删掉半截文件。 */
  async function receiveVideo(req, dest, maxBytes) {
    await mkdir(path.dirname(dest), { recursive: true })
    const out = createWriteStream(dest)
    const finished = new Promise((resolve, reject) => {
      out.once('finish', resolve)
      out.once('error', reject)
    })
    finished.catch(() => {})
    let bytes = 0
    try {
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes > maxBytes) {
          throw badRequest(`单个文件不能超过 ${Math.round(maxBytes / 1024 / 1024)} MB`)
        }
        if (!out.write(chunk)) {
          await new Promise((resolve, reject) => {
            out.once('drain', resolve)
            out.once('error', reject)
          })
        }
      }
      out.end()
      await finished
      if (bytes === 0) throw badRequest('上传的文件是空的')
      return bytes
    } catch (error) {
      out.destroy()
      await rm(dest, { force: true }).catch(() => {})
      throw error
    }
  }

  function extensionOf(name) {
    const ext = path.extname(String(name ?? '')).toLowerCase()
    return VIDEO_EXTENSIONS.has(ext) ? ext : '.mp4'
  }

  /** 面板上传：先落盘，再用 ffprobe 确认它真的是视频。 */
  async function importUploadedVideo(req, input = {}) {
    const options = normalizeBreakdownInput(input)
    const name = String(input.name ?? '').trim() || '参考视频'
    const id = randomUUID().slice(0, 8)
    const file = `${id}${extensionOf(name)}`
    const dest = path.join(importsDir, file)
    const bytes = await receiveVideo(req, dest, Math.max(1, Number(settings.breakdownMaxBytes) || DEFAULTS.breakdownMaxBytes))
    try {
      const info = await probeVideo(dest, { ffprobe: ffprobeBin })
      return createBreakdown({ id, file, name, info, bytes, ...options })
    } catch (error) {
      await rm(dest, { force: true }).catch(() => {})
      throw badRequest(`不是可识别的视频文件：${String(error?.message ?? error)}`)
    }
  }

  /** 智能体/重试：从本机路径复制一份到 imports/（不动原文件）。 */
  async function importLocalVideo(filePath, input = {}) {
    const options = normalizeBreakdownInput(input)
    const resolved = path.resolve(String(filePath ?? ''))
    const info = await stat(resolved).catch(() => null)
    if (info === null || !info.isFile()) throw badRequest(`视频不存在：${filePath}`)
    const id = randomUUID().slice(0, 8)
    const file = `${id}${extensionOf(resolved)}`
    const dest = path.join(importsDir, file)
    await mkdir(importsDir, { recursive: true })
    await copyFile(resolved, dest)
    try {
      const probed = await probeVideo(dest, { ffprobe: ffprobeBin })
      return createBreakdown({
        id,
        file,
        name: path.basename(resolved).replace(/\.[^.]+$/u, ''),
        info: probed,
        bytes: info.size,
        ...options,
      })
    } catch (error) {
      await rm(dest, { force: true }).catch(() => {})
      throw badRequest(`不是可识别的视频文件：${String(error?.message ?? error)}`)
    }
  }

  // ---------------------------------------------------------------- 多文件导入
  // 一条参考片可能拆成：若干视频分段 + 一条单独的音轨 + 字幕文件。
  // 面板先把文件逐个存成草稿的来源，再统一合成一条工作视频去拆解。
  const SOURCE_LIMIT = 12
  const SOURCE_KINDS = new Set(['video', 'audio', 'subtitle'])

  function sourceKindOf(name, fallback = '') {
    const ext = path.extname(String(name ?? '')).toLowerCase()
    if (VIDEO_EXTENSIONS.has(ext)) return 'video'
    if (AUDIO_EXTENSIONS.has(ext)) return 'audio'
    if (SUBTITLE_EXTENSIONS.has(ext)) return 'subtitle'
    return SOURCE_KINDS.has(fallback) ? fallback : ''
  }

  function sourceExtension(name, kind) {
    const ext = path.extname(String(name ?? '')).toLowerCase()
    if (kind === 'video' && VIDEO_EXTENSIONS.has(ext)) return ext
    if (kind === 'audio' && AUDIO_EXTENSIONS.has(ext)) return ext
    if (kind === 'subtitle' && SUBTITLE_EXTENSIONS.has(ext)) return ext
    return kind === 'subtitle' ? '.srt' : kind === 'audio' ? '.m4a' : '.mp4'
  }

  function findBreakdown(id) {
    return runtime.state.breakdowns.find((item) => item.id === String(id ?? ''))
  }

  /** 草稿：先占一条记录，后续每个文件都挂到它下面，最后再点开始。 */
  function createDraft(name = '') {
    const limit = Math.max(1, Number(settings.breakdownLimit) || DEFAULTS.breakdownLimit)
    const now = Date.now()
    const entry = {
      id: randomUUID().slice(0, 8),
      name: normalizeTitle(name) || '参考视频',
      file: '',
      bytes: 0,
      duration: 0,
      width: 0,
      height: 0,
      segments: 6,
      analyze: true,
      overviewRequested: true,
      language: 'zh',
      brief: '',
      sources: [],
      transcript: [],
      transcriptSource: '',
      transcriptError: '',
      hasAudio: false,
      hasSpeech: false,
      overview: '',
      status: 'draft',
      stage: 'upload',
      analysis: null,
      analysisError: '',
      error: '',
      hint: '',
      shots: [],
      createdAt: now,
      updatedAt: now,
      finishedAt: null,
    }
    const next = [entry, ...runtime.state.breakdowns]
    runtime.state.breakdowns = next.slice(0, limit)
    void persist()
    return entry
  }

  /** 追加一个来源文件：视频/音频要能读出来，字幕要能解析出至少一条时间码。 */
  async function attachSource(entry, req, { kind, name }) {
    if ((entry.sources ?? []).length >= SOURCE_LIMIT) {
      throw badRequest(`一条拆解最多 ${SOURCE_LIMIT} 个文件`)
    }
    const label = String(name ?? '').trim() || '文件'
    const requestedKind = SOURCE_KINDS.has(kind) ? kind : sourceKindOf(label)
    if (!requestedKind) throw badRequest(`不认识这个文件类型：${label}`)
    const ext = sourceExtension(label, requestedKind)
    const file = `${entry.id}.${(entry.sources ?? []).length + 1}${ext}`
    const dest = path.join(importsDir, file)
    const bytes = await receiveVideo(req, dest, Math.max(1, Number(settings.breakdownMaxBytes) || DEFAULTS.breakdownMaxBytes))
    let resolvedKind = requestedKind
    let info = null
    try {
      if (requestedKind === 'subtitle') {
        const raw = await readFile(dest)
        const cues = parseSubtitle(raw, ext)
        if (cues.length === 0) throw new Error('没有可识别的时间码（需要 SRT / VTT / ASS）')
        info = { duration: 0 }
      } else {
        // 不只看扩展名：音轨也常被封装成 .mp4/.mov。按实际流判断视频还是音频。
        const media = await probeMedia(dest, { ffprobe: ffprobeBin })
        if (media.hasVideo) {
          resolvedKind = 'video'
          info = media
        } else if (media.hasAudio) {
          resolvedKind = 'audio'
          info = media
        } else {
          throw new Error('既没有画面也没有音轨')
        }
      }
    } catch (error) {
      await rm(dest, { force: true }).catch(() => {})
      throw badRequest(`${label} 不能用：${String(error?.message ?? error)}`)
    }
    // 记录名优先跟第一个视频文件走：用户可能先选了音轨/字幕。
    if (resolvedKind === 'video' && !(entry.sources ?? []).some((source) => source.kind === 'video')) {
      const candidate = normalizeTitle(label.replace(/\.[^.]+$/u, ''))
      if (candidate) entry.name = candidate
    }
    entry.sources = [...(entry.sources ?? []), {
      id: randomUUID().slice(0, 6),
      kind: resolvedKind,
      file,
      name: label.slice(0, 120),
      bytes,
      duration: round2(info.duration ?? 0),
    }]
    entry.bytes = Number(entry.bytes || 0) + bytes
    entry.updatedAt = Date.now()
    await persist()
    return entry
  }

  function shellQuote(value) {
    return `'${String(value).replace(/'/g, `'\\''`)}'`
  }

  /**
   * 可选的本机转写：配置了 transcribeCommand 才跑。命令拿到一个 16kHz 单声道 wav 路径，
   * 需要把带时间码的字幕（SRT/VTT）打到 stdout。没有配置就跳过，不阻塞拆解。
   */
  async function transcribeWithCommand(entry, videoFile, signal) {
    const command = String(settings.transcribeCommand ?? '').trim()
    if (!command) return { cues: [], error: '' }
    const dir = path.join(breakdownsDir, entry.id)
    const wav = path.join(dir, 'audio.wav')
    try {
      await mkdir(dir, { recursive: true })
      await runTool(ffmpegBin, [
        '-y', '-hide_banner', '-nostdin', '-loglevel', 'error',
        '-i', videoFile, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav,
      ], { signal, timeoutMs: 20 * 60_000 })
      const invocation = command.includes('{input}') ? command.split('{input}').join(shellQuote(wav)) : `${command} ${shellQuote(wav)}`
      const { stdout } = await runTool('/bin/sh', ['-c', invocation], {
        signal,
        timeoutMs: Math.max(60_000, Number(settings.analysisTimeoutMs) || DEFAULTS.analysisTimeoutMs),
      })
      const cues = parseSubtitle(stdout, '.srt')
      if (cues.length === 0) return { cues: [], error: '转写命令没有输出带时间码的字幕（需要 SRT/VTT）' }
      return { cues, error: '' }
    } catch (error) {
      return { cues: [], error: `转写失败：${String(error?.message ?? error)}` }
    } finally {
      await rm(wav, { force: true }).catch(() => {})
    }
  }

  /** 多段音频按顺序接成一条；只处理音频流。 */
  async function concatAudioFiles({ inputs, output, signal }) {
    const args = ['-y', '-hide_banner', '-nostdin', '-loglevel', 'error']
    for (const input of inputs) args.push('-i', input)
    const filter = `${inputs.map((_, index) => `[${index}:a]`).join('')}concat=n=${inputs.length}:v=0:a=1[a]`
    args.push('-filter_complex', filter, '-map', '[a]', '-c:a', 'aac', '-b:a', '192k', output)
    await runTool(ffmpegBin, args, { signal, timeoutMs: 20 * 60_000 })
    const info = await stat(output).catch(() => null)
    if (info === null || info.size === 0) throw new Error('合并音轨失败')
    return output
  }

  /** 把单独的音轨盖到视频上；视频编码不兼容 mp4 时退回重编码。 */
  async function muxAudioTrack({ video, audio, output, signal }) {
    const probe = await probeMedia(video, { ffprobe: ffprobeBin }).catch(() => null)
    const tag = probe !== null && /hevc|h265/i.test(probe.codec) ? ['-tag:v', 'hvc1'] : []
    const args = [
      '-y', '-hide_banner', '-nostdin', '-loglevel', 'error',
      '-i', video, '-i', audio,
      '-map', '0:v:0', '-map', '1:a:0',
      '-shortest', '-movflags', '+faststart',
    ]
    try {
      await runTool(ffmpegBin, [...args, ...tag, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', output], { signal, timeoutMs: 20 * 60_000 })
    } catch {
      await rm(output, { force: true }).catch(() => {})
      await runTool(ffmpegBin, [...args, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', output], { signal, timeoutMs: 40 * 60_000 })
    }
    const info = await stat(output).catch(() => null)
    if (info === null || info.size === 0) throw new Error('音画合并没有成功')
    return output
  }

  /**
   * 把草稿里的来源合成一条工作视频：多个视频段先拼、单独音轨再盖上去，
   * 字幕解析成台词；没有字幕时可选跑一次本机转写命令。
   */
  async function composeSources(entry, signal) {
    const sources = entry.sources ?? []
    const videos = sources.filter((source) => source.kind === 'video')
    const audios = sources.filter((source) => source.kind === 'audio')
    const subtitles = sources.filter((source) => source.kind === 'subtitle')
    if (videos.length === 0) throw badRequest('至少要导入一个视频文件')
    const workDir = path.join(dataDir, 'tmp', entry.id)
    await mkdir(workDir, { recursive: true })
    let working = path.join(importsDir, videos[0].file)
    try {
      if (videos.length > 1) {
        const output = path.join(importsDir, `${entry.id}.work.mp4`)
        await concatClips({
          inputs: videos.map((source) => path.join(importsDir, source.file)),
          output,
          workDir: path.join(workDir, 'concat'),
          ffmpeg: ffmpegBin,
          ffprobe: ffprobeBin,
          signal,
        })
        working = output
      }
      if (audios.length > 0) {
        let audio = path.join(importsDir, audios[0].file)
        if (audios.length > 1) {
          audio = path.join(workDir, 'audio.m4a')
          await concatAudioFiles({ inputs: audios.map((source) => path.join(importsDir, source.file)), output: audio, signal })
        }
        const muxed = path.join(workDir, 'muxed.mp4')
        await muxAudioTrack({ video: working, audio, output: muxed, signal })
        const dest = path.join(importsDir, `${entry.id}.work.mp4`)
        await rename(muxed, dest)
        working = dest
      }
      const info = await probeVideo(working, { ffprobe: ffprobeBin, signal })
      if (!(info.duration > 0)) throw badRequest('读不出参考视频的时长')
      // 字幕和视频段一一对应时，按前面各段的时长把字幕时间轴往后挪；
      // 对不齐就只用第一条，并在记录上说明，避免几条字幕都从 0 秒开始叠在一起。
      let pairingNote = ''
      const pairs = []
      if (subtitles.length === videos.length && videos.length > 1) {
        let offset = 0
        for (const [index, subtitle] of subtitles.entries()) {
          pairs.push({ subtitle, offset })
          offset += Number(videos[index].duration) || 0
        }
      } else if (subtitles.length > 0) {
        pairs.push({ subtitle: subtitles[0], offset: 0 })
        if (subtitles.length > 1) pairingNote = '有多个字幕文件，时间轴无法自动对齐，只用了第一个'
      }
      const cues = []
      for (const pair of pairs) {
        const raw = await readFile(path.join(importsDir, pair.subtitle.file)).catch(() => null)
        if (raw === null) continue
        for (const cue of parseSubtitle(raw, path.extname(pair.subtitle.file))) {
          cues.push({ start: cue.start + pair.offset, end: cue.end + pair.offset, text: cue.text })
        }
      }
      cues.sort((a, b) => a.start - b.start || a.end - b.end)
      let transcript = cues.slice(0, MAX_CUES)
      let transcriptSource = transcript.length > 0 ? 'subtitle' : ''
      entry.transcriptError = pairingNote
      if (transcript.length === 0) {
        const result = await transcribeWithCommand(entry, working, signal)
        if (result.cues.length > 0) {
          transcript = result.cues
          transcriptSource = 'command'
        }
        entry.transcriptError = result.error || pairingNote
      }
      return { file: path.relative(importsDir, working), info, transcript, transcriptSource }
    } finally {
      await rm(workDir, { recursive: true, force: true }).catch(() => {})
    }
  }

  /** 草稿上传完，带着选项开始：真正合成放到 runBreakdown 里，接口可以立刻返回。 */
  async function startDraft(id, input = {}) {
    const entry = findBreakdown(id)
    if (entry === undefined) throw badRequest('没有这条拆解记录')
    if (runtime.breakdowns.has(entry.id)) throw badRequest('这条拆解还在跑')
    if ((entry.sources ?? []).length === 0) throw badRequest('还没有上传任何文件')
    Object.assign(entry, normalizeBreakdownInput(input))
    entry.file = ''
    entry.status = 'running'
    entry.stage = 'compose'
    entry.shots = []
    entry.analysis = null
    entry.analysisError = ''
    entry.error = ''
    entry.hint = ''
    entry.overview = ''
    entry.transcript = []
    entry.transcriptSource = ''
    entry.transcriptError = ''
    entry.finishedAt = null
    entry.updatedAt = Date.now()
    await persist()
    startBreakdown(entry)
    return entry
  }

  /** 重试用同一条已导入的源视频，不重复上传。 */
  async function retryBreakdown(id, input = {}) {
    const entry = runtime.state.breakdowns.find((item) => item.id === String(id ?? ''))
    if (entry === undefined) throw badRequest('没有这条拆解记录')
    if (runtime.breakdowns.has(entry.id)) throw badRequest('这条拆解还在跑')
    const hasSources = (entry.sources ?? []).length > 0
    if (!hasSources && !existsSync(path.join(importsDir, entry.file))) {
      throw badRequest('源视频文件已经不在了，请重新导入')
    }
    const options = normalizeBreakdownInput({
      segments: input.segments ?? entry.segments,
      analyze: input.analyze ?? entry.analyze,
      overview: input.overview ?? entry.overviewRequested,
      language: input.language ?? entry.language,
      brief: input.brief ?? entry.brief,
    })
    Object.assign(entry, options)
    // 有来源的记录重新合成一次：拼好的工作文件丢了也能重来。
    if (hasSources) entry.file = ''
    entry.analysis = null
    entry.analysisError = ''
    entry.overview = ''
    entry.finishedAt = null
    await persist()
    startBreakdown(entry)
    return entry
  }

  async function deleteBreakdown(id) {
    const key = String(id ?? '')
    const entry = runtime.state.breakdowns.find((item) => item.id === key)
    if (entry === undefined) return false
    if (runtime.breakdowns.has(entry.id)) throw badRequest('正在拆解，等它跑完再删')
    runtime.state.breakdowns = runtime.state.breakdowns.filter((item) => item.id !== key)
    await removeBreakdownFiles(entry)
    await persist()
    return true
  }

  /** 把某一段的关键帧收进「首帧」库，供创作区直接使用。 */
  async function useBreakdownShot(id, index) {
    const entry = runtime.state.breakdowns.find((item) => item.id === String(id ?? ''))
    if (entry === undefined) throw badRequest('没有这条拆解记录')
    const shot = entry.shots[Number(index)]
    if (shot === undefined) throw badRequest('没有这一段')
    const file = path.join(breakdownsDir, entry.id, shot.file)
    if (!existsSync(file)) throw badRequest('关键帧文件不存在，请重新拆解')
    const bytes = await readFile(file)
    const keyframe = await saveKeyframeBuffer(bytes, 'image/jpeg', `${entry.name} · 镜头${shot.index + 1}`)
    return { keyframe: keyframeView(keyframe), title: shot.title ?? '', script: shot.script ?? '' }
  }

  /** 懒切片段：第一次请求时本地重编码，之后直接流式返回。 */
  async function ensureClip(entry, shot, target) {
    const key = `${entry.id}:${shot.index}`
    const running = runtime.clips.get(key)
    if (running !== undefined) return running
    const promise = cutClipFile({
      input: path.join(importsDir, entry.file),
      output: target,
      start: shot.start,
      duration: shot.duration,
      ffmpeg: ffmpegBin,
    }).finally(() => { runtime.clips.delete(key) })
    runtime.clips.set(key, promise)
    return promise
  }

  // ---------------------------------------------------------------- 任务
  function trimJobs() {
    const done = [...runtime.jobs.values()]
      .filter((job) => job.status !== 'running' && job.status !== 'downloading')
      .sort((a, b) => b.createdAt - a.createdAt)
    for (const job of done.slice(25)) runtime.jobs.delete(job.id)
  }

  function createJob(input) {
    const now = Date.now()
    const job = {
      id: randomUUID().slice(0, 8),
      prompt: input.prompt,
      title: input.title || '',
      provider: input.provider,
      model: input.model,
      duration: input.duration,
      ratio: input.ratio,
      resolution: input.resolution,
      status: 'running',
      taskId: input.taskId,
      firstFrameFrom: input.firstFrameFrom || '',
      keyframeId: input.keyframeId || '',
      firstFrameName: input.firstFrameName || '',
      lastFrameId: input.lastFrameId || '',
      lastFrameName: input.lastFrameName || '',
      characterIds: Array.isArray(input.characterIds) ? input.characterIds : [],
      characterNames: Array.isArray(input.characterNames) ? input.characterNames : [],
      generationMode: input.generationMode || '',
      /* 发起这条任务的片段：成片落历史时靠它挂回片段的版本列表。 */
      workId: input.workId || '',
      clipId: input.clipId || '',
      estimate: input.estimate,
      file: '',
      bytes: 0,
      error: '',
      hint: '',
      createdAt: now,
      updatedAt: now,
      finishedAt: null,
      lastPollAt: 0,
      failures: 0,
      polling: false,
    }
    runtime.jobs.set(job.id, job)
    trimJobs()
    return job
  }

  function viewOf(job) {
    const view = {
      id: job.id,
      prompt: job.prompt,
      provider: job.provider,
      model: job.model,
      title: job.title || '',
      duration: job.duration,
      ratio: job.ratio,
      resolution: job.resolution,
      status: job.status,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      elapsedMs: (job.finishedAt ?? Date.now()) - job.createdAt,
      media: job.file ? `${MEDIA_BASE}/${encodeURIComponent(job.file)}` : '',
    }
    if (job.file) view.path = path.join(videosDir, job.file)
    if (job.bytes) view.bytes = job.bytes
    if (job.firstFrameFrom) view.firstFrameFrom = job.firstFrameFrom
    if (job.keyframeId) view.keyframeId = job.keyframeId
    if (job.firstFrameName) view.firstFrameName = job.firstFrameName
    if (job.lastFrameId) view.lastFrameId = job.lastFrameId
    if (job.lastFrameName) view.lastFrameName = job.lastFrameName
    if (job.characterIds?.length) view.characterIds = job.characterIds
    if (job.characterNames?.length) view.characterNames = job.characterNames
    if (job.generationMode) view.generationMode = job.generationMode
    if (job.workId) view.workId = job.workId
    if (job.clipId) view.clipId = job.clipId
    if (job.estimate) view.estimate = job.estimate
    if (job.error) view.error = job.error
    if (job.hint) view.hint = job.hint
    return view
  }

  function historyView(entry) {
    const estimate = entry.estimate ?? estimateFor(entry.provider, entry.model, entry.resolution, entry.duration)
    return {
      ...entry,
      ...estimate ? { estimate } : {},
      media: `${MEDIA_BASE}/${encodeURIComponent(entry.file)}`,
      path: path.join(videosDir, entry.file),
    }
  }

  /** 面板 / 工具共用的只读快照。 */
  async function snapshot() {
    await runtime.ready
    // 至少有一个作品；面板打开即可写片段。
    ensureWork()
    const provider = runtime.state.settings.provider
    const jobs = [...runtime.jobs.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20)
      .map(viewOf)
    const keys = {}
    for (const id of Object.keys(PROVIDERS)) keys[id] = await keyStatus(PROVIDERS[id].keyRef)
    return {
      ok: true,
      provider,
      providers: Object.fromEntries(Object.entries(PROVIDERS).map(([id, value]) => [id, {
        id,
        label: value.label,
        keyRef: value.keyRef,
        docs: value.docs,
        currency: value.currency,
        firstFrame: Boolean(value.firstFrame),
        reference: Boolean(value.reference),
        referenceLimit: Number(value.referenceLimit) || 9,
        defaultModel: value.defaultModel,
        models: Object.entries(value.models).map(([modelId, model]) => ({
          id: modelId,
          label: model.label,
          note: model.note ?? '',
          reference: Boolean(model.reference),
          currency: value.currency,
          unit: 'second',
          price: model.price,
          resolutions: model.resolutions,
          ratios: model.ratios,
          durations: model.durations,
          durationRange: model.durationRange,
          defaults: model.defaults,
        })),
        current: currentParams(id),
      }])),
      pricing: {
        asOf: '2026-11-29',
        usdToCny: Number(settings.usdToCny),
      },
      keys,
      jobs,
      history: runtime.state.history.map(historyView),
      works: runtime.state.works.map(workView),
      work: { limit: WORK_LIMIT },
      keyframes: runtime.state.keyframes.map(keyframeView),
      breakdowns: runtime.state.breakdowns.map(breakdownView),
      breakdown: { maxBytes: Number(settings.breakdownMaxBytes) },
      version: runtime.version,
      videosDir,
    }
  }

  /** 某个服务商上次用过的模型与参数（存进 state.json），缺的用该模型默认值。 */
  function currentParams(id) {
    const def = PROVIDERS[id]
    const saved = runtime.state.settings.params?.[id] ?? {}
    const modelId = def.models[saved.model] ? saved.model : def.defaultModel
    const model = def.models[modelId]
    const merged = { ...model.defaults, ...saved }
    return {
      model: modelId,
      duration: model.durations.includes(Number(merged.duration)) ? Number(merged.duration) : model.defaults.duration,
      ratio: model.ratios.includes(merged.ratio) ? merged.ratio : model.defaults.ratio,
      resolution: model.resolutions.includes(merged.resolution) ? merged.resolution : model.defaults.resolution,
    }
  }

  /** 校验一组参数是否满足模型能力；不满足时抛出 400。 */
  function assertModelParams(providerId, modelId, values) {
    const def = PROVIDERS[providerId]
    const model = def.models[modelId]
    const duration = Number(values.duration)
    const [min, max] = model.durationRange
    if (!Number.isInteger(duration) || duration < min || duration > max) {
      throw badRequest(`${def.label} ${modelId} 的时长必须是 ${min}–${max} 秒的整数`)
    }
    if (!model.ratios.includes(values.ratio)) {
      throw badRequest(`${def.label} ${modelId} 不支持 ${values.ratio}，可选 ${model.ratios.join(' / ')}`)
    }
    if (!model.resolutions.includes(values.resolution)) {
      throw badRequest(`${def.label} ${modelId} 不支持 ${values.resolution}，可选 ${model.resolutions.join(' / ')}`)
    }
  }

  /** 标题跟脚本是两件事：标题是给人看的短标签，脚本（prompt）是这段要拍什么，留空表示没有标题。 */
  function normalizeTitle(value) {
    if (value === undefined || value === null) return ''
    return String(value).replace(/\s+/gu, ' ').trim().slice(0, 60)
  }

  /** 校验并归一化一次生成请求；provider / model 也可由面板或工具显式指定。 */
  function normalizeRequest(input = {}) {
    const modelOwner = Object.entries(PROVIDERS)
      .find(([, def]) => input.model && def.models[input.model])?.[0]
    if (input.model && modelOwner === undefined) {
      throw badRequest(`不认识的模型：${input.model}；可选 ${MODEL_IDS.join(' / ')}`)
    }
    if (input.model && input.provider && modelOwner && input.provider !== modelOwner) {
      throw badRequest(`模型 ${input.model} 属于 ${PROVIDERS[modelOwner].label}，与所选服务商 ${PROVIDERS[input.provider]?.label ?? input.provider} 不匹配`)
    }
    const provider = modelOwner ?? (PROVIDERS[input.provider] ? input.provider : runtime.state.settings.provider)
    const def = PROVIDERS[provider]
    const saved = currentParams(provider)
    const modelId = input.model && def.models[input.model] ? input.model : saved.model
    const model = def.models[modelId]
    const prompt = String(input.prompt ?? '').trim()
    if (!prompt) throw new Error('脚本不能为空')
    if (Array.from(prompt).length > 2000) throw new Error('脚本最多 2000 个字符')
    const title = normalizeTitle(input.title)
    const base = modelId === saved.model ? saved : { ...model.defaults, model: modelId }
    const duration = Number.parseInt(String(input.duration ?? base.duration), 10)
    const ratio = input.ratio ?? base.ratio
    const resolution = input.resolution ?? base.resolution
    assertModelParams(provider, modelId, { duration, ratio, resolution })
    const firstFrameFrom = input.firstFrameFrom ? String(input.firstFrameFrom) : ''
    const keyframeId = input.keyframeId ? String(input.keyframeId) : ''
    const firstFramePath = input.firstFramePath ? String(input.firstFramePath) : ''
    const lastFrameId = input.lastFrameId ? String(input.lastFrameId) : ''
    const lastFramePath = input.lastFramePath ? String(input.lastFramePath) : ''
    if ([firstFrameFrom, keyframeId, firstFramePath].filter(Boolean).length > 1) {
      throw Object.assign(new Error('首帧只能指定一个来源：firstFrameFrom / keyframeId / firstFramePath'), { status: 400 })
    }
    if ([lastFrameId, lastFramePath].filter(Boolean).length > 1) {
      throw Object.assign(new Error('尾帧只能指定一个来源：lastFrameId / lastFramePath'), { status: 400 })
    }
    const hasFirstFrame = Boolean(firstFrameFrom || keyframeId || firstFramePath)
    const hasLastFrame = Boolean(lastFrameId || lastFramePath)
    const hasAnyFrame = hasFirstFrame || hasLastFrame
    const workId = input.workId ? String(input.workId) : ''
    const work = workId ? runtime.state.works?.find((item) => item.id === workId) : undefined
    const sourceClip = work !== undefined && input.clipId ? findClip(work, input.clipId) : undefined
    let wantedCharacterIds
    if (Array.isArray(input.characterIds)) wantedCharacterIds = input.characterIds.map(String)
    else if (sourceClip !== undefined) wantedCharacterIds = (sourceClip.characterIds ?? []).map(String)
    else wantedCharacterIds = []
    let characters = []
    if (wantedCharacterIds.length > 0) {
      if (work === undefined) {
        throw badRequest('找不到这些角色所在的作品；请带上 workId，或在面板里选择角色')
      }
      const missing = wantedCharacterIds.find((id) => !(work.characters ?? []).some((character) => character.id === id))
      if (missing !== undefined) throw badRequest('找不到选中的角色，可能已被删除；请重新选择')
      characters = [...new Set(wantedCharacterIds)].map((id) => work.characters.find((character) => character.id === id))
    }
    const explicitMode = input.generationMode === 'reference' || input.generationMode === 'frames'
      ? input.generationMode
      : ''
    let usedCharacters = []
    let useFrames = false
    if (explicitMode === 'reference') {
      if (characters.length === 0) throw badRequest('这个片段还没有选择出场角色，不能按角色参考生成')
      usedCharacters = characters
    } else if (explicitMode === 'frames') {
      // 用户明确选了首尾帧：保留原来的生成方式，不静默发送角色参考图。
      useFrames = hasAnyFrame
    } else if (characters.length > 0 && hasAnyFrame) {
      throw badRequest('这个片段同时有角色参考和首尾帧；请在「画面」里选择按角色参考还是按首尾帧生成')
    } else if (characters.length > 0) {
      usedCharacters = characters
    } else {
      useFrames = hasAnyFrame
    }
    if (usedCharacters.length > 0) {
      if (!model.reference) {
        throw badRequest(`当前模型 ${modelId} 不支持角色参考；请换用 MiniMax H3 系列或万相 3.0（wan3.0-video / wan3.0-video-prime）`)
      }
      const emptyRefs = usedCharacters.find((character) => (character.refs?.length ?? 0) === 0)
      if (emptyRefs !== undefined) {
        throw badRequest(`角色「${emptyRefs.name}」还没有参考图，请先到角色表补一张`)
      }
      const totalRefs = usedCharacters.reduce((sum, character) => sum + (character.refs?.length ?? 0), 0)
      const refLimit = Number(def.referenceLimit) || 9
      if (totalRefs > refLimit) {
        throw badRequest(`本段参考图共 ${totalRefs} 张，${def.label} ${modelId} 最多支持 ${refLimit} 张；请减少出场角色或参考图`)
      }
    }
    if (useFrames) {
      if (provider !== 'minimax') {
        throw Object.assign(new Error('首帧/尾帧图片驱动目前只支持 MiniMax；请把服务商切到 MiniMax，或改用角色参考'), { status: 400 })
      }
      // H3-Max 不支持只给尾帧：官方要求它和首帧成对出现。
      if (modelId === 'MiniMax-H3-Max' && hasLastFrame && !hasFirstFrame) {
        throw Object.assign(new Error('MiniMax-H3-Max 的尾帧需要和首帧一起使用'), { status: 400 })
      }
    }
    const generationMode = usedCharacters.length > 0 ? 'reference' : (useFrames ? 'frames' : '')
    return {
      provider, def, model: modelId, modelDef: model, prompt, title, duration, ratio, resolution,
      firstFrameFrom, keyframeId, firstFramePath, lastFrameId, lastFramePath,
      characters: usedCharacters,
      characterIds: usedCharacters.map((character) => character.id),
      characterNames: usedCharacters.map((character) => character.name),
      useFrames,
      generationMode,
    }
  }

  /**
   * 提交任务。面板和工具共用。
   * remember=false 时只提交、不改面板里记住的服务商与参数（「重新生成」用：
   * 它是拿历史片段的参数重拍，不该把正在创作的另一条任务设置换掉）。
   */
  async function startJob(input, signal, { remember = true } = {}) {
    await runtime.ready
    const request = normalizeRequest(input)
    const key = await resolveKey(request.def.keyRef)
    if (key === undefined) {
      throw new Error(`还没有配置 ${request.def.keyRef}：在「成片间」面板里填入 Key，或写进 ~/.dsh/.env`)
    }
    const first = request.useFrames ? await resolveFirstFrame(request, signal) : {}
    const firstFrame = first.dataUrl
    const last = request.useFrames ? await resolveLastFrame(request) : {}
    const lastFrame = last.dataUrl
    const references = request.characters.length > 0 ? await resolveCharacterReferences(request.characters) : []
    const compiledPrompt = composeCharacterPrompt(request.prompt, request.characters, request.provider)
    if (request.provider === 'minimax' && Array.from(compiledPrompt).length > 7000) {
      throw badRequest('脚本加上角色设定后超过 7000 个字符；请缩短角色设定或脚本')
    }
    const referenceChars = references.reduce((sum, ref) => sum + ref.dataUrl.length, 0)
    if (referenceChars > 40_000_000) {
      throw badRequest('角色参考图总体积过大，请减少参考图数量或换更小的图片')
    }
    if (remember) {
      runtime.state.settings = {
        ...runtime.state.settings,
        provider: request.provider,
        params: {
          ...(runtime.state.settings.params ?? {}),
          [request.provider]: {
            model: request.model,
            duration: request.duration,
            ratio: request.ratio,
            resolution: request.resolution,
          },
        },
      }
      await persist()
    }
    const estimate = estimateFor(request.provider, request.model, request.resolution, request.duration)
    const taskId = await request.def.submit({
      prompt: compiledPrompt,
      model: request.model,
      baseUrl: baseUrlOf(request.provider),
      key: key.value,
      duration: request.duration,
      ratio: request.ratio,
      resolution: request.resolution,
      firstFrame,
      lastFrame,
      references,
      signal,
    })
    return createJob({
      prompt: request.prompt,
      title: request.title,
      provider: request.provider,
      model: request.model,
      duration: request.duration,
      // 图生视频的实际比例由输入图片决定。
      ratio: firstFrame || lastFrame ? 'adaptive' : request.ratio,
      resolution: request.resolution,
      taskId,
      characterIds: request.characterIds,
      characterNames: request.characterNames,
      generationMode: request.generationMode,
      ...first.fields,
      ...last.fields,
      workId: input.workId ? String(input.workId) : '',
      clipId: input.clipId ? String(input.clipId) : '',
      estimate,
    })
  }

  /** 下载成片；失败由调用方标记任务失败。 */
  async function saveVideo(job, videoUrl) {
    await mkdir(videosDir, { recursive: true })
    const file = fileNameFor(job)
    const dest = path.join(videosDir, file)
    const tmp = `${dest}.part`
    try {
      const response = await fetch(videoUrl, { signal: AbortSignal.timeout(10 * 60_000) })
      if (!response.ok || response.body === null) throw new Error(`下载成片失败（HTTP ${response.status}）`)
      await new Promise((resolve, reject) => {
        let settled = false
        const finish = (fn, value) => {
          if (settled) return
          settled = true
          fn(value)
        }
        const out = createWriteStream(tmp)
        const body = Readable.fromWeb(response.body)
        body.on('error', (error) => {
          out.destroy()
          finish(reject, error)
        })
        out.on('error', (error) => finish(reject, error))
        out.on('finish', () => finish(resolve))
        body.pipe(out)
      })
      const info = await stat(tmp)
      await rename(tmp, dest)
      job.file = file
      job.bytes = info.size
    } catch (error) {
      await rm(tmp, { force: true }).catch(() => {})
      throw error
    }
  }

  async function addHistory(job) {
    await runtime.ready
    const entry = {
      id: job.id,
      prompt: job.prompt,
      ...job.title ? { title: job.title } : {},
      provider: job.provider,
      model: job.model,
      duration: job.duration,
      ratio: job.ratio,
      resolution: job.resolution,
      file: job.file,
      bytes: job.bytes,
      createdAt: job.createdAt,
      finishedAt: job.finishedAt ?? Date.now(),
      ...job.firstFrameFrom ? { firstFrameFrom: job.firstFrameFrom } : {},
      ...job.keyframeId ? { keyframeId: job.keyframeId } : {},
      ...job.firstFrameName ? { firstFrameName: job.firstFrameName } : {},
      ...job.lastFrameId ? { lastFrameId: job.lastFrameId } : {},
      ...job.lastFrameName ? { lastFrameName: job.lastFrameName } : {},
      ...job.characterIds?.length ? { characterIds: job.characterIds } : {},
      ...job.characterNames?.length ? { characterNames: job.characterNames } : {},
      ...job.generationMode ? { generationMode: job.generationMode } : {},
      ...job.estimate ? { estimate: job.estimate } : {},
    }
    runtime.state.history = [entry, ...runtime.state.history.filter((item) => item.id !== entry.id)]
    // 由某个片段发起的生成：成片自动成为该片段的最新版本，不需要面板再「放回」。
    attachTake(job.workId, job.clipId, entry)
    trimHistory()
    await persist()
  }

  const badRequest = (message) => Object.assign(new Error(message), { status: 400 })

  /** 拼接后的文件名：时间戳-拼接-名称-id.mp4 */
  function mergeFileName(label, id, startedAt) {
    const date = new Date(startedAt)
    const pad = (value) => String(value).padStart(2, '0')
    const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
      + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
    return `${stamp}-${slugOf(label, 'merge')}-${id}.mp4`
  }

  /**
   * 把历史里的多段成片按给定顺序拼成一段。面板和工具共用。
   * 只做本地 ffmpeg 转码/拼接，不调用视频模型。
   */
  async function mergeClips(videoIds, { name, signal, workId } = {}) {
    await runtime.ready
    const ids = Array.isArray(videoIds) ? videoIds.map((id) => String(id)) : []
    if (ids.length < 2) throw badRequest('至少选择 2 段视频')
    if (ids.length > 12) throw badRequest('一次最多拼接 12 段')
    const entries = ids.map((id) => runtime.state.history.find((item) => item.id === id))
    const missing = ids.filter((id, index) => entries[index] === undefined)
    if (missing.length > 0) throw badRequest(`找不到这些片段：${missing.join(', ')}`)
    const files = entries.map((entry) => path.join(videosDir, entry.file))
    for (const file of files) {
      if (!existsSync(file)) throw badRequest(`成片文件不存在：${path.basename(file)}`)
    }

    const id = randomUUID().slice(0, 8)
    const startedAt = Date.now()
    const title = normalizeTitle(name)
    const file = mergeFileName(title || `拼接-${entries.length}段`, id, startedAt)
    const workDir = path.join(dataDir, 'tmp', id)
    const tempOutput = path.join(workDir, 'merged.mp4')
    try {
      const result = await concatClips({
        inputs: files, output: tempOutput, workDir, ffmpeg: ffmpegBin, ffprobe: ffprobeBin, signal,
      })
      await mkdir(videosDir, { recursive: true })
      const dest = path.join(videosDir, file)
      await rename(tempOutput, dest)
      const info = await stat(dest)
      const entry = {
        id,
        kind: 'merge',
        prompt: `拼接 ${entries.length} 段`,
        ...title ? { title } : {},
        provider: 'local',
        model: 'ffmpeg',
        duration: Number(result.duration.toFixed(2)),
        ratio: '',
        resolution: `${result.width}×${result.height}`,
        file,
        bytes: info.size,
        createdAt: startedAt,
        finishedAt: Date.now(),
        inputs: ids,
      }
      runtime.state.history = [entry, ...runtime.state.history.filter((item) => item.id !== entry.id)]
      // 作品导出：记住这条成片是哪个作品的成品，列表里能认出来，重建历史时也不会被轮转掉。
      if (workId) {
        const work = runtime.state.works?.find((item) => item.id === String(workId))
        if (work !== undefined) {
          work.exportId = entry.id
          // 导出时刻对齐成片创建时间：之后再有改动才算「导出后更新」。
          work.updatedAt = entry.createdAt
        }
      }
      trimHistory()
      await persist()
      return entry
    } finally {
      await rm(workDir, { recursive: true, force: true }).catch(() => {})
    }
  }

  /** 给一条已有成片起/改标题；传空串等于取消标题。面板和工具之后要用的唯一入口。 */
  async function renameClip(id, value) {
    await runtime.ready
    const entry = runtime.state.history.find((item) => item.id === String(id ?? ''))
    if (entry === undefined) throw Object.assign(new Error('没有这条成片'), { status: 404 })
    const title = normalizeTitle(value)
    if (title) entry.title = title
    else delete entry.title
    // 本进程里还活着的任务视图也同步，否则刚生成的片子在舞台上会显示旧标题。
    const job = runtime.jobs.get(entry.id)
    if (job !== undefined) job.title = entry.title ?? ''
    await persist()
    return entry
  }

  // ---------------------------------------------------------------- 作品 / 片段
  // 作品是交付单位：一条有序的片段列表，导出时用本地 ffmpeg 拼成一条成片。
  // 片段是创作单位：标题、脚本、首帧、一组参数，以及它的若干「版本」——历史里的成片。
  // 生成由片段发起，成片落进历史时自动挂回片段，面板不再靠「放回」建立归属。
  const WORK_LIMIT = 12
  const WORK_CLIP_LIMIT = 30
  const CLIP_SCRIPT_LIMIT = 2000
  const CLIP_PATCH_FIELDS = new Set([
    'title', 'script', 'keyframeId', 'firstFrameName', 'firstFrameFrom', 'lastFrameId', 'lastFrameName',
    'provider', 'model', 'duration', 'ratio', 'resolution', 'characterIds', 'generationMode',
  ])

  function newWork(title = '') {
    const now = Date.now()
    return {
      id: randomUUID().slice(0, 8),
      title: normalizeTitle(title),
      createdAt: now,
      updatedAt: now,
      characters: [],
      clips: [],
    }
  }

  /** 面板永远至少有一个作品：第一次打开也能直接写片段，不用先「新建」。 */
  function ensureWork() {
    if (!Array.isArray(runtime.state.works)) runtime.state.works = []
    if (runtime.state.works.length === 0) runtime.state.works.push(newWork())
    return runtime.state.works[0]
  }

  function findWork(id) {
    if (!id) return ensureWork()
    return runtime.state.works?.find((item) => item.id === String(id))
  }

  const findClip = (work, id) => (work?.clips ?? []).find((item) => item.id === String(id ?? ''))

  /** 片段里只存成片 id；播放地址与标题在这里现取，记录被清理时返回 null。 */
  function takeView(id) {
    const entry = runtime.state.history.find((item) => item.id === String(id ?? ''))
    if (entry === undefined) return null
    return {
      id: entry.id,
      title: entry.title ?? '',
      provider: entry.provider ?? '',
      model: entry.model ?? '',
      duration: Number(entry.duration) || 0,
      ratio: entry.ratio ?? '',
      resolution: entry.resolution ?? '',
      bytes: Number(entry.bytes) || 0,
      kind: entry.kind ?? 'generate',
      prompt: entry.kind === 'merge' ? '' : String(entry.prompt ?? ''),
      ...entry.characterIds?.length ? { characterIds: entry.characterIds } : {},
      ...entry.characterNames?.length ? { characterNames: entry.characterNames } : {},
      ...entry.estimate ? { estimate: entry.estimate } : {},
      createdAt: entry.createdAt,
      media: `${MEDIA_BASE}/${encodeURIComponent(entry.file)}`,
      path: path.join(videosDir, entry.file),
    }
  }

  function clipView(clip) {
    const takes = (clip.takes ?? []).map(takeView).filter(Boolean)
    const keyframe = clip.keyframeId
      ? runtime.state.keyframes.find((item) => item.id === clip.keyframeId)
      : undefined
    const lastFrame = clip.lastFrameId
      ? runtime.state.keyframes.find((item) => item.id === clip.lastFrameId)
      : undefined
    return {
      ...clip,
      characterIds: Array.isArray(clip.characterIds) ? clip.characterIds : [],
      generationMode: clip.generationMode === 'reference' || clip.generationMode === 'frames' ? clip.generationMode : '',
      takes,
      take: takeView(clip.takeId) ?? takes[0] ?? null,
      keyframe: keyframe === undefined ? null : keyframeView(keyframe),
      lastFrame: lastFrame === undefined ? null : keyframeView(lastFrame),
    }
  }

  function workView(work) {
    return {
      ...work,
      characters: (work.characters ?? []).map(characterView),
      clips: (work.clips ?? []).map(clipView),
    }
  }

  function newClip(providerId) {
    const provider = PROVIDERS[providerId] ? providerId : runtime.state.settings.provider
    const params = currentParams(provider)
    const now = Date.now()
    return {
      id: randomUUID().slice(0, 8),
      title: '',
      script: '',
      keyframeId: '',
      firstFrameName: '',
      firstFrameFrom: '',
      lastFrameId: '',
      lastFrameName: '',
      characterIds: [],
      generationMode: '',
      provider,
      model: params.model,
      duration: params.duration,
      ratio: params.ratio,
      resolution: params.resolution,
      takeId: '',
      takes: [],
      origin: { kind: 'blank' },
      createdAt: now,
      updatedAt: now,
    }
  }

  /** 参考视频某一段 → 片段：关键帧收进首帧库，标题/脚本跟着过来。 */
  async function clipFromShot(input) {
    const entry = runtime.state.breakdowns.find((item) => item.id === String(input.breakdownId ?? ''))
    if (entry === undefined) throw badRequest('没有这条拆解记录')
    const index = Number(input.shotIndex)
    const shot = entry.shots?.[Number(index)]
    if (shot === undefined) throw badRequest('没有这一段')
    const used = await useBreakdownShot(entry.id, index)
    // 这一段一定带关键帧，而首帧生成目前只有 MiniMax 支持：片段直接落在 MiniMax 上。
    const clip = newClip('minimax')
    clip.title = normalizeTitle(used.title || `镜头 ${index + 1}`)
    clip.script = String(used.script ?? '').slice(0, CLIP_SCRIPT_LIMIT)
    clip.keyframeId = used.keyframe.id
    clip.firstFrameName = used.keyframe.name
    clip.origin = { kind: 'shot', breakdownId: entry.id, shotIndex: index }
    return clip
  }

  /** 历史成片 → 片段：把它的标题、脚本、首帧和参数原样带过来，并把这一版挂上。 */
  function clipFromTake(takeId) {
    const entry = runtime.state.history.find((item) => item.id === String(takeId ?? ''))
    if (entry === undefined) throw badRequest('没有这条成片')
    const provider = PROVIDERS[entry.provider] ? entry.provider : runtime.state.settings.provider
    const clip = newClip(provider)
    clip.title = normalizeTitle(entry.title ?? '')
    clip.script = entry.kind === 'merge' ? '' : String(entry.prompt ?? '').slice(0, CLIP_SCRIPT_LIMIT)
    clip.keyframeId = entry.keyframeId ?? ''
    clip.firstFrameName = entry.firstFrameName ?? ''
    clip.firstFrameFrom = entry.firstFrameFrom ?? ''
    clip.lastFrameId = entry.lastFrameId ?? ''
    clip.lastFrameName = entry.lastFrameName ?? ''
    // 聚合记录（拼接片）的 model / resolution 是技术字段，不能直接当下一版生成参数。
    const models = PROVIDERS[provider].models
    const modelId = models[entry.model] ? entry.model : PROVIDERS[provider].defaultModel
    const model = models[modelId]
    clip.model = modelId
    clip.duration = model.durations.includes(Number(entry.duration)) ? Number(entry.duration) : model.defaults.duration
    clip.ratio = model.ratios.includes(entry.ratio) ? entry.ratio : model.defaults.ratio
    clip.resolution = model.resolutions.includes(entry.resolution) ? entry.resolution : model.defaults.resolution
    clip.takeId = entry.id
    clip.takes = [entry.id]
    clip.characterIds = Array.isArray(entry.characterIds) ? entry.characterIds.map(String) : []
    clip.generationMode = entry.generationMode === 'reference' || entry.generationMode === 'frames' ? entry.generationMode : ''
    clip.origin = { kind: 'take', takeId: entry.id }
    return clip
  }

  async function addClip(work, input) {
    if ((work.clips ?? []).length >= WORK_CLIP_LIMIT) {
      throw badRequest(`一个作品最多 ${WORK_CLIP_LIMIT} 个片段`)
    }
    let clip
    if (input.from === 'shot') clip = await clipFromShot(input)
    else if (input.from === 'take') clip = clipFromTake(input.takeId)
    else clip = newClip(input.provider)
    // 新片段默认继承作品里的「全片出场」角色；从参考视频拆出的镜头自带首帧，
    // 保留它原来的首尾帧用法，免得把参考片的构图悄悄换掉。
    const knownCharacters = new Set((work.characters ?? []).map((character) => character.id))
    const seriesIds = (work.characters ?? []).filter((character) => character.series !== false).map((character) => character.id)
    clip.characterIds = [...new Set([...(clip.characterIds ?? []).filter((id) => knownCharacters.has(id)), ...seriesIds])]
    if (clip.characterIds.length > 0) {
      if (input.from === 'shot') clip.generationMode = 'frames'
      else if (clip.generationMode === '' && Boolean(clip.keyframeId || clip.firstFrameFrom || clip.lastFrameId)) {
        clip.generationMode = 'frames'
      }
      reconcileClipMode(clip)
    }
    const raw = Number(input.index)
    const index = Number.isInteger(raw) ? Math.max(0, Math.min(work.clips.length, raw)) : work.clips.length
    work.clips.splice(index, 0, clip)
    return clip
  }

  /** 只接受白名单字段：片段的 id / 版本列表 / 来源由 Host 自己维护。 */
  function patchClip(clip, patch = {}, work = undefined) {
    for (const [key, raw] of Object.entries(patch)) {
      if (!CLIP_PATCH_FIELDS.has(key)) continue
      if (key === 'title') clip.title = normalizeTitle(raw)
      else if (key === 'script') clip.script = String(raw ?? '').slice(0, CLIP_SCRIPT_LIMIT)
      else if (key === 'duration') clip.duration = Math.max(1, Math.round(Number(raw) || Number(clip.duration) || 1))
      else if (key === 'provider') {
        if (PROVIDERS[String(raw)] !== undefined) clip.provider = String(raw)
      } else if (key === 'characterIds') {
        const allowed = new Set((work?.characters ?? []).map((character) => character.id))
        clip.characterIds = Array.isArray(raw)
          ? [...new Set(raw.map(String).filter((id) => allowed.has(id)))]
          : []
      } else if (key === 'generationMode') {
        clip.generationMode = raw === 'reference' || raw === 'frames' ? raw : ''
      } else clip[key] = String(raw ?? '')
    }
    clip.updatedAt = Date.now()
  }

  function setClipTake(clip, takeId) {
    const entry = runtime.state.history.find((item) => item.id === String(takeId ?? ''))
    if (entry === undefined) throw badRequest('没有这条成片')
    clip.takes = [entry.id, ...(clip.takes ?? []).filter((id) => id !== entry.id)]
    clip.takeId = entry.id
    clip.updatedAt = Date.now()
  }

  /** 成片落历史时挂回发起它的片段；异步轮询里调用，失败不该拖垮任务。 */
  function attachTake(workId, clipId, entry) {
    if (!workId || !clipId) return
    const work = runtime.state.works?.find((item) => item.id === String(workId))
    const clip = findClip(work, clipId)
    if (work === undefined || clip === undefined) return
    clip.takes = [entry.id, ...(clip.takes ?? []).filter((id) => id !== entry.id)]
    clip.takeId = entry.id
    if (!clip.title && entry.title) clip.title = entry.title
    clip.updatedAt = Date.now()
    work.updatedAt = Date.now()
  }

  /** 被片段或作品引用的成片不参与轮转，否则作品里的某一版会突然只剩空壳。 */
  function referencedTakes() {
    const ids = new Set()
    for (const work of runtime.state.works ?? []) {
      for (const clip of work.clips ?? []) {
        if (clip.takeId) ids.add(clip.takeId)
        for (const id of clip.takes ?? []) ids.add(id)
      }
      if (work.exportId) ids.add(work.exportId)
    }
    return ids
  }

  function trimHistory(limit = 40) {
    const pinned = referencedTakes()
    const kept = runtime.state.history.filter((entry) => pinned.has(entry.id))
    const room = Math.max(4, Number(limit) - kept.length)
    const extra = new Set(
      runtime.state.history.filter((entry) => !pinned.has(entry.id)).slice(0, room).map((entry) => entry.id),
    )
    runtime.state.history = runtime.state.history.filter((entry) => pinned.has(entry.id) || extra.has(entry.id))
  }

  /**
   * 删掉一版成片：mp4、末帧缓存、历史记录，以及所有作品里的引用一起清掉。
   * 删的正好是片段正在用的版本时，退回剩下最新的一版；一版不剩就回到草稿。
   * 拼接成片是独立的一版：删掉它的来源不会连带删掉它，反过来也一样。
   */
  async function dropTake(rawId) {
    await runtime.ready
    const id = String(rawId ?? '')
    const index = runtime.state.history.findIndex((entry) => entry.id === id)
    if (index < 0) throw Object.assign(new Error('没有这版成片'), { status: 404 })
    const [entry] = runtime.state.history.splice(index, 1)
    const alive = new Set(runtime.state.history.map((item) => item.id))
    const now = Date.now()
    // 别的记录用同一版末帧续拍过：源没了就把这条指针也清掉，别留一条点开才 404 的链。
    for (const item of runtime.state.history) {
      if (item.firstFrameFrom !== id) continue
      item.firstFrameFrom = ''
      item.firstFrameName = ''
    }
    for (const work of runtime.state.works ?? []) {
      let touched = false
      for (const clip of work.clips ?? []) {
        const usesTake = (clip.takes ?? []).includes(id) || clip.takeId === id
        const usesFrame = clip.firstFrameFrom === id
        if (!usesTake && !usesFrame) continue
        const remaining = (clip.takes ?? []).filter((takeId) => takeId !== id && alive.has(takeId))
        clip.takes = remaining
        if (clip.takeId === id) {
          // 退回剩下最新的一版：版本号本来就是按出片时间排的，别让界面停在一个空壳上。
          let next = ''
          let nextAt = -Infinity
          for (const takeId of remaining) {
            const item = runtime.state.history.find((take) => take.id === takeId)
            const at = Number(item?.createdAt) || 0
            if (at > nextAt) {
              next = takeId
              nextAt = at
            }
          }
          clip.takeId = next
        }
        // 续拍片段的首帧可能就是从这一版取的末帧：源没了就一起清掉，别留一个 404 的缩略图。
        if (usesFrame) {
          clip.firstFrameFrom = ''
          clip.firstFrameName = ''
        }
        clip.updatedAt = now
        touched = true
      }
      if (work.exportId === id) {
        work.exportId = ''
        touched = true
      }
      if (touched) work.updatedAt = now
    }
    // 文件按版本独占命名；万一有记录共用同一个文件，别把还在用的那个删了。
    const shared = runtime.state.history.some((item) => item.file === entry.file)
    if (entry.file && !shared) await rm(path.join(videosDir, entry.file), { force: true }).catch(() => {})
    await rm(path.join(framesDir, `${entry.id}.jpg`), { force: true }).catch(() => {})
    await persist()
    return entry
  }

  /**
   * 以一条历史成片为底稿再出一条：脚本和标题可以改，模型/参数/首帧来源沿用原片，
   * 旧片及其记录都不动。拼接成片没有脚本，改的是片段顺序（inputs），重新跑一遍 ffmpeg。
   * 面板的「重新生成 / 重新拼接」走这里；不会改面板里正在创作的那组设置。
   */
  async function regenerateClip(input = {}, signal) {
    await runtime.ready
    const entry = runtime.state.history.find((item) => item.id === String(input.id ?? ''))
    if (entry === undefined) throw Object.assign(new Error('没有这条成片'), { status: 404 })

    if (entry.kind === 'merge' || entry.provider === 'local') {
      const source = Array.isArray(input.inputs) && input.inputs.length > 0
        ? input.inputs.map((id) => String(id))
        : (Array.isArray(entry.inputs) ? entry.inputs.map((id) => String(id)) : [])
      if (source.length < 2) {
        throw badRequest('这条拼接记录没有可用的来源，请手动选择至少 2 段再拼接')
      }
      return {
        kind: 'merge',
        value: await mergeClips(source, {
          name: input.title === undefined ? entry.title : input.title,
          signal,
          workId: input.workId,
        }),
      }
    }

    // 比例在首帧任务里会被服务商/首帧覆盖，回填 'adaptive' 不是合法档位，交给首帧逻辑决定。
    const modelDef = PROVIDERS[entry.provider]?.models?.[entry.model]
    const ratio = entry.ratio && entry.ratio !== 'adaptive' && modelDef?.ratios.includes(entry.ratio)
      ? entry.ratio : undefined
    // 重新生成时沿用这条成片当时用过的角色；角色被删了就退回剩余角色/纯脚本，不让旧成片变得不能重拍。
    const workForTake = input.workId
      ? runtime.state.works?.find((item) => item.id === String(input.workId))
      : runtime.state.works?.find((item) => (item.clips ?? []).some((clip) => clip.takeId === entry.id || (clip.takes ?? []).includes(entry.id)))
    const characterIds = (entry.characterIds ?? []).filter((id) => (workForTake?.characters ?? []).some((character) => character.id === id))
    const generationMode = characterIds.length > 0
      ? 'reference'
      : (entry.generationMode === 'frames' ? 'frames' : undefined)
    const targetWorkId = workForTake?.id ?? (input.workId ? String(input.workId) : '')
    return {
      kind: 'generate',
      value: await startJob({
        prompt: input.prompt === undefined ? entry.prompt : String(input.prompt),
        title: input.title === undefined ? entry.title ?? '' : input.title,
        provider: entry.provider,
        model: entry.model,
        duration: entry.duration,
        ...ratio ? { ratio } : {},
        resolution: entry.resolution,
        ...entry.firstFrameFrom ? { firstFrameFrom: entry.firstFrameFrom } : {},
        ...entry.keyframeId ? { keyframeId: entry.keyframeId } : {},
        ...entry.lastFrameId ? { lastFrameId: entry.lastFrameId } : {},
        ...characterIds.length > 0 ? { characterIds } : {},
        ...generationMode ? { generationMode } : {},
        ...targetWorkId ? { workId: targetWorkId } : {},
        ...input.clipId ? { clipId: input.clipId } : {},
      }, signal, { remember: false }),
    }
  }

  async function pollJob(job, { force = false } = {}) {
    if (job.status !== 'running' || job.polling) return
    const now = Date.now()
    if (!force && now - job.lastPollAt < Number(settings.pollIntervalMs)) return
    job.lastPollAt = now
    job.polling = true
    const def = PROVIDERS[job.provider]
    try {
      const key = await resolveKey(def.keyRef)
      if (key === undefined) throw new Error(`没有配置 ${def.keyRef}`)
      const result = await def.poll({
        taskId: job.taskId,
        baseUrl: baseUrlOf(job.provider),
        key: key.value,
        signal: AbortSignal.timeout(60_000),
      })
      job.failures = 0
      if (result.state === 'succeeded' && result.videoUrl) {
        try {
          job.status = 'downloading'
          job.updatedAt = Date.now()
          await saveVideo(job, result.videoUrl)
          job.status = 'succeeded'
          job.finishedAt = Date.now()
          job.updatedAt = job.finishedAt
          await addHistory(job)
        } catch (error) {
          job.status = 'failed'
          job.error = `下载成片失败：${String(error?.message ?? error)}`
          job.finishedAt = Date.now()
          job.updatedAt = job.finishedAt
        }
        return
      }
      if (result.state === 'failed') {
        job.status = 'failed'
        job.error = String(result.error ?? '生成失败')
        job.hint = String(result.hint ?? '')
        job.finishedAt = Date.now()
        job.updatedAt = job.finishedAt
        return
      }
      job.updatedAt = Date.now()
    } catch (error) {
      job.failures += 1
      if (job.failures >= 5) {
        job.status = 'failed'
        job.error = String(error?.message ?? error)
        job.hint = String(error?.hint ?? '')
        job.finishedAt = Date.now()
        job.updatedAt = job.finishedAt
      }
    } finally {
      job.polling = false
    }
  }

  async function pollJobs() {
    if (runtime.ticking) return
    runtime.ticking = true
    try {
      const active = [...runtime.jobs.values()].filter((job) => job.status === 'running')
      await Promise.allSettled(active.map((job) => pollJob(job)))
    } finally {
      runtime.ticking = false
    }
  }

  /** 等到任务结束或超时；超时返回当前状态（任务仍在后台继续）。 */
  async function awaitJob(job, { timeoutMs = Number(settings.maxWaitMs), signal } = {}) {
    const deadline = Date.now() + Math.max(1_000, timeoutMs)
    while (job.status === 'running' || job.status === 'downloading') {
      if (signal?.aborted) return job
      if (Date.now() >= deadline) return job
      await sleep(800, signal)
    }
    return job
  }

  const activeJobOf = (id) => (id ? runtime.jobs.get(id) : undefined)

  // ---------------------------------------------------------------- HTTP
  const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

  const guard = (fn) => async (request) => {
    try {
      return jsonResponse(await fn(request))
    } catch (error) {
      const status = Number(error?.status) || 500
      return jsonResponse({ ok: false, error: String(error?.message ?? error) }, status)
    }
  }

  function sendJson(res, body, status = 200) {
    res.statusCode = status
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.end(JSON.stringify(body))
  }

  /** 统一的失败回包：消息 + 可选 hint，状态码取 error.status，缺省用路由约定的兜底值。 */
  function sendError(res, error, fallbackStatus = 500) {
    const payload = { ok: false, error: String(error?.message ?? error) }
    const hint = String(error?.hint ?? '')
    if (hint) payload.hint = hint
    sendJson(res, payload, Number(error?.status) || fallbackStatus)
  }

  /** 方法不匹配时的统一回包：allow 头 + 405。 */
  function methodNotAllowed(res, methods) {
    res.setHeader('allow', methods.join(', '))
    sendJson(res, { ok: false, error: `仅支持 ${methods.join(' / ')}` }, 405)
  }

  /**
   * 注册一条 /cutroom/* web 路由，并显式声明 DSH WebServer 的 required 准入。
   *
   * DSH 0.3 起，具名路由默认按 `auth: 'required'` 走 Host/Origin 栅栏与 DSH 登录凭据校验，
   * 未通过的请求到不了 handler / resource。旧版 connection.requestRejection 已从 DSH 移除，
   * 在路由里再调它会抛错，被 WebServer 统一回成 400（面板读状态就会“加载失败”）。
   * 这里显式保留 required，别让默认值变动把路由放成匿名。
   */
  const webServer = {
    register(spec) {
      return ctx.webServer.register({ ...spec, auth: 'required' })
    },
  }

  /** 注册一个 JSON 接口：方法白名单与错误序列化在这里，handler 只写业务和成功回包。 */
  function jsonRoute(path, methods, handler, { defaultStatus = 500 } = {}) {
    return ctx.effect(() => webServer.register({
      kind: 'exact',
      path,
      handler: async (req, res) => {
        if (!methods.includes(req.method)) return methodNotAllowed(res, methods)
        try {
          await handler(req, res)
        } catch (error) {
          sendError(res, error, defaultStatus)
        }
      },
    }))
  }

  async function readJson(req) {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const text = Buffer.concat(chunks).toString('utf8')
    return text ? JSON.parse(text) : {}
  }

  /** 只允许 videosDir 里的普通文件；请求里只带文件名。 */
  /** 流式返回一个本地文件（支持 Range / HEAD）；成片与拆解关键帧共用。 */
  async function streamFileResponse(req, res, target, contentType) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('allow', 'GET, HEAD')
      res.statusCode = 405
      return res.end('仅支持 GET / HEAD')
    }
    let info
    try {
      info = await stat(target)
    } catch {
      res.statusCode = 404
      return res.end('没有这个文件')
    }
    if (!info.isFile()) {
      res.statusCode = 404
      return res.end('不是普通文件')
    }
    const size = info.size
    res.setHeader('content-type', contentType)
    res.setHeader('accept-ranges', 'bytes')
    res.setHeader('cache-control', 'private, no-cache')
    res.setHeader('x-content-type-options', 'nosniff')
    if (req.method === 'HEAD') {
      res.setHeader('content-length', String(size))
      res.statusCode = 200
      return res.end()
    }
    const range = parseRange(req.headers.range, size)
    if (range && range.unsatisfiable) {
      res.setHeader('content-range', `bytes */${size}`)
      res.statusCode = 416
      return res.end()
    }
    const start = range ? range.start : 0
    const end = range ? range.end : size - 1
    res.statusCode = range ? 206 : 200
    if (range) res.setHeader('content-range', `bytes ${start}-${end}/${size}`)
    res.setHeader('content-length', String(end - start + 1))
    const stream = createReadStream(target, { start, end })
    stream.on('error', () => res.destroy())
    res.on('close', () => stream.destroy())
    stream.pipe(res)
  }

  async function streamVideo(req, res) {
    let name = ''
    try {
      const pathname = new URL(req.url, 'http://localhost').pathname
      name = decodeURIComponent(pathname.slice(MEDIA_BASE.length)).replace(/^\/+/, '')
    } catch {
      res.statusCode = 400
      return res.end('路径不合法')
    }
    if (!name) {
      res.statusCode = 400
      return res.end('缺少文件名')
    }
    if (name === '.' || name === '..' || name.includes('\\') || path.basename(name) !== name) {
      res.statusCode = 403
      return res.end('越界访问被拒绝')
    }
    return streamFileResponse(req, res, path.join(videosDir, name), 'video/mp4')
  }

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${API_BASE}/state`,
    resource: guard(() => snapshot()),
  }))

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${API_BASE}/job`,
    resource: guard(async (request) => {
      const id = new URL(request.url).searchParams.get('id') ?? ''
      const job = activeJobOf(id)
      if (job !== undefined) return { ok: true, job: viewOf(job) }
      const entry = runtime.state.history.find((item) => item.id === id)
      if (entry === undefined) throw Object.assign(new Error('没有这个任务'), { status: 404 })
      return { ok: true, job: historyView(entry) }
    }),
  }))

  jsonRoute(`${API_BASE}/generate`, ['POST'], async (req, res) => {
    const body = await readJson(req)
    const job = await startJob(body)
    sendJson(res, { ok: true, job: viewOf(job) })
  }, { defaultStatus: 400 })

  jsonRoute(`${API_BASE}/title`, ['POST'], async (req, res) => {
    const body = await readJson(req)
    const entry = await renameClip(body.id, body.title)
    sendJson(res, { ok: true, entry: historyView(entry) })
  })

  jsonRoute(`${API_BASE}/take`, ['DELETE'], async (req, res) => {
    const id = new URL(req.url, 'http://localhost').searchParams.get('id') ?? ''
    const removed = await dropTake(id)
    sendJson(res, {
      ok: true,
      removed: removed.id,
      works: runtime.state.works.map(workView),
      history: runtime.state.history.map(historyView),
    })
  })

  jsonRoute(`${API_BASE}/merge`, ['POST'], async (req, res) => {
    const body = await readJson(req)
    const entry = await mergeClips(body.ids, { name: body.name, workId: body.workId })
    sendJson(res, { ok: true, merged: historyView(entry) })
  })

  jsonRoute(`${API_BASE}/work`, ['POST', 'DELETE'], async (req, res) => {
    await runtime.ready
    ensureWork()
    if (req.method === 'DELETE') {
      const id = new URL(req.url, 'http://localhost').searchParams.get('id') ?? ''
      const removing = runtime.state.works.find((item) => item.id === String(id))
      for (const character of removing?.characters ?? []) await removeCharacterFiles(character)
      runtime.state.works = runtime.state.works.filter((item) => item.id !== String(id))
      // 面板永远至少有一个作品；删掉最后一个等于重置成空作品。
      if (runtime.state.works.length === 0) runtime.state.works.push(newWork())
      await persist()
      return sendJson(res, { ok: true, works: runtime.state.works.map(workView) })
    }
    const body = await readJson(req)
    if (body.id) {
      const work = runtime.state.works.find((item) => item.id === String(body.id))
      if (work === undefined) return sendJson(res, { ok: false, error: '没有这个作品' }, 404)
      if (body.title !== undefined) work.title = normalizeTitle(body.title)
      work.updatedAt = Date.now()
      await persist()
      return sendJson(res, { ok: true, work: workView(work), works: runtime.state.works.map(workView) })
    }
    if (runtime.state.works.length >= WORK_LIMIT) {
      return sendJson(res, { ok: false, error: `最多 ${WORK_LIMIT} 个作品` }, 400)
    }
    const work = newWork(body.title)
    runtime.state.works.unshift(work)
    await persist()
    return sendJson(res, { ok: true, work: workView(work), works: runtime.state.works.map(workView) })
  })

  jsonRoute(`${API_BASE}/work/clip`, ['POST'], async (req, res) => {
    await runtime.ready
    const body = await readJson(req)
    const work = findWork(body.workId)
    if (work === undefined) return sendJson(res, { ok: false, error: '没有这个作品' }, 404)
    const op = String(body.op ?? 'add')
    let clip = null
    if (op === 'add') {
      clip = await addClip(work, body)
    } else if (op === 'update') {
      clip = findClip(work, body.clipId)
      if (clip === undefined) return sendJson(res, { ok: false, error: '没有这个片段' }, 404)
      patchClip(clip, body.patch ?? body.fields ?? {}, work)
      reconcileClipMode(clip)
    } else if (op === 'remove') {
      const before = work.clips.length
      work.clips = work.clips.filter((item) => item.id !== String(body.clipId ?? ''))
      if (work.clips.length === before) return sendJson(res, { ok: false, error: '没有这个片段' }, 404)
    } else if (op === 'move') {
      clip = findClip(work, body.clipId)
      if (clip === undefined) return sendJson(res, { ok: false, error: '没有这个片段' }, 404)
      const from = work.clips.indexOf(clip)
      if (body.index !== undefined && body.index !== null) {
        const to = Number(body.index)
        // 拖到第几格就落到第几格：越界直接拒掉，不能退化成「往后挪一位」把片段放错位置。
        if (!Number.isInteger(to) || to < 0 || to >= work.clips.length) {
          return sendJson(res, { ok: false, error: '落点超出片段范围' }, 400)
        }
        if (to !== from) {
          work.clips.splice(from, 1)
          work.clips.splice(to, 0, clip)
        }
      } else {
        // 旧调用只给 step（±1）：保留给还没换新面板的客户端。
        const step = Number(body.step) === -1 ? -1 : 1
        const target = from + step
        if (target >= 0 && target < work.clips.length) {
          work.clips.splice(from, 1)
          work.clips.splice(target, 0, clip)
        }
      }
    } else if (op === 'take') {
      clip = findClip(work, body.clipId)
      if (clip === undefined) return sendJson(res, { ok: false, error: '没有这个片段' }, 404)
      setClipTake(clip, body.takeId)
    } else {
      return sendJson(res, { ok: false, error: `不认识的片段操作：${op}` }, 400)
    }
    work.updatedAt = Date.now()
    // 片段可能刚刚挂上一版成片：轮转时别把它清掉。
    trimHistory()
    await persist()
    return sendJson(res, {
      ok: true,
      work: workView(work),
      clip: clip === null ? null : clipView(clip),
      works: runtime.state.works.map(workView),
    })
  })

  jsonRoute(`${API_BASE}/work/character`, ['POST'], async (req, res) => {
    await runtime.ready
    const body = await readJson(req)
    const work = runtime.state.works?.find((item) => item.id === String(body.workId ?? ''))
    if (work === undefined) return sendJson(res, { ok: false, error: '没有这个作品' }, 404)
    if (!Array.isArray(work.characters)) work.characters = []
    const op = String(body.op ?? '')
    let clipsChanged
    if (op === 'create') {
      await createCharacter(work, body)
    } else if (op === 'update') {
      await updateCharacter(work, body)
    } else if (op === 'delete') {
      await deleteCharacter(work, body.id)
    } else if (op === 'apply') {
      clipsChanged = applySeriesCharacters(work)
    } else {
      return sendJson(res, { ok: false, error: `不认识的角色操作：${op}` }, 400)
    }
    await persist()
    return sendJson(res, {
      ok: true,
      ...clipsChanged === undefined ? {} : { clipsChanged },
      work: workView(work),
      works: runtime.state.works.map(workView),
    })
  }, { defaultStatus: 400 })

  jsonRoute(`${API_BASE}/regenerate`, ['POST'], async (req, res) => {
    const body = await readJson(req)
    const result = await regenerateClip(body)
    if (result.kind === 'merge') {
      sendJson(res, { ok: true, kind: 'merge', id: result.value.id, merged: historyView(result.value) })
    } else {
      sendJson(res, { ok: true, kind: 'generate', id: result.value.id, job: viewOf(result.value) })
    }
  })

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${API_BASE}/key`,
    handler: async (req, res) => {
      try {
        if (req.method === 'POST' || req.method === 'PUT') {
          const body = await readJson(req)
          const id = String(body.provider ?? '')
          const def = PROVIDERS[id]
          if (def === undefined) return sendJson(res, { ok: false, error: '不认识这个服务商' }, 400)
          const value = String(body.value ?? '').trim()
          if (!value) return sendJson(res, { ok: false, error: 'Key 不能为空' }, 400)
          const store = credentials()
          if (store === undefined) {
            return sendJson(res, { ok: false, error: '当前 profile 没有 credentials 服务；请把 Key 写进 ~/.dsh/.env' }, 503)
          }
          await store.set(def.keyRef, value)
          return sendJson(res, { ok: true, key: await keyStatus(def.keyRef) })
        }
        if (req.method === 'DELETE') {
          const id = new URL(req.url, 'http://localhost').searchParams.get('provider') ?? ''
          const def = PROVIDERS[id]
          if (def === undefined) return sendJson(res, { ok: false, error: '不认识这个服务商' }, 400)
          const store = credentials()
          if (store === undefined) return sendJson(res, { ok: false, error: '当前 profile 没有 credentials 服务' }, 503)
          await store.unset(def.keyRef)
          return sendJson(res, { ok: true, key: await keyStatus(def.keyRef) })
        }
        return sendJson(res, { ok: false, error: '仅支持 POST / DELETE' }, 405)
      } catch (error) {
        sendError(res, error, 500)
      }
    },
  }))

  jsonRoute(`${API_BASE}/settings`, ['POST'], async (req, res) => {
    await runtime.ready
    const body = await readJson(req)
    const next = { ...runtime.state.settings, params: { ...(runtime.state.settings.params ?? {}) } }
    if (PROVIDERS[body.provider]) next.provider = body.provider
    // PROVIDERS 的键就是服务商 id；条目里没有 id 字段，别用 target.id。
    const provider = next.provider
    const before = currentParams(provider)
    const modelId = body.model !== undefined && PROVIDERS[provider].models[body.model] ? body.model : before.model
    const model = PROVIDERS[provider].models[modelId]
    const base = modelId === before.model ? before : { ...model.defaults, model: modelId }
    const saved = { model: modelId, duration: base.duration, ratio: base.ratio, resolution: base.resolution }
    for (const key of ['duration', 'ratio', 'resolution']) {
      if (body[key] !== undefined) saved[key] = body[key]
    }
    assertModelParams(provider, modelId, saved)
    next.params = { ...next.params, [provider]: saved }
    runtime.state.settings = next
    await persist()
    sendJson(res, { ok: true, settings: runtime.state.settings, current: currentParams(provider) })
  }, { defaultStatus: 400 })

  ctx.effect(() => webServer.register({
    kind: 'prefix',
    path: MEDIA_BASE,
    handler: streamVideo,
  }))

  // 面板里续拍时显示首帧缩略图；同一个接口也供生成时取帧（有缓存）。
  ctx.effect(() => webServer.register({
    kind: 'prefix',
    path: `${ROUTE_BASE}/frame`,
    resource: async (request) => {
      try {
        const pathname = new URL(request.url).pathname
        const id = decodeURIComponent(pathname.slice(`${ROUTE_BASE}/frame`.length)).replace(/^\/+/, '').replace(/\.jpg$/i, '')
        const entry = runtime.state.history.find((item) => item.id === id)
        if (entry === undefined) return jsonResponse({ ok: false, error: '没有这个片段' }, 404)
        const source = path.join(videosDir, entry.file)
        if (!existsSync(source)) return jsonResponse({ ok: false, error: '成片文件不存在' }, 404)
        const frame = await extractLastFrame({
          input: source, output: path.join(framesDir, `${entry.id}.jpg`), ffmpeg: ffmpegBin,
        })
        const bytes = await readFile(frame)
        return new Response(new Uint8Array(bytes), {
          headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=60' },
        })
      } catch (error) {
        return jsonResponse({ ok: false, error: String(error?.message ?? error) }, Number(error?.status) || 500)
      }
    },
  }))

  // 关键帧库：面板上传/删除，以及缩略图预览。
  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${API_BASE}/keyframe`,
    handler: async (req, res) => {
      try {
        if (req.method === 'POST') {
          const body = await readJson(req)
          const entry = await saveKeyframe(body)
          return sendJson(res, { ok: true, keyframe: keyframeView(entry) })
        }
        if (req.method === 'DELETE') {
          const id = new URL(req.url, 'http://localhost').searchParams.get('id') ?? ''
          const removed = await deleteKeyframe(id)
          if (!removed) return sendJson(res, { ok: false, error: '没有这张关键帧' }, 404)
          return sendJson(res, { ok: true })
        }
        return methodNotAllowed(res, ['POST', 'DELETE'])
      } catch (error) {
        sendError(res, error, 400)
      }
    },
  }))

  ctx.effect(() => webServer.register({
    kind: 'prefix',
    path: `${ROUTE_BASE}/keyframe`,
    resource: async (request) => {
      try {
        const pathname = new URL(request.url).pathname
        const id = decodeURIComponent(pathname.slice(`${ROUTE_BASE}/keyframe`.length)).replace(/^\/+/, '')
        const entry = runtime.state.keyframes.find((item) => item.id === id)
        if (entry === undefined) return jsonResponse({ ok: false, error: '没有这张关键帧' }, 404)
        const bytes = await readFile(path.join(keyframesDir, entry.file))
        return new Response(new Uint8Array(bytes), {
          headers: { 'content-type': entry.mime, 'cache-control': 'private, max-age=300' },
        })
      } catch {
        return jsonResponse({ ok: false, error: '关键帧文件不存在' }, 404)
      }
    },
  }))

  // 角色参考图：角色表和片段里的头像都从这里取。
  ctx.effect(() => webServer.register({
    kind: 'prefix',
    path: `${ROUTE_BASE}/character`,
    resource: async (request) => {
      try {
        const pathname = new URL(request.url).pathname
        const rest = decodeURIComponent(pathname.slice(`${ROUTE_BASE}/character`.length)).replace(/^\/+/, '')
        const [characterId, refId] = rest.split('/')
        if (!characterId || !refId) return jsonResponse({ ok: false, error: '缺少角色参考图 id' }, 404)
        const work = runtime.state.works?.find((item) => (item.characters ?? []).some((character) => character.id === characterId))
        const character = work?.characters?.find((item) => item.id === characterId)
        const ref = character?.refs?.find((item) => item.id === refId)
        if (ref === undefined) return jsonResponse({ ok: false, error: '没有这张角色参考图' }, 404)
        const bytes = await readFile(path.join(charactersDir, ref.file))
        return new Response(new Uint8Array(bytes), {
          headers: { 'content-type': ref.mime, 'cache-control': 'private, max-age=300' },
        })
      } catch {
        return jsonResponse({ ok: false, error: '角色参考图不存在' }, 404)
      }
    },
  }))

  // 参考视频拆解：导入（POST 原始字节）/ 删除 / 重试 / 把某一段放回创作区。
  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${API_BASE}/breakdown`,
    handler: async (req, res) => {
      try {
        if (req.method === 'POST') {
          const query = new URL(req.url, 'http://localhost').searchParams
          const targetId = query.get('id') ?? ''
          if (query.get('draft') === '1' || targetId) {
            // 多文件导入：第一次建草稿，之后每个文件挂到同一个 id 上。
            const name = query.get('name') ?? ''
            const creating = !targetId
            let entry = creating ? createDraft(name) : findBreakdown(targetId)
            if (entry === undefined) return sendJson(res, { ok: false, error: '没有这条拆解记录' }, 404)
            if (entry.status === 'running') {
              return sendJson(res, { ok: false, error: '这条拆解还在跑，等它结束再传文件' }, 409)
            }
            try {
              entry = await attachSource(entry, req, { kind: query.get('kind') ?? '', name })
            } catch (error) {
              // 这次请求顺手建的草稿、又没挂上任何文件：直接清掉，
              // 否则列表里会留下一条永远「准备中」的空记录。
              if (creating && (entry.sources ?? []).length === 0) {
                await deleteBreakdown(entry.id).catch(() => {})
              }
              throw error
            }
            return sendJson(res, { ok: true, breakdown: breakdownView(entry) })
          }
          const entry = await importUploadedVideo(req, {
            name: query.get('name') ?? '',
            segments: query.get('segments') ?? undefined,
            analyze: query.get('analyze') === '0' ? false : true,
            overview: query.get('overview') === '0' ? false : true,
            language: query.get('language') ?? '',
            brief: query.get('brief') ?? '',
          })
          return sendJson(res, { ok: true, breakdown: breakdownView(entry) })
        }
        if (req.method === 'DELETE') {
          const id = new URL(req.url, 'http://localhost').searchParams.get('id') ?? ''
          const removed = await deleteBreakdown(id)
          if (!removed) return sendJson(res, { ok: false, error: '没有这条拆解记录' }, 404)
          return sendJson(res, { ok: true })
        }
        return methodNotAllowed(res, ['POST', 'DELETE'])
      } catch (error) {
        sendError(res, error, 400)
      }
    },
  }))

  jsonRoute(`${API_BASE}/breakdown/start`, ['POST'], async (req, res) => {
    const body = await readJson(req)
    const entry = await startDraft(body.id, body)
    sendJson(res, { ok: true, breakdown: breakdownView(entry) })
  }, { defaultStatus: 400 })

  jsonRoute(`${API_BASE}/breakdown/retry`, ['POST'], async (req, res) => {
    const body = await readJson(req)
    const entry = await retryBreakdown(body.id, body)
    return sendJson(res, { ok: true, breakdown: breakdownView(entry) })
  }, { defaultStatus: 400 })

  jsonRoute(`${API_BASE}/breakdown/use`, ['POST'], async (req, res) => {
    const body = await readJson(req)
    const result = await useBreakdownShot(body.id, body.index)
    return sendJson(res, { ok: true, ...result })
  }, { defaultStatus: 400 })

  // 关键帧缩略图（同步返回）与懒切片段的 mp4（第一次访问时本地重编码）。
  ctx.effect(() => webServer.register({
    kind: 'prefix',
    path: `${ROUTE_BASE}/breakdown`,
    handler: async (req, res) => {
      try {
        const pathname = new URL(req.url, 'http://localhost').pathname
        const rest = decodeURIComponent(pathname.slice(`${ROUTE_BASE}/breakdown`.length)).replace(/^\/+/u, '')
        const match = /^([\w-]{1,64})\/(frame|clip)\/(\d{1,3})(?:\.(?:jpg|mp4))?$/u.exec(rest)
        if (match === null) {
          res.statusCode = 404
          return res.end('没有这个资源')
        }
        const [, id, kind, rawIndex] = match
        const entry = runtime.state.breakdowns.find((item) => item.id === id)
        const shot = entry?.shots?.[Number(rawIndex)]
        if (entry === undefined || shot === undefined) {
          res.statusCode = 404
          return res.end('没有这一段')
        }
        if (kind === 'frame') {
          return streamFileResponse(req, res, path.join(breakdownsDir, entry.id, shot.file), 'image/jpeg')
        }
        const target = path.join(breakdownsDir, entry.id, `clip-${shot.index + 1}.mp4`)
        if (!existsSync(target)) await ensureClip(entry, shot, target)
        return streamFileResponse(req, res, target, 'video/mp4')
      } catch (error) {
        res.statusCode = Number(error?.status) || 500
        res.end(String(error?.message ?? error))
      }
    },
  }))

  ctx.effect(() => {
    const timer = setInterval(() => { void pollJobs() }, Math.max(2_000, Number(settings.pollIntervalMs) / 3))
    return () => clearInterval(timer)
  })

  // ---------------------------------------------------------------- 工具
  /** 工具输出里只放 schema 声明过的字段，避免 additionalProperties 校验失败。 */
  function toolView(job) {
    const view = {
      ok: true,
      jobId: job.id,
      status: job.status,
      provider: job.provider,
      model: job.model,
      duration: job.duration,
      ratio: job.ratio,
      resolution: job.resolution,
      elapsedMs: (job.finishedAt ?? Date.now()) - job.createdAt,
    }
    if (job.title) view.title = job.title
    if (job.file) {
      view.path = path.join(videosDir, job.file)
      view.media = `${MEDIA_BASE}/${encodeURIComponent(job.file)}`
    }
    if (job.bytes) view.bytes = job.bytes
    if (job.error) view.error = job.error
    if (job.hint) view.hint = job.hint
    if (job.firstFrameFrom) view.firstFrameFrom = job.firstFrameFrom
    if (job.keyframeId) view.keyframeId = job.keyframeId
    if (job.firstFrameName) view.firstFrameName = job.firstFrameName
    if (job.lastFrameId) view.lastFrameId = job.lastFrameId
    if (job.lastFrameName) view.lastFrameName = job.lastFrameName
    if (job.characterIds?.length) view.characterIds = job.characterIds
    if (job.characterNames?.length) view.characterNames = job.characterNames
    if (job.generationMode) view.generationMode = job.generationMode
    if (job.estimate) view.estimate = job.estimate
    return view
  }

  const outputSchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      ok: { type: 'boolean' },
      jobId: { type: 'string' },
      status: { type: 'string' },
      provider: { type: 'string' },
      model: { type: 'string' },
      title: { type: 'string' },
      duration: { type: 'number' },
      ratio: { type: 'string' },
      resolution: { type: 'string' },
      path: { type: 'string' },
      media: { type: 'string' },
      bytes: { type: 'integer' },
      elapsedMs: { type: 'integer' },
      error: { type: 'string' },
      hint: { type: 'string' },
      firstFrameFrom: { type: 'string' },
      keyframeId: { type: 'string' },
      firstFrameName: { type: 'string' },
      lastFrameId: { type: 'string' },
      lastFrameName: { type: 'string' },
      characterIds: { type: 'array', items: { type: 'string' } },
      characterNames: { type: 'array', items: { type: 'string' } },
      generationMode: { type: 'string' },
      estimate: {
        type: 'object',
        additionalProperties: false,
        properties: {
          currency: { type: 'string' },
          unitPrice: { type: 'number' },
          seconds: { type: 'number' },
          amount: { type: 'number' },
          cny: { type: 'number' },
          fx: { type: 'number' },
        },
      },
    },
    required: ['ok', 'jobId', 'status'],
  }

  const providerLabel = (id) => (id === 'local' ? '本地拼接' : id === 'dashscope' ? '阿里云百炼' : id === 'minimax' ? 'MiniMax' : String(id ?? ''))
  const renderOutcome = (value) => {
    if (value.status === 'succeeded') {
      const params = [providerLabel(value.provider), value.model, `${value.duration}s`, value.ratio, value.resolution].filter(Boolean)
      const lines = [
        `视频已生成并保存到：${value.path}`,
        `参数：${params.join(' · ')}`,
      ]
      if (value.bytes) lines.push(`大小：${(value.bytes / 1024 / 1024).toFixed(1)} MB`)
      if (value.estimate) {
        const item = value.estimate
        const unit = formatMoney(item.currency, item.unitPrice, item.currency === 'USD' ? 4 : 2)
        const total = formatMoney(item.currency, item.amount, 2)
        const approx = item.currency === 'USD' && item.cny ? `，约 ${formatMoney('CNY', item.cny, 2)}` : ''
        lines.push(`预估费用：${total}（${value.resolution} · ${unit}/秒 × ${item.seconds} 秒${approx}）`)
      }
      if (value.firstFrameName) lines.push(`首帧：关键帧 ${value.firstFrameName}`)
      else if (value.firstFrameFrom) lines.push(`首帧：续拍自 ${value.firstFrameFrom} 的末帧`)
      if (value.lastFrameName) lines.push(`尾帧：关键帧 ${value.lastFrameName}`)
      if (value.characterNames?.length) lines.push(`角色：${value.characterNames.join('、')}`)
      lines.push(`任务：${value.jobId}（左侧栏「成片间」面板里也能回放）`)
      return [{ type: 'text', text: lines.join('\n') }]
    }
    if (value.status === 'failed') {
      return [{
        type: 'text',
        text: `生成失败：${value.error ?? '未知原因'}${value.hint ? `\n${value.hint}` : ''}`,
      }]
    }
    return [{
      type: 'text',
      text: `任务 ${value.jobId} 还在后台生成（${value.status}）。稍后用 video_status 查询，或在左侧栏「成片间」面板里看进度。`,
    }]
  }

  ctx.effect(() => ctx.tools.register({
    name: 'generate_video',
    description: 'Generate a short video clip from a text prompt with a selected provider and model, optionally starting from a keyframe image (firstFramePath) or from the last frame of a finished clip (firstFrameFrom), and/or ending on a supplied last frame (lastFramePath). Pair firstFramePath with lastFramePath for start-and-end control. On a work with a saved cast, pass workId and characterIds to send those characters’ reference images and appearance notes as reference_image; character reference and first/last frames are mutually exclusive, so set generationMode when both are present. Submits the task, waits for it (10 minutes by default), saves the MP4 under the plugin data directory, and returns its local path plus an estimated cost from the official per-second price. If the wait budget runs out, returns the running job id; use video_status later.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        prompt: {
          type: 'string',
          description: 'The shot script: what the video should show and how it is filmed. Subject, action, camera, lighting, and style all help. Multi-shot scripts can use 「第1个镜头 … 第2个镜头 …」. The panel calls this 脚本.',
        },
        title: {
          type: 'string',
          description: 'Optional short label for the clip (up to 60 characters), stored next to the script and shown in the panel history and result card. Use it for shot names such as 「镜头1 · 雨夜出场」; it never replaces the script.',
        },
        provider: {
          type: 'string',
          enum: ['minimax', 'dashscope'],
          description: 'Video provider. Defaults to the provider last chosen in the panel (MiniMax on a fresh install). If model is given and provider is omitted, the model decides the provider.',
        },
        model: {
          type: 'string',
          enum: MODEL_IDS,
          description: 'Optional model id. MiniMax: MiniMax-H3 (768P/2K), MiniMax-H3-Highspeed, MiniMax-H3-Lite, MiniMax-H3-Max (all 480P/768P). Bailian: wan3.0-video, wan3.0-video-prime (480P/720P/1080P), wan2.7-t2v (720P/1080P). Defaults to the model last chosen for the provider.',
        },
        duration: {
          type: 'integer',
          description: 'Clip length in seconds. MiniMax H3/H3-Highspeed/H3-Lite 4–15, MiniMax-H3-Max 5–15; Bailian wan3.0 2–30, wan2.7 2–15. Defaults to the saved choice for the selected model.',
        },
        ratio: {
          type: 'string',
          enum: ['16:9', '9:16', '1:1'],
          description: 'Aspect ratio. Both providers support all three.',
        },
        resolution: {
          type: 'string',
          enum: ['480P', '720P', '768P', '1080P', '2K'],
          description: 'Output resolution. MiniMax-H3: 768P or 2K; H3-Highspeed/Lite/Max: 480P or 768P; wan3.0-video/prime: 480P, 720P, or 1080P; wan2.7-t2v: 720P or 1080P.',
        },
        wait: {
          type: 'boolean',
          description: 'Whether to block until the file is ready. Defaults to true; set false to only submit the task.',
        },
        workId: {
          type: 'string',
          description: 'Optional work id. Required when characterIds names cast characters saved on a work; if clipId is also given and characterIds is omitted, the clip’s selected cast is used.',
        },
        clipId: {
          type: 'string',
          description: 'Optional clip id in that work. The generated take is attached to the clip when workId and clipId are given.',
        },
        characterIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional cast character ids from the work’s 角色表. MiniMax H3 series and Wanxiang 3.0 models send their reference photos as reference_image and append their appearance notes to the prompt. Cannot be combined with first/last frames in one request; omit first/last frame fields or set generationMode to "reference".',
        },
        generationMode: {
          type: 'string',
          enum: ['reference', 'frames'],
          description: 'Optional explicit choice when a clip has both a cast and first/last frames: "reference" keeps characters consistent and ignores saved frames; "frames" locks first/last frames and does not send character references.',
        },
        firstFrameFrom: {
          type: 'string',
          description: 'Optional finished-clip job id from the plugin history. Uses that clip last frame as the first frame of the new clip for a seamless continuation. MiniMax only; mutually exclusive with firstFramePath.',
        },
        firstFramePath: {
          type: 'string',
          description: 'Optional absolute path to a local JPEG/PNG/WebP image to use as the shot keyframe (image-to-video). MiniMax only; mutually exclusive with firstFrameFrom.',
        },
        lastFramePath: {
          type: 'string',
          description: 'Optional absolute path to a local JPEG/PNG/WebP image to use as the ending frame (last-frame-to-video). Pair it with firstFramePath for start-and-end control; MiniMax-H3-Max requires the pair. MiniMax only. Cannot be combined with reference_image mode.',
        },
      },
      required: ['prompt'],
    },
    output: { schema: outputSchema, render: (_args, value) => renderOutcome(value) },
    timeoutMs: Number(settings.maxWaitMs) + 60_000,
    isConcurrencySafe: () => true,
    presentCall: (args) => ({
      card: 'generic',
      title: `成片间 · ${String(args?.title || args?.prompt || '').slice(0, 40)}`,
      kind: 'other',
      rawInput: {
        prompt: args?.prompt, title: args?.title, provider: args?.provider, model: args?.model,
        duration: args?.duration, ratio: args?.ratio, resolution: args?.resolution,
        workId: args?.workId, clipId: args?.clipId, characterIds: args?.characterIds, generationMode: args?.generationMode,
        firstFramePath: args?.firstFramePath, lastFramePath: args?.lastFramePath,
      },
    }),
    async execute(args, exec) {
      const job = await startJob(args, exec.signal)
      if (args.wait === false) return toolView(job)
      await awaitJob(job, { timeoutMs: Number(settings.maxWaitMs), signal: exec.signal })
      if (job.status === 'failed') {
        throw new Error(`视频生成失败：${job.error}${job.hint ? `（${job.hint}）` : ''}`)
      }
      return toolView(job)
    },
  }))

  ctx.effect(() => ctx.tools.register({
    name: 'video_status',
    description: 'Check a video job started by generate_video in this DSH process, and report its status and local file path once finished. Jobs do not survive a DSH restart; completed videos remain in the plugin history.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        jobId: { type: 'string', description: 'The job id returned by generate_video, for example 1a2b3c4d.' },
      },
      required: ['jobId'],
    },
    output: { schema: outputSchema, render: (_args, value) => renderOutcome(value) },
    isConcurrencySafe: () => true,
    async execute(args) {
      const id = String(args.jobId ?? '')
      const job = activeJobOf(id)
      if (job !== undefined) {
        if (job.status === 'running') await pollJob(job, { force: true })
        return toolView(job)
      }
      const entry = runtime.state.history.find((item) => item.id === id)
      if (entry === undefined) throw new Error('找不到这个任务：插件重启后只保留已成片的历史，没有这个 id')
      const estimate = entry.estimate ?? estimateFor(entry.provider, entry.model, entry.resolution, entry.duration)
      return {
        ok: true,
        jobId: entry.id,
        status: 'succeeded',
        provider: entry.provider,
        model: entry.model,
        ...entry.title ? { title: entry.title } : {},
        duration: entry.duration,
        ratio: entry.ratio,
        resolution: entry.resolution,
        path: path.join(videosDir, entry.file),
        media: `${MEDIA_BASE}/${encodeURIComponent(entry.file)}`,
        bytes: entry.bytes,
        elapsedMs: entry.finishedAt - entry.createdAt,
        ...entry.firstFrameFrom ? { firstFrameFrom: entry.firstFrameFrom } : {},
        ...entry.keyframeId ? { keyframeId: entry.keyframeId } : {},
        ...entry.firstFrameName ? { firstFrameName: entry.firstFrameName } : {},
        ...entry.lastFrameId ? { lastFrameId: entry.lastFrameId } : {},
        ...entry.lastFrameName ? { lastFrameName: entry.lastFrameName } : {},
        ...entry.characterIds?.length ? { characterIds: entry.characterIds } : {},
        ...entry.characterNames?.length ? { characterNames: entry.characterNames } : {},
        ...entry.generationMode ? { generationMode: entry.generationMode } : {},
        ...estimate ? { estimate } : {},
      }
    },
  }))

  ctx.effect(() => ctx.tools.register({
    name: 'concat_videos',
    description: 'Concatenate two or more finished videos from this plugin history into one MP4, in the given order. Each clip is normalized to the first clip resolution (padded), 30 fps, and AAC audio, then joined with local ffmpeg. No video model call and no provider cost. Use the job ids shown in the panel history.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        videoIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Job ids of finished videos, in playback order. Repeat an id to repeat that clip. 2–12 entries.',
        },
        name: {
          type: 'string',
          description: 'Optional output name, used in the file name and the history row.',
        },
      },
      required: ['videoIds'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean' },
          mergedId: { type: 'string' },
          name: { type: 'string' },
          title: { type: 'string' },
          clips: { type: 'integer' },
          durationSeconds: { type: 'number' },
          resolution: { type: 'string' },
          bytes: { type: 'integer' },
          path: { type: 'string' },
          media: { type: 'string' },
        },
        required: ['ok', 'mergedId', 'clips', 'path'],
      },
      render: (_args, value) => [{
        type: 'text',
        text: [
          `已拼接 ${value.clips} 段${value.title ? `「${value.title}」` : ''}，成片保存在：${value.path}`,
          `时长 ${value.durationSeconds.toFixed(1)}s · ${value.resolution}${value.bytes ? ` · ${(value.bytes / 1024 / 1024).toFixed(1)} MB` : ''}`,
          `任务：${value.mergedId}（左侧栏「成片间」面板里可以回放、下载）`,
        ].join('\n'),
      }],
    },
    timeoutMs: 600_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const entry = await mergeClips(args.videoIds, { name: args.name, signal: exec.signal })
      return {
        ok: true,
        mergedId: entry.id,
        name: entry.title || entry.prompt,
        title: entry.title ?? '',
        clips: entry.inputs.length,
        durationSeconds: entry.duration,
        resolution: entry.resolution,
        bytes: entry.bytes,
        path: path.join(videosDir, entry.file),
        media: `${MEDIA_BASE}/${encodeURIComponent(entry.file)}`,
      }
    },
  }))

  /** 拆解记录的工具视图：只放 schema 声明过的字段，关键帧给本机路径。 */
  function toolBreakdownView(entry) {
    const view = {
      ok: true,
      breakdownId: entry.id,
      name: entry.name,
      status: entry.status,
      duration: entry.duration,
      segments: entry.segments,
      sourcePath: entry.file ? path.join(importsDir, entry.file) : '',
      shots: entry.shots.map((shot) => ({
        index: shot.index,
        start: shot.start,
        end: shot.end,
        duration: shot.duration,
        title: shot.title ?? '',
        script: shot.script ?? '',
        keyframePath: path.join(breakdownsDir, entry.id, shot.file),
        ...shot.dialogue ? { dialogue: shot.dialogue } : {},
        ...shot.role ? { role: shot.role } : {},
        ...shot.hasSpeech ? { hasSpeech: true } : {},
        ...shot.error ? { error: shot.error } : {},
      })),
    }
    if (entry.overview) view.overview = entry.overview
    if (entry.transcriptSource) view.transcriptSource = entry.transcriptSource
    if (entry.analysis) view.analysisModel = `${entry.analysis.provider}/${entry.analysis.model}`
    if (entry.analysisError) view.analysisError = entry.analysisError
    if (entry.error) view.error = entry.error
    return view
  }

  const breakdownOutputSchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      ok: { type: 'boolean' },
      breakdownId: { type: 'string' },
      name: { type: 'string' },
      status: { type: 'string' },
      duration: { type: 'number' },
      segments: { type: 'integer' },
      sourcePath: { type: 'string' },
      overview: { type: 'string' },
      transcriptSource: { type: 'string' },
      analysisModel: { type: 'string' },
      analysisError: { type: 'string' },
      error: { type: 'string' },
      shots: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            index: { type: 'integer' },
            start: { type: 'number' },
            end: { type: 'number' },
            duration: { type: 'number' },
            title: { type: 'string' },
            script: { type: 'string' },
            keyframePath: { type: 'string' },
            dialogue: { type: 'string' },
            role: { type: 'string' },
            hasSpeech: { type: 'boolean' },
            error: { type: 'string' },
          },
          required: ['index', 'start', 'end', 'duration', 'keyframePath'],
        },
      },
    },
    required: ['ok', 'breakdownId', 'name', 'status', 'segments', 'shots'],
  }

  const renderBreakdown = (_args, value) => {
    const head = `参考视频「${value.name}」：${value.duration.toFixed(1)}s · ${value.segments} 段 · ${
      value.status === 'succeeded' ? '拆解完成' : value.status === 'failed' ? '拆解失败' : '拆解中'}`
    const lines = [head]
    if (value.overview) lines.push(`整体分析：${value.overview}`)
    if (value.transcriptSource === 'subtitle') lines.push('台词来自导入的字幕')
    if (value.transcriptSource === 'command') lines.push('台词来自本机转写')
    if (value.analysisModel) lines.push(`标题/脚本由 ${value.analysisModel} 分析`)
    if (value.error) lines.push(`失败原因：${value.error}`)
    if (value.analysisError) lines.push(`分析提示：${value.analysisError}`)
    for (const shot of value.shots) {
      lines.push('')
      lines.push(`镜头 ${shot.index + 1} · ${shot.start.toFixed(2)}–${shot.end.toFixed(2)}s${shot.title ? ` · ${shot.title}` : ''}${shot.role ? ` · ${shot.role}` : ''}`)
      if (shot.dialogue) lines.push(`台词：${shot.dialogue}`)
      else if (shot.hasSpeech) lines.push('（这一段有人声，台词未转写）')
      if (shot.script) lines.push(shot.script)
      if (shot.error) lines.push(`（这一段分析失败：${shot.error}）`)
      lines.push(`关键帧：${shot.keyframePath}`)
    }
    if (value.shots.length > 0) {
      lines.push('')
      lines.push('要创作下一版：把某一段的 script 作为 prompt、keyframePath 作为 firstFramePath 调 generate_video。')
    }
    return [{ type: 'text', text: lines.join('\n') }]
  }

  ctx.effect(() => ctx.tools.register({
    name: 'breakdown_video',
    description: 'Import a local reference video and split it into N shots (2–12), each with a keyframe, a short title, and a reusable shot script for creating the next batch. Scene cuts are detected locally with ffmpeg; titles and scripts are written by a vision model (the current default model unless analysisProvider/analysisModel is configured). The imported copy, keyframes, and lazily cut clips stay in the plugin data directory. Set analyze false to skip the model and only split and extract keyframes. To make a new take from a shot, call generate_video with prompt set to that shot script and firstFramePath set to its keyframePath. It imports one video path; for a bundle of video parts plus a separate audio track and subtitles, use the panel’s Reference dialog, which can also attach dialogue to each shot.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: {
          type: 'string',
          description: 'Absolute path to a local video file (MP4, MOV, MKV, WebM, AVI, …). The plugin copies it; the original is never modified.',
        },
        segments: {
          type: 'integer',
          description: 'How many shots to split the video into, 2–12. Defaults to 6. Cut points snap to detected scene changes when one is close.',
        },
        analyze: {
          type: 'boolean',
          description: 'Whether a vision model writes each shot title and script. Defaults to true; false only splits and extracts keyframes.',
        },
        language: {
          type: 'string',
          enum: ['zh', 'en'],
          description: 'Language for the generated titles and scripts. Defaults to zh.',
        },
        brief: {
          type: 'string',
          description: 'Optional creative direction to steer the scripts, such as 「古风武侠」 or 「冷色调赛博朋克」. Up to 200 characters.',
        },
        wait: {
          type: 'boolean',
          description: 'Whether to block until the breakdown finishes (analysis included). Defaults to true; set false to only import and start.',
        },
      },
      required: ['path'],
    },
    output: { schema: breakdownOutputSchema, render: renderBreakdown },
    timeoutMs: Number(settings.analysisTimeoutMs) + 120_000,
    isConcurrencySafe: () => false,
    presentCall: (args) => ({
      card: 'generic',
      title: `参考视频拆解 · ${String(args?.path ?? '').split('/').pop() || ''}`.slice(0, 60),
      kind: 'other',
      rawInput: { path: args?.path, segments: args?.segments, analyze: args?.analyze, brief: args?.brief },
    }),
    async execute(args, exec) {
      const entry = await importLocalVideo(args.path, args)
      if (args.wait === false) return toolBreakdownView(entry)
      await awaitBreakdown(entry, {
        timeoutMs: Number(settings.analysisTimeoutMs) + 60_000,
        signal: exec.signal,
      })
      return toolBreakdownView(entry)
    },
  }))

  ctx.effect(() => ctx.tools.register({
    name: 'breakdown_status',
    description: 'Read one reference-video breakdown started by breakdown_video: its status, every shot time range, title, script, and keyframe path. Use it when breakdown_video returned while still running.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        breakdownId: { type: 'string', description: 'The breakdown id returned by breakdown_video, for example 1a2b3c4d.' },
      },
      required: ['breakdownId'],
    },
    output: { schema: breakdownOutputSchema, render: renderBreakdown },
    timeoutMs: 60_000,
    isConcurrencySafe: () => true,
    async execute(args) {
      const entry = runtime.state.breakdowns.find((item) => item.id === String(args.breakdownId ?? ''))
      if (entry === undefined) throw new Error('找不到这条拆解记录：插件只保留最近若干条，面板里可以看到全部记录')
      return toolBreakdownView(entry)
    },
  }))
}
