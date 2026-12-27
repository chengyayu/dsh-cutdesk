window.__ModuleLoader__.load({
  id: 'dsh-cutroom',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } = React

    const API = '/cutroom/api'
    const NS = 'cutroom'
    // 创作区草稿只存在本机浏览器里：它是「还没生成」的输入，不是成片数据。
    const WORK_KEY = 'cutroom:work:v1'
    /** 包名改之前草稿 id 存在旧 key 里：读到就沿用，下一次写入自然落到新 key。 */
    // 0.20 更名前的浏览器选中作品：cutdesk 是上一代包名，text2video 是更早的包名。
    const LEGACY_WORK_KEYS = ['cutdesk:work:v1', 'text2video:work:v1']

    const DICT_ZH = {
      versionLabel: '版本',
      title: '成片间',
      promptLabel: '脚本',
      titleLabel: '标题',
      sectionScript: '标题与脚本',
      sectionParams: '画面与参数',
      sectionModel: '模型与费用',
      editorTabsLabel: '片段编辑分段',
      tabScript: '正文',
      tabParams: '画面',
      tabModel: '模型',
      tabRatioAuto: '自适应',
      noModelInfo: '这个服务商暂时没有模型信息',
      scriptExpand: '放大编辑',
      scriptExpandHint: '打开大窗口写长脚本',
      scriptZoomTitle: '脚本 · 放大编辑',
      scriptZoomDone: '完成',
      scriptZoomHint: '只写脚本。改动会跟着片段一起保存。',
      titleFieldPlaceholder: '标题，例如：镜头1 · 雨夜出场',
      retry: '重试',
      promptPlaceholder: '例如：雨夜霓虹街头，侦探快步走过水洼，低机位跟拍，电影感；或「第1个镜头 大远景草原追逐，第2个镜头 贴地跟拍马蹄」',
      providerLabel: '服务商',
      durationLabel: '时长',
      ratioLabel: '比例',
      resolutionLabel: '清晰度',
      modelLabel: '模型',
      estimateInline: '预计',
      estimateShort: '约',
      perSecond: '/秒',
      priceTable: '价目表',
      priceTableModel: '模型',
      priceTableResolution: '分辨率',
      priceTablePrice: '单价（每秒）',
      priceAsOf: '官方定价',
      priceNoteCny: '单价来自服务商官方定价，按所选分辨率 × 时长估算，只计算输出时长：首帧图片不额外计费。促销、地域与套餐折扣不在估算内，实际扣费以服务商账单为准。',
      priceNoteUsd: '单价来自服务商官方定价，百炼以美元计价，人民币是按汇率折算的参考值。按所选分辨率 × 时长估算，只计算输出时长：首帧图片不额外计费；wan3.0-video-prime 被降级时服务商按标准版计费。促销、地域与套餐折扣不在估算内，实际扣费以服务商账单为准。',
      priceUnavailable: '价格未知',
      switchProvider: '换个服务商',
      modelAdjusted: '已按所选模型调整：{duration} 秒 · {resolution}',
      modelH3: 'H3 旗舰',
      modelH3Highspeed: 'H3 极速',
      modelH3Lite: 'H3 轻量',
      modelH3Max: 'H3 Max',
      modelWan30: '万相 3.0',
      modelWan30Prime: '万相 3.0 Prime',
      modelWan27: '万相 2.7',
      generate: '生成视频',
      loading: '读取面板状态…',
      fillKey: '填入 Key',
      statusRunning: '生成中',
      statusDownloading: '下载成片',
      statusSucceeded: '已完成',
      statusFailed: '失败',
      copyPath: '复制路径',
      download: '下载',
      copied: '路径已复制',
      copyFailed: '复制失败，请手动选择路径',
      mergeBadge: '拼接',
      continuePlaceholder: '继续描述动作/镜头，例如：继续向前走，镜头缓慢右移',
      ratioAuto: '自适应（跟随首帧/尾帧）',
      keyframeLabel: '首帧',
      keyframeUploading: '上传中…',
      keyframeChange: '换一张',
      keyframeType: '只支持 JPEG / PNG / WebP 图片',
      keyframeTooLarge: '图片不能超过 15 MB',
      keyframeUploaded: '关键帧已保存',
      firstFrameTag: '首帧',
      firstFrameSwitched: '已切换到 MiniMax 以使用首帧',
      firstFrameCleared: '已清除首帧',
      lastFrameLabel: '尾帧（结束画面）',
      lastFrameUploaded: '尾帧已保存',
      lastFrameTag: '尾帧',
      lastFrameSwitched: '已切换到 MiniMax 以使用尾帧',
      lastFrameCleared: '已清除尾帧',
      framesClearedByProvider: '已清除首帧和尾帧：图片驱动只支持 MiniMax',
      castLabel: '角色',
      castManageTitle: '全片角色',
      castTitle: '全片角色',
      castSubtitle: '作品里所有片段共用。参考图会随每次生成一起发送，让角色保持同一个长相。',
      castFormSubtitle: '1–3 张参考图；外貌设定可选，建议写清稳定的长相特征。',
      castEmptyTitle: '先定下角色的长相',
      castEmpty: '给角色起个名字、写清长相，再放 1–3 张参考图。之后每个片段都用同一张脸。',
      castAdd: '添加角色',
      castEdit: '编辑',
      castDelete: '删除',
      castApplyAll: '应用到全部片段',
      castApplyHint: '只把「全片出场」的角色加进所有片段；已在片段里手动关掉的角色会重新带上。',
      castApplied: '已把全片角色应用到全部片段',
      castAppliedNoChange: '全片角色已经在所有片段里了',
      castSeries: '全片出场',
      castPerClip: '按片段',
      castSeriesHint: '打开后会加进当前所有片段，新建片段也会自动带上。',
      castSeriesOffHint: '关闭后，新片段不再自动带上；已选中的片段保持不变。',
      castName: '名字',
      castNamePlaceholder: '例如：小李',
      castDesc: '外貌设定',
      castDescPlaceholder: '年龄、脸型、发型、体型、固定服饰……只写长相，不写剧情和动作',
      castDescHint: '只写稳定的长相特征；动作、表情和镜头写进片段脚本。',
      castNoDesc: '还没写外貌设定',
      castRefs: '参考图',
      castRefsHint: '1–3 张。建议一张正面脸部特写，加一张半身或全身；同一个人、光线清楚、不要拼图。',
      castAddRefs: '添加参考图',
      castRefLimit: '每个角色最多 3 张参考图。',
      castRefMin: '角色至少需要一张参考图。',
      castNameRequired: '先给角色起个名字。',
      castSaving: '保存中…',
      castSave: '保存角色',
      castCreate: '创建角色',
      castCancel: '取消',
      castBack: '返回角色表',
      castEditTitle: '编辑角色',
      castNewTitle: '新建角色',
      castAdded: '已添加角色「{name}」',
      castSaved: '已保存角色「{name}」',
      castDeleted: '已删除角色「{name}」',
      castDeleteConfirm: '删除角色「{name}」？参考图会一起删除；已经生成的成片保留，之后的片段不再使用它。',
      castImageFailed: '图片读取失败，换一张试试。',
      castImageTooLarge: '单张图片不能超过 30 MB。',
      castImageBusy: '处理图片中…',
      castClipTitle: '出场角色',
      castClipNone: '本段没有出场角色',
      castClipHint: '全片角色在作品顶部管理；这里只控制本段谁出场。',
      castManage: '管理全片角色',
      castUpdateClip: '已更新本段出场角色',
      castModeLabel: '生成方式',
      castModeReference: '角色参考',
      castModeFrames: '首尾帧',
      castModeReferenceHint: '保持角色长相；首尾帧保留，但本段不发送。',
      castModeFramesHint: '锁定首尾画面；本段不发送角色参考图。',
      castModeAutoHint: '使用角色参考生成。',
      castModelUnsupported: '当前模型不支持角色参考，请换用 MiniMax H3 系列或万相 3.0。',
      castTooManyRefs: '本段参考图太多：{count} 张，{model} 最多 {limit} 张。',
      castMissingRefs: '角色「{name}」缺少参考图，请先到角色表补一张。',
      castWillSend: '本次生成会附加 {characters} 个角色、{images} 张参考图。',
      castUsedIn: '用在 {count} 个片段',
      castPrimary: '主参考',
      castRemove: '移除',
      castRemoveRef: '移除这张参考图',
      castModeNotice: '已切到角色参考；首尾帧保留但不发送。',
      frameModeNotice: '已切到首尾帧；本段不发送角色参考。',
      galleryTitle: '图库',
      galleryManageTitle: '图库管理',
      galleryManageHint: '所有图片都在这里上传、删除（单张或批量）。要选用某张图，在片段编辑区的「首帧」「尾帧」入口点选。',
      galleryPickFirstHint: '点一张图片，把它设为当前片段的首帧。上传和删除也都在这里。',
      galleryPickLastHint: '点一张图片，把它设为当前片段的尾帧。上传和删除也都在这里。',
      galleryUpload: '上传图片',
      galleryUploaded: '图片已加入图库',
      galleryEmpty: '图库里还没有图片。点「上传图片」添加第一张。',
      galleryTotal: '共 {count} 张',
      chooseFrame: '选图…',
      pickFirstFrame: '选择首帧',
      pickLastFrame: '选择尾帧',
      frameClear: '清除',
      deleteKeyframe: '从图库删除',
      deleteKeyframeConfirm: '从图库删除「{name}」？用到它的首帧/尾帧引用会一起清掉，已有成片不会删除。',
      keyframeDeleted: '已从图库删除',
      bulkDeleteKeyframes: '批量删除图库图片（{count} 张）',
      bulkSelectedCount: '已选 {count} 张',
      bulkSelectAll: '全选',
      bulkClearSelection: '取消全选',
      bulkDeleteSelected: '删除选中（{count}）',
      bulkExitMode: '退出批量',
      bulkDeleteConfirm: '从图库删除选中的 {count} 张图片？用到它们的首帧/尾帧引用会一起清掉，已有成片不会删除。',
      bulkSelectKeyframe: '选中这张图',
      keyframesDeleted: '已从图库删除 {count} 张',
      keyframesDeletedPartial: '已删除 {count} 张，{failed} 张没删掉',
      keyTitle: 'API Key',
      keyConfigured: 'Key 已配置',
      keyMissing: '未配置 Key',
      keyInputPlaceholder: '粘贴 API Key（只保存在本机凭据库）',
      save: '保存',
      saving: '保存中…',
      clear: '删除已存 Key',
      keyHint: 'Key 通过 DSH 凭据库保存（~/.dsh/.credentials.yaml，仅本人可读）。也可以写进 ~/.dsh/.env 的 MINIMAX_API_KEY / DASHSCOPE_API_KEY。',
      cancel: '取消',
      closeDialog: '关闭',
      needKeyTitle: '先配置 API Key',
      needKeyHint: '生成需要服务商的 Key。点右上角「未配置 Key」填入，或写进 ~/.dsh/.env。',
      unknownReason: '未知原因',
      durationUnit: '时长（秒）',
      loadFailed: '读取面板状态失败',
      needRestartTitle: '面板已更新，Host 还是旧版本',
      needRestartHint: '这次改动同时更新了面板和 Host。重启 DSH 后再打开本面板，作品与片段才会出现。',
      apiNotReady: '接口没有响应：如果刚更新过插件，请重启 DSH 或重新加载 dsh-cutroom 后再试。',
      httpFailed: '请求失败',
      providerMinimax: 'MiniMax',
      providerDashscope: '阿里云百炼',
      providerLocal: '本地拼接',
      seconds: '秒',
      footerLimit: '时长、比例、清晰度以所选模型支持的档位为准。',
      errorPrefix: '出错了：',
      clearDone: '已删除本机保存的 Key',
      requestFailed: '请求失败',
      clipDraft: '草稿',
      clipUntitled: '未命名片段',
      clipN: '片段 {index}',
      shotUntitled: '镜头 {index}',
      shotFailed: '分析失败：',
      shotNoScript: '这一段还没有脚本',
      adding: '加入中…',
      addToWork: '加入作品',
      exportShot: '下载片段',
      stageDetect: '检测镜头切换',
      stageFrames: '抽取关键帧',
      stageAnalyze: '生成标题与脚本',
      stageTranscribe: '本机转写台词',
      segmentsCount: '{count} 段',
      splitOnly: '仅切分',
      addAllShots: '全部加入',
      retrying: '重试中…',
      delete: '删除',
      analysisModel: '分析模型',
      splitHint: '只切分并抽关键帧，不调用模型、不花 token。',
      analysisFailed: '画面分析未完成：{error}',
      generateDone: '生成完成，已挂到这个片段',
      removeClipConfirm: '删除「{name}」？它的成片仍会留在成片库里。',
      clipRemoved: '片段已删除',
      workCreated: '已新建作品',
      deleteWorkConfirm: '删除作品「{name}」？视频文件不会被删掉。',
      workUntitled: '未命名作品',
      workDeleted: '作品已删除',
      playEmpty: '还没有可播放的成片',
      playSkip: '片段 {index} 还没有成片，播放时会跳过',
      playDone: '作品播放完毕',
      exportNeedTakes: '还有 {count} 个片段没有成片，补齐后再导出',
      exportSingle: '已下载这唯一一段成片',
      exportDone: '已导出成片，可在成片库查看',
      importFailed: '导入失败',
      importStarted: '已开始拆解，完成后会出现在这里',
      deleteBreakdownConfirm: '删除这条拆解？源视频副本、关键帧和已导出的片段都会一起删掉。',
      shotAdded: '「{name}」已加入作品',
      shotsAdded: '已加入 {count} 个片段',
      takeAdded: '这条成片已加入作品',
      firstFrameAuto: '画面比例由首帧/尾帧决定',
      continueTake: '续拍',
      submitting: '提交中…',
      unsaved: '未保存',
      saved: '已保存',
      playingWork: '播放作品',
      playerHead: '成片',
      stopPlay: '停止播放',
      frameEmptyTitle: '这一版还没有成片',
      frameEmptyHint: '写好脚本，点「生成视频」；成片会挂在这个片段下。',
      frameBusyTitle: '正在生成成片',
      frameBusyHint: '生成完成后会挂到这个片段下。',
      takesLabel: '版本',
      takeShort: 'v',
      deleteTake: '删除这一版',
      deleteTakeConfirm: '删除「{name}」？它的 mp4 文件、末帧缓存、历史记录和作品里的引用会一起删掉，不能恢复。',
      takeDeleted: '版本已删除',
      stripLabel: '片段轨道',
      addClip: '添加片段',
      addClipLabel: '新片段从哪来',
      addBlank: '空白片段',
      addBlankHint: '从一个空片段开始，先写脚本再生成',
      addFromReferenceHint: '导入一条视频，按镜头拆成多个片段',
      addFromLibraryHint: '把已经生成过的成片收进作品',
      addFromReference: '从参考视频拆解',
      addFromLibrary: '从成片库挑一条',
      workEmptyTitle: '这个作品还没有片段',
      workEmptyHint: '一个作品由多个片段组成。先加一个空白片段写脚本，或把一条参考视频拆成多个片段。',
      newWork: '新建作品',
      workTitlePlaceholder: '未命名作品',
      workMenu: '作品菜单',
      switchWork: '切换作品',
      deleteWork: '删除这个作品',
      worksTitle: '作品列表',
      worksSummary: '共 {count} 个作品',
      backToWorkbench: '返回工作台',
      openWork: '打开作品',
      renameWork: '重命名',
      workRenamed: '作品已重命名',
      currentWork: '当前',
      worksEmptyTitle: '还没有作品',
      worksEmptyHint: '新建一个作品，把片段和成片收进来。',
      worksLimit: '最多 {count} 个作品',
      saveWork: '保存作品',
      savingWork: '保存中…',
      saveClip: '保存片段',
      savingClip: '保存中…',
      saveClipHint: '立即保存这一格的标题、脚本与首帧选择',
      saveHint: '保存作品标题与片段改动（⌘S / Ctrl+S）',
      workSaved: '作品已保存',
      clipSaved: '片段已保存',
      justNow: '刚刚',
      agoMinute: '{count} 分钟前',
      agoHour: '{count} 小时前',
      agoDay: '{count} 天前',
      playWork: '播放作品',
      exportPending: '还有片段没有成片',
      exportHint: '按片段顺序拼成一条成片（本地 ffmpeg）',
      exporting: '导出中…',
      exportWork: '导出成片',
      reExport: '重新导出',
      exportedAt: '已导出 {time}',
      exportStale: '导出后有改动，可重新导出',
      clipCount: '片段',
      readyCount: '成片',
      breakdownRunning: '拆解中',
      inspectorLabel: '片段编辑',
      dragHint: '拖动排序',
      dragKeys: 'Alt + ←/→',
      dragHintTitle: '按住片段拖到新位置，松手落盘；拖动中按 Esc 取消。触屏上要先按住约 0.4 秒再拖，否则算滑轨道。片段聚焦时按 Alt + ←/→ 也能挪一位。',
      clipMoved: '已移到第 {index} 位',
      removeClip: '删除片段',
      libraryTitle: '成片库',
      libraryHint: '每一版成片都在这里；挑一条可以成为作品里的片段。',
      libraryEmpty: '还没有成片。生成后的视频会出现在这里。',
      mergeTake: '拼接成片',
      inWork: '已在作品',
      referenceTitle: '参考视频 → 片段',
      referenceHint: '按镜头切成 N 段，每段带关键帧、标题、脚本和台词。',
      importing: '上传中…',
      needVideo: '至少要选一个视频文件',
      needRealVideo: '还要再选一个视频文件：音轨和字幕只能配着视频一起导入。',
      unknownFile: '不认识这个文件：{name}',
      fileTooLarge: '{name} 超过 {size} MB',
      uploadingFile: '上传 {index}/{count} · {name}',
      composeLabel: '正在合成音视频…',
      multiFileHint: '视频分段、独立音轨、字幕（SRT / VTT / ASS）可一起选',
      overviewLabel: '整体分析',
      overviewHint: '逐段之后再通读一遍镜头表，写整体结构与每段作用（多一次文本请求）',
      overviewTitle: '整体分析',
      stageCompose: '合成音视频',
      stageOverview: '整体分析',
      srcVideo: '视频',
      srcAudio: '音频',
      srcSubtitle: '字幕',
      transcriptCount: '{count} 句台词',
      speechOnly: '有声音（未转写）',
      transcriptLocal: '本机转写',
      transcriptSubtitle: '字幕',
      lineLabel: '台词',
      draftStatus: '准备中',
      draftHint: '文件还在上传，或上传没有完成。中断的记录删掉重导即可。',
      importVideo: '导入视频',
      segments: '分段',
      analyzeLabel: '让模型写标题和脚本',
      briefLabel: '创作方向（可选）',
      briefPlaceholder: '例如：古风武侠、冷色调赛博朋克',
      analyzeHint: '标题和脚本由视觉模型按关键帧写，切点、抽帧在本机完成。',
      maxSize: '单文件最大 {size} MB',
      noTranscriptHint: '有声音，但没给字幕、也没配置转写命令：这次拆不出台词。',
      earlierImport: '上次拆解',
      unaddedShots: '{count} 段未加入',
    }

    const DICT_EN = {
      versionLabel: 'Version',
      title: 'Cutroom',
      promptLabel: 'Script',
      titleLabel: 'Title',
      sectionScript: 'Title & script',
      sectionParams: 'Frame & settings',
      sectionModel: 'Model & cost',
      editorTabsLabel: 'Clip editor sections',
      tabScript: 'Script',
      tabParams: 'Frame',
      tabModel: 'Model',
      tabRatioAuto: 'auto',
      noModelInfo: 'No model info for this provider',
      scriptExpand: 'Expand',
      scriptExpandHint: 'Open the script in a large editor',
      scriptZoomTitle: 'Script · Large editor',
      scriptZoomDone: 'Done',
      scriptZoomHint: 'Just the script here — changes save with the clip.',
      titleFieldPlaceholder: 'Title, e.g. Shot 1 — rainy night',
      retry: 'Retry',
      promptPlaceholder: 'e.g. A detective walks through rain-soaked neon streets in low-angle tracking shot, cinematic. Multi-shot: "Shot 1 wide chase across the grassland, shot 2 ground-level tracking of hooves"',
      providerLabel: 'Provider',
      durationLabel: 'Duration',
      ratioLabel: 'Aspect',
      resolutionLabel: 'Resolution',
      modelLabel: 'Model',
      estimateInline: 'Est.',
      estimateShort: 'approx.',
      perSecond: '/s',
      priceTable: 'Price list',
      priceTableModel: 'Model',
      priceTableResolution: 'Resolution',
      priceTablePrice: 'Unit price (per second)',
      priceAsOf: 'Official pricing',
      priceNoteCny: 'Unit prices come from the provider’s official pricing and are estimated as the selected resolution price × duration. Only output duration is billed: a first-frame image costs nothing extra. Promotions, regions, and plan discounts are excluded; actual charges follow the provider invoice.',
      priceNoteUsd: 'Unit prices come from the provider’s official pricing; Bailian is priced in USD and the CNY figure converts at the configured rate. Estimates use the selected resolution × duration and bill only output duration: a first-frame image costs nothing extra. When wan3.0-video-prime is downgraded, the provider bills the standard model. Promotions, regions, and plan discounts are excluded; actual charges follow the provider invoice.',
      priceUnavailable: 'price unknown',
      switchProvider: 'Switch provider',
      modelAdjusted: 'Adjusted for the chosen model: {duration}s · {resolution}',
      modelH3: 'H3 flagship',
      modelH3Highspeed: 'H3 highspeed',
      modelH3Lite: 'H3 lite',
      modelH3Max: 'H3 max',
      modelWan30: 'Wan 3.0',
      modelWan30Prime: 'Wan 3.0 Prime',
      modelWan27: 'Wan 2.7',
      generate: 'Generate video',
      loading: 'Loading panel state…',
      fillKey: 'Add key',
      statusRunning: 'Generating',
      statusDownloading: 'Downloading',
      statusSucceeded: 'Done',
      statusFailed: 'Failed',
      copyPath: 'Copy path',
      download: 'Download',
      copied: 'Path copied',
      copyFailed: 'Copy failed; select the path manually',
      mergeBadge: 'Merged',
      continuePlaceholder: 'Describe the continuation, e.g. keep walking and pan right slowly',
      ratioAuto: 'Adaptive (follows first/last frame)',
      keyframeLabel: 'First frame',
      keyframeUploading: 'Uploading…',
      keyframeChange: 'Replace keyframe',
      keyframeType: 'Only JPEG / PNG / WebP images are supported',
      keyframeTooLarge: 'Image must be 15 MB or smaller',
      keyframeUploaded: 'Keyframe saved',
      firstFrameTag: 'First frame',
      firstFrameSwitched: 'Switched to MiniMax for first-frame generation',
      firstFrameCleared: 'First frame cleared',
      lastFrameLabel: 'Last frame (ending)',
      lastFrameUploaded: 'Last frame saved',
      lastFrameTag: 'Last frame',
      lastFrameSwitched: 'Switched to MiniMax for last-frame generation',
      lastFrameCleared: 'Last frame cleared',
      framesClearedByProvider: 'First and last frames cleared: only MiniMax supports image-driven clips',
      castLabel: 'Cast',
      castManageTitle: 'Cast',
      castTitle: 'Cast',
      castSubtitle: 'Shared by every clip in this work. Reference photos are sent with each generation to keep the character looking the same.',
      castFormSubtitle: '1–3 reference photos; the appearance note is optional but recommended.',
      castEmptyTitle: 'Lock the look first',
      castEmpty: 'Name the character, describe their look, and add 1–3 reference photos. Every clip will reuse the same face.',
      castAdd: 'Add character',
      castEdit: 'Edit',
      castDelete: 'Delete',
      castApplyAll: 'Apply to all clips',
      castApplyHint: 'Adds only characters marked “In every clip” to all clips. Clips where you manually turned a character off will get it back.',
      castApplied: 'Cast applied to all clips',
      castAppliedNoChange: 'Every clip already has the cast',
      castSeries: 'In every clip',
      castPerClip: 'Per clip',
      castSeriesHint: 'Adds this character to every current clip; new clips will include it automatically.',
      castSeriesOffHint: 'New clips will no longer include this character; existing selections stay.',
      castName: 'Name',
      castNamePlaceholder: 'e.g. Xiao Li',
      castDesc: 'Appearance',
      castDescPlaceholder: 'Age, face, hair, build, signature outfit… look only, no plot or actions',
      castDescHint: 'Describe stable identity only; actions, expressions and camera go in the clip script.',
      castNoDesc: 'No appearance note yet',
      castRefs: 'Reference photos',
      castRefsHint: '1–3 photos. Use a clear front face plus a half- or full-body shot of the same person; avoid collages.',
      castAddRefs: 'Add photos',
      castRefLimit: 'Up to 3 reference photos per character.',
      castRefMin: 'A character needs at least one reference photo.',
      castNameRequired: 'Give the character a name first.',
      castSaving: 'Saving…',
      castSave: 'Save character',
      castCreate: 'Create character',
      castCancel: 'Cancel',
      castBack: 'Back to cast',
      castEditTitle: 'Edit character',
      castNewTitle: 'New character',
      castAdded: 'Added character “{name}”',
      castSaved: 'Saved character “{name}”',
      castDeleted: 'Deleted character “{name}”',
      castDeleteConfirm: 'Delete “{name}”? Reference photos are removed too; finished takes stay, and clips stop using the character.',
      castImageFailed: 'Could not read that image; try another.',
      castImageTooLarge: 'Each image must be 30 MB or smaller.',
      castImageBusy: 'Preparing image…',
      castClipTitle: 'In this clip',
      castClipNone: 'No characters in this clip',
      castClipHint: 'Manage the work-wide cast at the top; choose who appears in this clip here.',
      castManage: 'Manage cast',
      castUpdateClip: 'Cast for this clip updated',
      castModeLabel: 'Generation mode',
      castModeReference: 'Character reference',
      castModeFrames: 'First/last frame',
      castModeReferenceHint: 'Keeps characters consistent; saved frames stay but are not sent for this clip.',
      castModeFramesHint: 'Locks the start and end frames; character references are not sent for this clip.',
      castModeAutoHint: 'Generates with character references.',
      castModelUnsupported: 'This model does not support character references; switch to a MiniMax H3 model or Wanxiang 3.0.',
      castTooManyRefs: 'Too many reference photos for this clip: {count}; {model} accepts at most {limit}.',
      castMissingRefs: '“{name}” has no reference photo; add one in the cast panel.',
      castWillSend: 'This generation attaches {characters} character(s) and {images} reference photo(s).',
      castUsedIn: 'Used in {count} clips',
      castPrimary: 'Primary',
      castRemove: 'Remove',
      castRemoveRef: 'Remove this reference photo',
      castModeNotice: 'Switched to character references; saved frames are kept but not sent.',
      frameModeNotice: 'Switched to first/last frames; character references are not sent for this clip.',
      galleryTitle: 'Library',
      galleryManageTitle: 'Image library',
      galleryManageHint: 'Upload and delete images here (one at a time or in bulk). To use one, pick it from the First frame / Last frame field in the clip editor.',
      galleryPickFirstHint: 'Click an image to make it the first frame of the current clip. Upload and delete are here too.',
      galleryPickLastHint: 'Click an image to make it the last frame of the current clip. Upload and delete are here too.',
      galleryUpload: 'Upload image',
      galleryUploaded: 'Image added to the library',
      galleryEmpty: 'The library is empty. Use “Upload image” to add the first one.',
      galleryTotal: '{count} images',
      chooseFrame: 'Choose…',
      pickFirstFrame: 'Choose first frame',
      pickLastFrame: 'Choose last frame',
      frameClear: 'Clear',
      deleteKeyframe: 'Delete from library',
      deleteKeyframeConfirm: 'Delete “{name}” from the library? First/last-frame references to it will be cleared; existing takes are kept.',
      keyframeDeleted: 'Removed from library',
      bulkDeleteKeyframes: 'Bulk delete library images ({count})',
      bulkSelectedCount: '{count} selected',
      bulkSelectAll: 'Select all',
      bulkClearSelection: 'Clear selection',
      bulkDeleteSelected: 'Delete selected ({count})',
      bulkExitMode: 'Exit bulk mode',
      bulkDeleteConfirm: 'Delete the selected {count} images from the library? First/last-frame references to them will be cleared; existing takes are kept.',
      bulkSelectKeyframe: 'Select this image',
      keyframesDeleted: 'Removed {count} images from the library',
      keyframesDeletedPartial: 'Removed {count}; {failed} could not be removed',
      keyTitle: 'API key',
      keyConfigured: 'Key configured',
      keyMissing: 'No API key',
      keyInputPlaceholder: 'Paste the API key (stored in the local credential store only)',
      save: 'Save',
      saving: 'Saving…',
      clear: 'Remove saved key',
      keyHint: 'The key is stored through the DSH credential store (~/.dsh/.credentials.yaml, readable by you only). You can also put MINIMAX_API_KEY / DASHSCOPE_API_KEY in ~/.dsh/.env.',
      cancel: 'Cancel',
      closeDialog: 'Close dialog',
      needKeyTitle: 'Add an API key first',
      needKeyHint: 'Generation needs a provider key. Use the top-right key chip, or put it in ~/.dsh/.env.',
      unknownReason: 'unknown error',
      durationUnit: 'Duration (s)',
      loadFailed: 'Could not load the panel state',
      needRestartTitle: 'The panel is newer than the Host',
      needRestartHint: 'This change updated both the panel and the Host. Restart DSH, then reopen this panel to see works and clips.',
      apiNotReady: 'The plugin API is not responding. If you just updated the plugin, restart DSH or reload dsh-cutroom and try again.',
      httpFailed: 'Request failed',
      providerMinimax: 'MiniMax',
      providerDashscope: 'Alibaba Cloud Bailian',
      providerLocal: 'Local merge',
      seconds: 's',
      footerLimit: 'Duration, aspect, and resolution follow what the selected model supports.',
      errorPrefix: 'Error: ',
      clearDone: 'Removed the locally saved key',
      requestFailed: 'Request failed',
      clipDraft: 'Draft',
      clipUntitled: 'Untitled clip',
      clipN: 'Clip {index}',
      shotUntitled: 'Shot {index}',
      shotFailed: 'Analysis failed: ',
      shotNoScript: 'No script for this shot yet',
      adding: 'Adding…',
      addToWork: 'Add to work',
      exportShot: 'Download shot',
      stageDetect: 'Detecting cuts',
      stageFrames: 'Extracting keyframes',
      stageAnalyze: 'Writing titles and scripts',
      stageTranscribe: 'Transcribing dialogue',
      segmentsCount: '{count} shots',
      splitOnly: 'split only',
      addAllShots: 'Add all',
      retrying: 'Retrying…',
      delete: 'Delete',
      analysisModel: 'Analysis model',
      splitHint: 'Split and extract keyframes only — no model call, no tokens.',
      analysisFailed: 'Frame analysis did not finish: {error}',
      generateDone: 'Finished — the clip has a new take',
      removeClipConfirm: 'Remove “{name}”? Its takes stay in the library.',
      clipRemoved: 'Clip removed',
      workCreated: 'Created a new work',
      deleteWorkConfirm: 'Delete work “{name}”? Video files are kept.',
      workUntitled: 'Untitled work',
      workDeleted: 'Work deleted',
      playEmpty: 'No takes to play yet',
      playSkip: 'Clip {index} has no take and will be skipped',
      playDone: 'Finished playing the work',
      exportNeedTakes: '{count} clips have no take; finish them before exporting',
      exportSingle: 'Downloaded the only take',
      exportDone: 'Exported — find it in the library',
      importFailed: 'Import failed',
      importStarted: 'Breakdown started; shots will appear here',
      deleteBreakdownConfirm: 'Delete this breakdown? The imported copy, keyframes, and exported clips are removed with it.',
      shotAdded: '“{name}” added to the work',
      shotsAdded: 'Added {count} clips',
      takeAdded: 'Take added to the work',
      firstFrameAuto: 'The first or last frame sets the aspect ratio',
      continueTake: 'Continue',
      submitting: 'Submitting…',
      unsaved: 'Unsaved',
      saved: 'Saved',
      playingWork: 'Playing work',
      playerHead: 'Take',
      stopPlay: 'Stop',
      frameEmptyTitle: 'No take yet',
      frameEmptyHint: 'Write the script, then Generate video — the take lands on this clip.',
      frameBusyTitle: 'Generating the take',
      frameBusyHint: 'It lands on this clip when it is ready.',
      takesLabel: 'Takes',
      takeShort: 'v',
      deleteTake: 'Delete this version',
      deleteTakeConfirm: 'Delete “{name}”? Its MP4, cached last frame, history entry and references in works are removed too. This cannot be undone.',
      takeDeleted: 'Version deleted',
      stripLabel: 'Clip strip',
      addClip: 'Add clip',
      addClipLabel: 'Where the new clip comes from',
      addBlank: 'Blank clip',
      addBlankHint: 'Start from an empty clip: write a script, then generate',
      addFromReferenceHint: 'Import a video and split it into clips by shot',
      addFromLibraryHint: 'Turn an existing take into a clip',
      addFromReference: 'From a reference video',
      addFromLibrary: 'From the take library',
      workEmptyTitle: 'This work has no clips yet',
      workEmptyHint: 'A work is made of clips. Add a blank clip and write a script, or split a reference video into several clips.',
      newWork: 'New work',
      workTitlePlaceholder: 'Untitled work',
      workMenu: 'Work menu',
      switchWork: 'Switch work',
      deleteWork: 'Delete this work',
      worksTitle: 'All works',
      worksSummary: '{count} in total',
      backToWorkbench: 'Back to the studio',
      openWork: 'Open work',
      renameWork: 'Rename',
      workRenamed: 'Work renamed',
      currentWork: 'Current',
      worksEmptyTitle: 'No works yet',
      worksEmptyHint: 'Create a work to collect clips and takes.',
      worksLimit: 'Up to {count} works',
      saveWork: 'Save work',
      savingWork: 'Saving…',
      saveClip: 'Save clip',
      savingClip: 'Saving…',
      saveClipHint: 'Save this clip’s title, script and first-frame choice now',
      saveHint: 'Save the work title and clip edits (⌘S / Ctrl+S)',
      workSaved: 'Work saved',
      clipSaved: 'Clip saved',
      justNow: 'Just now',
      agoMinute: '{count} min ago',
      agoHour: '{count} h ago',
      agoDay: '{count} d ago',
      playWork: 'Play work',
      exportPending: 'Some clips have no take',
      exportHint: 'Join the takes in clip order with local ffmpeg',
      exporting: 'Exporting…',
      exportWork: 'Export',
      reExport: 'Export again',
      exportedAt: 'Exported {time}',
      exportStale: 'Changed since export — export again',
      clipCount: 'clips',
      readyCount: 'takes',
      breakdownRunning: 'Splitting',
      inspectorLabel: 'Clip editor',
      dragHint: 'Drag to reorder',
      dragKeys: 'Alt + ←/→',
      dragHintTitle: 'Drag a clip to a new slot and release to save; Esc cancels. On touch, hold for about 0.4 s first, otherwise the gesture scrolls the strip. With a clip focused, Alt + ←/→ moves it one slot.',
      clipMoved: 'Moved to position {index}',
      removeClip: 'Remove clip',
      libraryTitle: 'Take library',
      libraryHint: 'Every take lives here; pick one to use as a clip.',
      libraryEmpty: 'No takes yet. Finished videos appear here.',
      mergeTake: 'Joined film',
      inWork: 'In work',
      referenceTitle: 'Reference video → clips',
      referenceHint: 'Cut into N shots by camera cuts; each shot gets a keyframe, title, script, and dialogue.',
      importing: 'Uploading…',
      needVideo: 'Pick at least one video file',
      needRealVideo: 'Add a video file too: audio and subtitles are imported alongside a video.',
      unknownFile: 'Unsupported file: {name}',
      fileTooLarge: '{name} is larger than {size} MB',
      uploadingFile: 'Uploading {index}/{count} · {name}',
      composeLabel: 'Composing video and audio…',
      multiFileHint: 'Video parts, a separate audio track, and subtitles (SRT / VTT / ASS) can be picked together',
      overviewLabel: 'Whole-film pass',
      overviewHint: 'One extra text pass over the shot list for the overall structure and each shot’s role',
      overviewTitle: 'Overview',
      stageCompose: 'Composing',
      stageOverview: 'Reviewing the sequence',
      srcVideo: 'Video',
      srcAudio: 'Audio',
      srcSubtitle: 'Subtitle',
      transcriptCount: '{count} lines',
      speechOnly: 'Audio, not transcribed',
      transcriptLocal: 'Local ASR',
      transcriptSubtitle: 'Subtitle',
      lineLabel: 'Line',
      draftStatus: 'Preparing',
      draftHint: 'Files are still uploading, or the upload did not finish. Delete an interrupted record and import again.',
      importVideo: 'Import video',
      segments: 'Shots',
      analyzeLabel: 'Let the model write titles and scripts',
      briefLabel: 'Creative direction (optional)',
      briefPlaceholder: 'e.g. wuxia, cold-toned cyberpunk',
      analyzeHint: 'Titles and scripts come from the vision model; cuts and frames are made locally.',
      maxSize: 'Up to {size} MB per file',
      noTranscriptHint: 'Audio, but no subtitle and no transcribeCommand: this import has no dialogue.',
      earlierImport: 'Earlier import',
      unaddedShots: '{count} shots not added',
    }

    const CSS = `
.t2v-root{
  --t2v-line:var(--dsw-alias-border-l1);
  --t2v-line-2:var(--dsw-alias-border-l2);
  --t2v-line-3:var(--dsw-alias-border-l3);
  --t2v-surface:var(--dsw-alias-bg-layer-1);
  --t2v-surface-2:var(--dsw-alias-bg-layer-2);
  --t2v-text:var(--dsw-alias-label-primary);
  --t2v-muted:var(--dsw-alias-label-secondary);
  --t2v-faint:var(--dsw-alias-label-tertiary);
  --t2v-accent:var(--dsw-alias-brand-primary);
  --t2v-ok:var(--dsw-alias-state-success-primary);
  --t2v-warn:var(--dsw-alias-state-warn-primary);
  --t2v-hot:var(--dsw-alias-state-error-primary);
  --t2v-run:var(--dsw-alias-state-business-primary,var(--dsw-alias-state-success-primary));
  --t2v-stage:#0b0f17;
  position:relative;height:100%;min-height:0;overflow:auto;
  background:var(--dsw-alias-bg-base);color:var(--t2v-text);
  font-family:inherit;font-size:14px;line-height:1.6;
}
.t2v-root *{box-sizing:border-box}
.t2v-shell{max-width:1180px;margin:0 auto;padding:22px 28px 40px}
/* 顶栏只留「成片间」+ 版本 + Key：作品才是页面主体。 */
.t2v-brand{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:16px;min-height:30px}
.t2v-brand-id{display:flex;align-items:baseline;gap:8px;min-width:0}
.t2v-brand h1{margin:0;font-size:13px;font-weight:650;letter-spacing:.01em;color:var(--t2v-muted)}
.t2v-version{flex:0 0 auto;padding:1px 6px;border:1px solid var(--t2v-line);border-radius:5px;background:var(--t2v-surface-2);font-size:10.5px;font-weight:600;line-height:1.5;color:var(--t2v-faint);font-variant-numeric:tabular-nums;white-space:nowrap}
.t2v-chip{display:inline-flex;align-items:center;gap:7px;height:28px;padding:0 11px;border:1px solid var(--t2v-line);border-radius:999px;background:transparent;color:var(--t2v-muted);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}
.t2v-chip:hover{border-color:var(--t2v-line-2);color:var(--t2v-text)}
.t2v-chip[data-ok="1"]{color:color-mix(in srgb,var(--t2v-ok) 55%,var(--t2v-text))}
.t2v-chip[data-ok="2"]{color:var(--t2v-muted)}
.t2v-chip[data-ok="0"]{color:color-mix(in srgb,var(--t2v-warn) 70%,var(--t2v-text))}
.t2v-dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex:0 0 auto}

/* ── 作品头 ───────────────────────────────────────────── */
.t2v-work{display:flex;flex-direction:column;gap:10px;padding:16px 20px 17px;border:1px solid var(--t2v-line);border-radius:16px;background:var(--t2v-surface);box-shadow:0 1px 2px rgba(0,0,0,.025)}
.t2v-work-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.t2v-work-id{position:relative;display:flex;align-items:center;gap:2px;flex:0 1 auto;min-width:0}
.t2v-work-title{width:auto;min-width:10ch;max-width:min(58vw,560px);field-sizing:content;margin-left:-9px;padding:2px 9px;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--t2v-text);font:inherit;font-size:26px;font-weight:650;letter-spacing:-.022em;line-height:1.3;outline:none}
.t2v-work-title::placeholder{color:var(--t2v-faint)}
.t2v-work-title:hover{border-color:var(--t2v-line)}
.t2v-work-title:focus{border-color:var(--t2v-line-3);background:var(--t2v-surface-2)}
.t2v-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;flex:0 0 auto;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--t2v-muted);font:inherit;cursor:pointer}
.t2v-iconbtn:hover{background:var(--t2v-surface-2);color:var(--t2v-text);border-color:var(--t2v-line)}
.t2v-iconbtn:focus-visible,.t2v-btn:focus-visible,.t2v-chip:focus-visible,.t2v-clip:focus-visible,.t2v-work-title:focus-visible,.t2v-add-cell:focus-visible,.t2v-take:focus-visible,.t2v-take-drop:focus-visible{outline:2px solid color-mix(in srgb,var(--t2v-accent) 62%,transparent);outline-offset:2px}
.t2v-iconbtn svg{display:block}
.t2v-work-actions{display:flex;align-items:center;gap:8px;margin-left:auto}
.t2v-work-meta{display:flex;align-items:center;gap:4px 12px;flex-wrap:wrap;font-size:11.5px;color:var(--t2v-muted);font-variant-numeric:tabular-nums}
.t2v-work-meta b{color:var(--t2v-text);font-weight:600}
.t2v-work-meta .t2v-sep{color:var(--t2v-faint)}
.t2v-work-bar{display:flex;gap:2px;height:4px;border-radius:2px;overflow:hidden;background:var(--t2v-surface-2)}
.t2v-work-bar button{height:100%;min-width:3px;padding:0;border:0;background:var(--t2v-faint);cursor:pointer;opacity:.55}
.t2v-work-bar button:hover{opacity:1}
.t2v-work-bar button[data-on="1"]{opacity:1;background:var(--t2v-text)}
.t2v-work-bar button[data-take="1"]{background:var(--t2v-accent);opacity:.85}
.t2v-work-bar button[data-take="1"][data-on="1"]{opacity:1}
.t2v-work-bar button[data-run="1"]{background:var(--t2v-run);opacity:1}
.t2v-work-bar button[data-fail="1"]{background:var(--t2v-hot);opacity:.9}

/* 顶栏右侧：作品入口 + Key 状态 */
.t2v-brand-tools{display:flex;align-items:center;gap:8px;flex:0 0 auto}
.t2v-navbtn[data-on="1"]{border-color:color-mix(in srgb,var(--t2v-accent) 45%,var(--t2v-line));color:var(--t2v-text)}
.t2v-navcount{min-width:18px;height:17px;padding:0 5px;border:1px solid var(--t2v-line-2);border-radius:999px;background:var(--t2v-surface-2);color:var(--t2v-muted);font-size:10px;font-weight:650;line-height:15px;text-align:center;font-variant-numeric:tabular-nums}

/* 顶栏「保存作品」：左边是状态，右边是按钮 */
.t2v-save{display:flex;align-items:center;gap:8px}
.t2v-btn-save[data-dirty="1"]{border-color:color-mix(in srgb,var(--t2v-accent) 52%,var(--t2v-line));color:var(--t2v-text)}
.t2v-btn-save[data-dirty="1"] svg{color:var(--t2v-accent)}
.t2v-save-state{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;white-space:nowrap}
.t2v-save-state[data-tone="warn"]{color:color-mix(in srgb,var(--t2v-warn) 72%,var(--t2v-text))}
.t2v-save-state[data-tone="warn"]::before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor}

/* ── 片段轨道 ─────────────────────────────────────────── */
.t2v-strip{display:flex;gap:3px;align-items:stretch;overflow-x:auto;padding:8px 0 4px;scrollbar-width:thin}
.t2v-strip[data-drag="1"]{cursor:grabbing;touch-action:none;-webkit-user-select:none;user-select:none}
.t2v-clip{position:relative;flex:0 0 150px;display:flex;flex-direction:column;gap:5px;padding:5px;border:1px solid transparent;border-radius:11px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:grab;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.t2v-clip:hover{background:var(--t2v-surface-2)}
.t2v-clip[data-on="1"]{border-color:var(--t2v-line-2);background:var(--t2v-surface-2)}
.t2v-clip[data-drag="1"]{z-index:2;border-color:color-mix(in srgb,var(--t2v-accent) 60%,var(--t2v-line-2));background:var(--t2v-surface-2);box-shadow:0 12px 26px -14px rgba(0,0,0,.5),0 2px 6px rgba(0,0,0,.1);cursor:grabbing}
.t2v-strip[data-drag="1"] .t2v-clip{transition:opacity .12s ease}
.t2v-strip[data-drag="1"] .t2v-clip:not([data-drag="1"]){opacity:.6}
.t2v-clip-thumb{position:relative;display:block;aspect-ratio:16/9;border-radius:7px;overflow:hidden;background:var(--t2v-stage);border:1px solid var(--t2v-line)}
.t2v-clip-thumb img,.t2v-clip-thumb video{display:block;width:100%;height:100%;object-fit:cover}
.t2v-clip-thumb[data-empty="1"]{display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--t2v-surface-2) 88%,transparent);border-style:dashed;border-color:var(--t2v-line-2);color:var(--t2v-faint)}
.t2v-clip-index{position:absolute;top:5px;left:5px;min-width:17px;height:17px;padding:0 4px;border-radius:5px;background:rgba(8,11,17,.72);color:#fff;font-size:10px;font-weight:650;line-height:17px;text-align:center;font-variant-numeric:tabular-nums}
.t2v-clip[data-on="1"] .t2v-clip-index{background:var(--t2v-accent);color:var(--dsw-alias-label-primary-inverted)}
.t2v-clip-run{position:absolute;right:5px;top:5px;width:17px;height:17px;border-radius:50%;background:rgba(8,11,17,.72);display:flex;align-items:center;justify-content:center;color:#fff}
.t2v-clip-run i{width:7px;height:7px;border-radius:50%;background:currentColor;animation:t2v-pulse 1.1s ease-in-out infinite}
.t2v-clip-title{display:block;font-size:11.5px;font-weight:600;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.t2v-clip-title[data-empty="1"]{color:var(--t2v-muted);font-weight:500}
.t2v-clip-meta{display:flex;align-items:center;gap:5px;font-size:10px;line-height:1.4;color:var(--t2v-muted);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden}
.t2v-clip-meta i{width:5px;height:5px;border-radius:50%;background:currentColor;flex:0 0 auto}
.t2v-clip-meta[data-tone="ok"] i{color:var(--t2v-ok)}
.t2v-clip-meta[data-tone="run"] i{color:var(--t2v-run)}
.t2v-clip-meta[data-tone="fail"] i{color:var(--t2v-hot)}
.t2v-clip-meta[data-tone="draft"]{color:var(--t2v-faint)}
.t2v-add-cell{flex:0 0 134px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;margin:5px 0;min-height:96px;padding:8px;border:1px dashed var(--t2v-line-2);border-radius:11px;background:transparent;color:var(--t2v-muted);font:inherit;font-size:11.5px;cursor:pointer}
.t2v-add-cell:hover{border-color:var(--t2v-line-3);background:var(--t2v-surface-2);color:var(--t2v-text)}
.t2v-add-cell svg{opacity:.7}

/* ── 片段检查器 ───────────────────────────────────────── */
.t2v-inspector{margin-top:14px;padding:16px 20px 20px;border:1px solid var(--t2v-line);border-radius:16px;background:var(--t2v-surface);box-shadow:0 1px 2px rgba(0,0,0,.025)}
.t2v-inspector-head{display:flex;align-items:center;gap:10px;margin-bottom:15px;padding-bottom:11px;min-height:30px;border-bottom:1px solid var(--t2v-line)}
.t2v-kicker{display:inline-flex;align-items:center;height:22px;padding:0 8px;border:1px solid var(--t2v-line);border-radius:999px;background:var(--t2v-surface-2);font-size:10.5px;font-weight:600;letter-spacing:.03em;color:var(--t2v-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
/* 分区骨架：作品头 / 片段轨道 / 片段编辑三块卡片；编辑区内部再按块分区。 */
.t2v-rail{margin-top:14px;padding:13px 16px 9px;border:1px solid var(--t2v-line);border-radius:16px;background:var(--t2v-surface);box-shadow:0 1px 2px rgba(0,0,0,.025)}
.t2v-section-head{display:flex;align-items:center;gap:8px;min-height:20px}
.t2v-section-title{display:inline-flex;align-items:center;gap:6px;margin:0;font-size:12px;font-weight:650;letter-spacing:.05em;line-height:1.25;color:var(--t2v-text);white-space:nowrap}
.t2v-section-title::before{content:'';flex:0 0 auto;width:3px;height:12px;border-radius:2px;background:var(--t2v-accent);opacity:.9}
.t2v-section-count{font-size:10.5px;color:var(--t2v-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.t2v-section-rule{flex:1 1 auto;height:1px;background:var(--t2v-line);opacity:.8}
.t2v-block{display:flex;flex-direction:column;gap:8px;min-width:0}
.t2v-block + .t2v-block{margin-top:16px;padding-top:14px;border-top:1px solid var(--t2v-line)}
.t2v-block-head{display:flex;align-items:center;gap:8px}
.t2v-block-title{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:650;letter-spacing:.03em;line-height:1.3;color:var(--t2v-muted);white-space:nowrap}
.t2v-block-title::before{content:'';flex:0 0 auto;width:3px;height:10px;border-radius:2px;background:var(--t2v-accent);opacity:.55}
.t2v-block-rule{flex:1 1 auto;height:1px;background:var(--t2v-line);opacity:.7}
.t2v-drag-hint{display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--t2v-muted);white-space:nowrap}
.t2v-drag-keys{color:var(--t2v-faint);font-variant-numeric:tabular-nums}
.t2v-inspector-tools{display:flex;align-items:center;gap:2px;margin-left:auto}
.t2v-inspector-grid{display:grid;grid-template-columns:minmax(0,1.06fr) minmax(0,1fr);gap:0;align-items:start}
.t2v-editor{padding-right:24px;border-right:1px solid var(--t2v-line);min-width:0}
.t2v-player{padding-left:24px;min-width:0}
.t2v-titlefield{display:block;width:100%;height:34px;margin-bottom:0;padding:0 11px;border:1px solid var(--t2v-line);border-radius:9px;background:var(--t2v-surface-2);color:var(--t2v-text);font:inherit;font-size:14px;font-weight:600;outline:none}
.t2v-titlefield::placeholder{color:var(--t2v-faint);font-weight:400}
.t2v-titlefield:focus{border-color:color-mix(in srgb,var(--t2v-accent) 55%,var(--t2v-line));box-shadow:0 0 0 2px color-mix(in srgb,var(--t2v-accent) 13%,transparent)}
.t2v-textarea{display:block;width:100%;min-height:168px;resize:vertical;padding:11px 12px;border:1px solid var(--t2v-line);border-radius:10px;background:var(--t2v-surface-2);color:var(--t2v-text);font:inherit;font-size:13px;line-height:1.75;outline:none}
.t2v-textarea::placeholder{color:var(--t2v-faint)}
.t2v-textarea:focus{border-color:color-mix(in srgb,var(--t2v-accent) 55%,var(--t2v-line));box-shadow:0 0 0 2px color-mix(in srgb,var(--t2v-accent) 13%,transparent)}
.t2v-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 14px;margin-top:0}
.t2v-fields .t2v-select,.t2v-fields .t2v-static{width:100%;min-width:0}
.t2v-frames{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px;margin-top:0}
.t2v-frames .t2v-frame-btn{flex:1 1 auto;min-width:0;max-width:none}
.t2v-field{display:flex;flex-direction:column;gap:3px;min-width:0}
.t2v-field label{font-size:10.5px;color:var(--t2v-muted)}
.t2v-select{height:30px;min-width:86px;padding:0 8px;border:1px solid var(--t2v-line);border-radius:8px;background:var(--t2v-surface-2);color:var(--t2v-text);font:inherit;font-size:12px;outline:none;cursor:pointer}
.t2v-select:focus{border-color:color-mix(in srgb,var(--t2v-accent) 55%,var(--t2v-line))}
.t2v-static{display:inline-flex;align-items:center;height:30px;padding:0 9px;border:1px solid var(--t2v-line);border-radius:8px;background:transparent;color:var(--t2v-muted);font-size:12px;white-space:nowrap}
.t2v-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 13px;border:1px solid var(--t2v-line);border-radius:8px;background:var(--t2v-surface-2);color:var(--t2v-text);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap}
.t2v-btn:hover{border-color:var(--t2v-line-3)}
.t2v-btn:disabled{opacity:.55;cursor:default}
.t2v-btn-primary{height:34px;padding:0 18px;border-color:transparent;background:var(--t2v-accent);color:var(--dsw-alias-label-primary-inverted);font-weight:600;font-size:13px}
.t2v-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.t2v-btn-primary:disabled{background:color-mix(in srgb,var(--t2v-accent) 8%,var(--t2v-surface-2));color:var(--t2v-muted);border-color:var(--t2v-line)}
.t2v-btn-danger{color:var(--t2v-hot);border-color:color-mix(in srgb,var(--t2v-hot) 32%,var(--t2v-line))}
.t2v-btn-danger:hover:not(:disabled){border-color:color-mix(in srgb,var(--t2v-hot) 58%,var(--t2v-line));background:color-mix(in srgb,var(--t2v-hot) 8%,transparent)}
.t2v-hint{font-size:10.5px;line-height:1.55;color:var(--t2v-muted)}
.t2v-actions{display:flex;align-items:center;gap:10px;margin-top:16px;padding-top:14px;border-top:1px solid var(--t2v-line);flex-wrap:wrap}
.t2v-actions .t2v-hint{margin-left:auto;text-align:right;font-variant-numeric:tabular-nums}
.t2v-bad{margin-top:12px;padding:9px 11px;border:1px solid color-mix(in srgb,var(--t2v-hot) 38%,var(--t2v-line));border-radius:9px;background:color-mix(in srgb,var(--t2v-hot) 7%,transparent);color:var(--t2v-hot);font-size:11.5px;line-height:1.6;white-space:pre-wrap}
.t2v-warnbox{margin-top:12px;padding:9px 11px;border:1px solid color-mix(in srgb,var(--t2v-warn) 36%,var(--t2v-line));border-radius:9px;background:color-mix(in srgb,var(--t2v-warn) 7%,transparent);font-size:11.5px;line-height:1.6}
.t2v-warnbox b{display:block;color:var(--t2v-warn);margin-bottom:2px}
.t2v-warn-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:8px}

/* 首帧 / 尾帧：工作台只留一个紧凑的选图入口；上传、删除、批量删除都搬到图库弹框。 */
.t2v-frame-pick{display:flex;align-items:center;gap:6px;min-width:0}
.t2v-frame-btn{display:inline-flex;align-items:center;gap:5px;height:30px;min-width:78px;max-width:180px;padding:0 9px 0 5px;border:1px solid var(--t2v-line);border-radius:8px;background:var(--t2v-surface-2);color:var(--t2v-text);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.t2v-frame-btn:hover{border-color:var(--t2v-line-3)}
.t2v-frame-btn:focus-visible{outline:2px solid color-mix(in srgb,var(--t2v-accent) 60%,transparent);outline-offset:1px}
.t2v-frame-btn[data-on="1"]{border-color:var(--t2v-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--t2v-accent) 16%,transparent)}
.t2v-frame-btn img{display:block;flex:0 0 auto;width:22px;height:22px;border-radius:5px;object-fit:cover;background:var(--t2v-stage)}
.t2v-frame-btn>svg{color:var(--t2v-muted)}
.t2v-frame-btn-label{min-width:0;overflow:hidden;text-overflow:ellipsis}
.t2v-frame-clear{padding:0;border:0;background:transparent;color:var(--t2v-muted);font:inherit;font-size:11px;line-height:1;cursor:pointer;white-space:nowrap}
.t2v-frame-clear:hover{color:var(--t2v-hot);text-decoration:underline;text-underline-offset:2px}
.t2v-frame-clear:focus-visible{outline:2px solid color-mix(in srgb,var(--t2v-accent) 60%,transparent);outline-offset:2px;border-radius:3px}
.t2v-thumb-fallback{display:flex;align-items:center;justify-content:center;width:100%;height:100%;background:var(--t2v-surface-2);color:var(--t2v-faint)}
.t2v-kf-preview{position:fixed;z-index:1300;width:260px;max-width:calc(100vw - 16px);padding:5px;border:1px solid var(--t2v-line-2);border-radius:10px;background:var(--t2v-surface);box-shadow:0 24px 54px -18px rgba(0,0,0,.55),0 3px 10px rgba(0,0,0,.12);pointer-events:none}
.t2v-kf-preview img{display:block;width:auto;height:auto;max-width:100%;max-height:min(52vh,360px);margin:0 auto;border-radius:6px;background:var(--t2v-stage)}
.t2v-kf-preview-meta{padding:5px 4px 2px;font-size:10.5px;line-height:1.4;color:var(--t2v-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}

/* 图库弹框：统一的图片管理入口（上传 / 单张删除 / 批量删除） */
.t2v-gallery-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.t2v-gallery-total{font-size:11px;color:var(--t2v-muted);font-variant-numeric:tabular-nums}
.t2v-gallery-empty{padding:38px 16px;border:1px dashed var(--t2v-line-2);border-radius:12px;background:var(--t2v-surface-2);color:var(--t2v-muted);font-size:12px;text-align:center}
.t2v-gallery-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:10px;max-height:min(52vh,440px);overflow-y:auto;padding:2px 2px 2px 0}
.t2v-gallery-card{position:relative;display:flex;flex-direction:column;gap:3px;min-width:0}
.t2v-gallery-thumb{position:relative;display:block;width:100%;padding:0;border:1px solid var(--t2v-line);border-radius:9px;overflow:hidden;aspect-ratio:4/3;background:var(--t2v-stage)}
.t2v-gallery-thumb img{display:block;width:100%;height:100%;object-fit:cover}
button.t2v-gallery-thumb{cursor:pointer}
button.t2v-gallery-thumb:hover,.t2v-gallery-card:hover .t2v-gallery-thumb{border-color:var(--t2v-line-3)}
.t2v-gallery-thumb:focus-visible{outline:2px solid color-mix(in srgb,var(--t2v-accent) 62%,transparent);outline-offset:1px}
.t2v-gallery-thumb[data-on="1"]{border-color:var(--t2v-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--t2v-accent) 24%,transparent)}
.t2v-gallery-thumb[aria-pressed="true"]::after{content:'✓';position:absolute;z-index:1;top:5px;left:5px;display:block;width:19px;height:19px;border-radius:6px;background:var(--t2v-accent);color:#fff;font-size:12px;font-weight:700;line-height:19px;text-align:center}
.t2v-gallery-name{margin-top:3px;min-width:0;font-size:11px;line-height:1.35;color:var(--t2v-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.t2v-gallery-dims{font-size:10px;line-height:1.3;color:var(--t2v-muted);font-variant-numeric:tabular-nums}
.t2v-gallery-del{position:absolute;z-index:2;top:5px;right:5px;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:1px solid var(--t2v-line-2);border-radius:6px;background:color-mix(in srgb,var(--t2v-surface) 88%,transparent);color:var(--t2v-muted);font:inherit;font-size:14px;line-height:1;cursor:pointer;opacity:.72;transition:opacity .12s ease,color .12s ease}
.t2v-gallery-card:hover .t2v-gallery-del,.t2v-gallery-del:hover,.t2v-gallery-del:focus-visible{opacity:1}
.t2v-gallery-del:hover{color:var(--t2v-hot);border-color:color-mix(in srgb,var(--t2v-hot) 45%,var(--t2v-line))}
.t2v-gallery-del:disabled{opacity:.4;cursor:default}
.t2v-kf-bulkbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.t2v-kf-bulkcount{font-size:10.5px;color:var(--t2v-muted);font-variant-numeric:tabular-nums}
/* 模型折叠行 */
.t2v-model{margin-top:0;border-top:0;padding-top:0}
.t2v-model>summary{display:flex;align-items:center;gap:5px;min-height:24px;font-size:11.5px;color:var(--t2v-muted);cursor:pointer;list-style:none}
.t2v-model>summary::-webkit-details-marker{display:none}
.t2v-model>summary:hover{color:var(--t2v-text)}
.t2v-model-k{font-size:10.5px;letter-spacing:.04em}
.t2v-model-sep{opacity:.5}
.t2v-model-name{font-weight:600;color:var(--t2v-text)}
.t2v-caret{width:0;height:0;margin-left:2px;border-left:3.5px solid transparent;border-right:3.5px solid transparent;border-top:4.5px solid currentColor;transition:transform .16s ease}
.t2v-model[open]>summary .t2v-caret,.t2v-price-details[open]>summary .t2v-caret{transform:rotate(180deg)}
.t2v-model-body{display:flex;flex-direction:column;gap:9px;margin-top:8px}
.t2v-model-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.t2v-seg{display:inline-flex;gap:2px;padding:2px;border:1px solid var(--t2v-line);border-radius:9px;background:var(--t2v-surface-2)}
.t2v-seg button{height:26px;padding:0 10px;border:0;border-radius:7px;background:transparent;color:var(--t2v-muted);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}
.t2v-seg button:hover{color:var(--t2v-text)}
.t2v-seg button[data-on="1"]{background:var(--t2v-surface);color:var(--t2v-text);box-shadow:0 1px 2px rgba(0,0,0,.08);font-weight:600}
.t2v-model-calc{display:flex;align-items:baseline;gap:5px;flex-wrap:wrap;font-size:11px;color:var(--t2v-muted);font-variant-numeric:tabular-nums}
.t2v-model-calc b{color:var(--t2v-text);font-weight:650;font-size:12px}
.t2v-price-details{border-top:1px dashed var(--t2v-line);padding-top:8px}
.t2v-price-details>summary{display:flex;align-items:center;gap:4px;min-height:22px;font-size:10.5px;color:var(--t2v-muted);cursor:pointer;list-style:none}
.t2v-price-details>summary::-webkit-details-marker{display:none}
.t2v-price-asof{margin-left:auto;font-size:10px;font-variant-numeric:tabular-nums}
.t2v-price-body{display:flex;flex-direction:column;gap:7px;margin-top:7px}
.t2v-price-scroll{overflow:auto;border:1px solid var(--t2v-line);border-radius:8px;background:var(--t2v-surface)}
.t2v-price-table{width:100%;border-collapse:collapse;font-size:10.5px;font-variant-numeric:tabular-nums}
.t2v-price-table th,.t2v-price-table td{padding:5px 8px;border-bottom:1px solid var(--t2v-line);text-align:left;white-space:nowrap}
.t2v-price-table tr:last-child td{border-bottom:0}
.t2v-price-table th{position:sticky;top:0;background:var(--t2v-surface);color:var(--t2v-muted);font-size:10px;font-weight:600}
.t2v-price-table td:last-child,.t2v-price-table th:last-child{text-align:right}
.t2v-price-table tr[data-on="1"] td{background:color-mix(in srgb,var(--t2v-accent) 8%,transparent)}
.t2v-price-table tr[data-on="1"] td:first-child{box-shadow:inset 2px 0 0 var(--t2v-accent)}
.t2v-price-table tr[data-on="1"] td:last-child{font-weight:650;color:var(--t2v-text)}
.t2v-price-cny{margin-left:5px;color:var(--t2v-muted);font-size:10.5px}
.t2v-price-note{margin:0;font-size:10.5px;line-height:1.6;color:var(--t2v-muted)}

/* ── 播放器 / 版本 ────────────────────────────────────── */
.t2v-player-head{display:flex;align-items:center;gap:8px;min-height:24px;margin-bottom:8px}
.t2v-player-k{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;white-space:nowrap;font-size:11.5px;font-weight:650;letter-spacing:.03em;color:var(--t2v-text)}
.t2v-player-k::before{content:'';flex:0 0 auto;width:3px;height:10px;border-radius:2px;background:var(--t2v-accent);opacity:.55}
.t2v-player-time{margin-left:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;color:var(--t2v-faint);font-variant-numeric:tabular-nums}
.t2v-state{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 8px;border:1px solid var(--t2v-line);border-radius:999px;background:var(--t2v-surface-2);font-size:10.5px;color:var(--t2v-muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.t2v-state i{width:6px;height:6px;border-radius:50%;background:currentColor;flex:0 0 auto}
.t2v-state[data-tone="ok"]{color:color-mix(in srgb,var(--t2v-ok) 46%,var(--t2v-text));border-color:color-mix(in srgb,var(--t2v-ok) 42%,var(--t2v-line));background:color-mix(in srgb,var(--t2v-ok) 9%,var(--t2v-surface-2))}
.t2v-state[data-tone="run"]{color:color-mix(in srgb,var(--t2v-run) 46%,var(--t2v-text));border-color:color-mix(in srgb,var(--t2v-run) 42%,var(--t2v-line));background:color-mix(in srgb,var(--t2v-run) 9%,var(--t2v-surface-2))}
.t2v-state[data-tone="fail"]{color:color-mix(in srgb,var(--t2v-hot) 46%,var(--t2v-text));border-color:color-mix(in srgb,var(--t2v-hot) 42%,var(--t2v-line));background:color-mix(in srgb,var(--t2v-hot) 9%,var(--t2v-surface-2))}
.t2v-frame{position:relative;border-radius:12px;overflow:hidden;background:var(--t2v-stage);border:1px solid var(--t2v-line);aspect-ratio:16/9}
.t2v-frame video{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain;background:var(--t2v-stage)}
.t2v-frame[data-empty="1"]{background:transparent;border-style:dashed;border-color:var(--t2v-line-2)}
.t2v-frame-empty{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding:20px;text-align:center;color:var(--t2v-faint);background:transparent}
.t2v-frame-empty b{color:var(--t2v-muted);font-size:12.5px;font-weight:600}
.t2v-frame-empty span{font-size:10.5px;line-height:1.6;max-width:250px}
.t2v-frame-empty svg{opacity:.45}
.t2v-frame-empty[data-busy="1"] b{color:var(--t2v-text)}
.t2v-frame-empty[data-busy="1"] span{color:var(--t2v-muted)}
.t2v-progress-top{display:flex;align-items:center;gap:9px;font-size:12px}
.t2v-progress-top b{font-weight:600}
.t2v-progress-top span{margin-left:auto;font-size:10.5px;color:var(--t2v-muted);font-variant-numeric:tabular-nums}
.t2v-spin{width:16px;height:16px;flex:0 0 auto;border-radius:50%;border:2px solid color-mix(in srgb,var(--t2v-accent) 22%,transparent);border-top-color:var(--t2v-accent);animation:t2v-spin .8s linear infinite}
.t2v-bar{position:relative;height:3px;margin-top:10px;border-radius:2px;overflow:hidden;background:color-mix(in srgb,var(--t2v-accent) 16%,transparent)}
.t2v-bar i{position:absolute;inset:0;background:var(--t2v-accent);transform-origin:left center;animation:t2v-bar 1.6s ease-in-out infinite}
.t2v-metas{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}
.t2v-meta{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 7px;border:1px solid var(--t2v-line);border-radius:5px;background:var(--t2v-surface-2);font-size:10.5px;color:var(--t2v-muted);font-variant-numeric:tabular-nums}
.t2v-takes{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:14px;padding-top:11px;border-top:1px solid var(--t2v-line)}
.t2v-takes-label{font-size:10.5px;color:var(--t2v-muted);margin-right:1px}
.t2v-take{display:inline-flex;align-items:center;gap:5px;height:25px;padding:0 9px;border:1px solid var(--t2v-line);border-radius:999px;background:transparent;color:var(--t2v-muted);font:inherit;font-size:10.5px;cursor:pointer;font-variant-numeric:tabular-nums}
.t2v-take:hover{border-color:var(--t2v-line-3);color:var(--t2v-text)}
.t2v-take[data-on="1"]{border-color:color-mix(in srgb,var(--t2v-accent) 50%,var(--t2v-line));background:color-mix(in srgb,var(--t2v-accent) 9%,transparent);color:var(--t2v-text);font-weight:600}
.t2v-take:disabled{opacity:.55;cursor:progress}
.t2v-take i{width:5px;height:5px;border-radius:50%;background:currentColor;opacity:.6}
.t2v-take[data-on="1"] i{background:var(--t2v-ok);opacity:1}
.t2v-take-group{display:inline-flex;align-items:center;gap:1px;min-width:0}
.t2v-take-group[data-on="1"] .t2v-take-drop{color:var(--t2v-muted)}
.t2v-take-drop{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:1px solid transparent;border-radius:999px;background:transparent;color:var(--t2v-faint);font:inherit;cursor:pointer;opacity:0;transition:opacity .12s ease,color .12s ease,border-color .12s ease}
.t2v-take-group:hover .t2v-take-drop,.t2v-take-group[data-on="1"] .t2v-take-drop,.t2v-take-drop:focus-visible{opacity:1}
@media (hover:none){.t2v-take-drop{opacity:1}}
.t2v-take-drop:hover{opacity:1;color:var(--t2v-hot);border-color:var(--t2v-line);background:var(--t2v-surface-2)}
.t2v-take-drop:disabled{opacity:.5;cursor:progress}
.t2v-path{display:flex;align-items:center;gap:7px;margin-top:10px;padding-top:10px;border-top:1px solid var(--t2v-line);flex-wrap:wrap}
.t2v-path code{flex:1 1 200px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:4px 8px;line-height:16px;border:1px solid var(--t2v-line);border-radius:6px;background:var(--t2v-surface-2);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;color:var(--t2v-muted)}
.t2v-path .t2v-btn{height:26px;padding:0 9px;font-size:11px;text-decoration:none}

/* ── 空状态 ───────────────────────────────────────────── */
.t2v-source-list{display:flex;flex-direction:column;gap:6px}
.t2v-source{display:flex;align-items:center;gap:12px;width:100%;padding:11px 12px;border:1px solid var(--t2v-line);border-radius:11px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.t2v-source:hover{border-color:var(--t2v-line-3);background:var(--t2v-surface-2)}
.t2v-source:focus-visible{outline:2px solid color-mix(in srgb,var(--t2v-accent) 62%,transparent);outline-offset:2px}
.t2v-source-icon{display:flex;align-items:center;justify-content:center;width:34px;height:34px;flex:0 0 auto;border:1px solid var(--t2v-line);border-radius:9px;background:var(--t2v-surface-2);color:var(--t2v-muted)}
.t2v-source-text{display:flex;flex:1 1 auto;flex-direction:column;gap:2px;min-width:0}
.t2v-source-text b{font-size:12.5px;font-weight:600}
.t2v-source-text span{font-size:11px;line-height:1.5;color:var(--t2v-muted)}
.t2v-source>svg{flex:0 0 auto;color:var(--t2v-faint)}
.t2v-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:44px 20px;border:1px dashed var(--t2v-line-2);border-radius:14px;text-align:center;color:var(--t2v-muted)}
.t2v-empty b{font-size:14px;font-weight:600;color:var(--t2v-text)}
.t2v-empty span{max-width:420px;font-size:11.5px;line-height:1.7}
.t2v-empty>svg{color:color-mix(in srgb,var(--t2v-accent) 50%,var(--t2v-muted));margin-bottom:2px}
.t2v-empty-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px}
.t2v-skel{display:flex;align-items:center;justify-content:center;gap:9px;padding:54px 20px;font-size:12px;color:var(--t2v-muted)}

/* ── 作品列表 ─────────────────────────────────────────── */
.t2v-works{display:flex;flex-direction:column;gap:15px;padding-top:2px}
.t2v-works-head{display:flex;align-items:center;gap:12px 14px;flex-wrap:wrap}
.t2v-works-back{padding:0 11px}
.t2v-works-id{display:flex;align-items:baseline;gap:9px;min-width:0}
.t2v-works-id h2{margin:0;font-size:21px;font-weight:650;letter-spacing:-.02em;line-height:1.2}
.t2v-works-id span{font-size:11.5px;color:var(--t2v-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.t2v-works-head .t2v-btn-primary{margin-left:auto}
/* 作品列表里横竖屏混排：封面一律装进统一的 16:9 画框，素材完整显示、不裁切；
   竖屏素材左右空出来的部分用同一张图的模糊衬底垫满，所以每张卡一样宽、一样高。 */
.t2v-works-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(216px,1fr));gap:13px;align-items:start}
.t2v-workcard{position:relative;display:flex;flex-direction:column;border:1px solid var(--t2v-line);border-radius:14px;background:var(--t2v-surface);overflow:hidden;transition:border-color .15s ease,box-shadow .15s ease,transform .15s ease}
.t2v-workcard:hover{border-color:var(--t2v-line-3);box-shadow:0 10px 24px -14px rgba(0,0,0,.35);transform:translateY(-1px)}
.t2v-workcard[data-on="1"]{border-color:color-mix(in srgb,var(--t2v-accent) 48%,var(--t2v-line))}
.t2v-workcard-hit{position:absolute;inset:0;z-index:2;padding:0;border:0;border-radius:inherit;background:transparent;cursor:pointer}
.t2v-workcard-hit:focus-visible{outline:2px solid color-mix(in srgb,var(--t2v-accent) 62%,transparent);outline-offset:-3px}
.t2v-workcard-cover{position:relative;display:flex;align-items:center;justify-content:center;aspect-ratio:16/9;background:var(--t2v-stage);border-bottom:1px solid var(--t2v-line);overflow:hidden}
.t2v-workcard-cover[data-empty="1"]{background:var(--t2v-surface-2);border-bottom:1px dashed var(--t2v-line-2)}
.t2v-workcard-media{position:absolute;inset:0;overflow:hidden}
.t2v-workcard-cover img,.t2v-workcard-cover video{position:relative;z-index:1;display:block;width:100%;height:100%;object-fit:contain}
.t2v-workcard-cover .t2v-workcard-bg{position:absolute;z-index:0;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(1.16);filter:blur(22px) saturate(1.1);opacity:.5;pointer-events:none}
.t2v-workcard-fallback{display:flex;align-items:center;justify-content:center;width:100%;height:100%;color:var(--t2v-faint)}
.t2v-workcard-count{position:absolute;top:7px;left:7px;min-width:19px;height:19px;padding:0 5px;border-radius:6px;background:rgba(8,11,17,.72);color:#fff;font-size:10.5px;font-weight:650;line-height:19px;text-align:center;font-variant-numeric:tabular-nums}
.t2v-workcard-body{display:flex;flex-direction:column;gap:3px;padding:11px 12px 13px;min-width:0}
.t2v-workcard-titleline{display:flex;align-items:flex-start;gap:6px;min-width:0}
.t2v-workcard-title{display:-webkit-box;flex:1 1 auto;min-width:0;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;font-size:13.5px;font-weight:650;line-height:1.4;letter-spacing:-.01em}
.t2v-workcard-flag{flex:0 0 auto;margin-top:1px;padding:0 5px;border-radius:5px;background:color-mix(in srgb,var(--t2v-accent) 12%,transparent);color:color-mix(in srgb,var(--t2v-accent) 78%,var(--t2v-text));font-size:9.5px;font-weight:650;line-height:15px;white-space:nowrap}
.t2v-workcard-meta{display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:10.5px;color:var(--t2v-muted);font-variant-numeric:tabular-nums}
.t2v-workcard-meta i{font-style:normal;opacity:.45}
.t2v-workcard-time{font-size:11px;color:var(--t2v-muted);font-variant-numeric:tabular-nums}
.t2v-workcard-tools{position:absolute;top:6px;right:6px;z-index:3;display:flex;gap:2px;padding:2px;border:1px solid var(--t2v-line);border-radius:9px;background:color-mix(in srgb,var(--t2v-surface) 90%,transparent);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);opacity:0;transition:opacity .12s ease}
.t2v-workcard:hover .t2v-workcard-tools,.t2v-workcard:focus-within .t2v-workcard-tools{opacity:1}
@media (hover: none){.t2v-workcard-tools{opacity:1}}
.t2v-workcard-tools .t2v-iconbtn{width:24px;height:24px;border-radius:6px}
.t2v-rename-input{width:100%;min-width:0;height:30px;padding:0 8px;border:1px solid color-mix(in srgb,var(--t2v-accent) 55%,var(--t2v-line));border-radius:7px;background:var(--t2v-surface-2);color:var(--t2v-text);font:inherit;font-size:13px;font-weight:600;outline:none}

/* ── 弹层 ─────────────────────────────────────────────── */
.t2v-root[data-modal="1"]{overflow:hidden}
.t2v-modal{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(6,9,16,.52);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);animation:t2v-fade .14s ease-out}
.t2v-dialog{width:min(520px,100%);max-height:min(86vh,700px);overflow:auto;display:flex;flex-direction:column;border:1px solid var(--t2v-line-2);border-radius:16px;background:var(--t2v-surface);box-shadow:0 28px 70px -18px rgba(0,0,0,.5),0 2px 10px rgba(0,0,0,.16);animation:t2v-pop .16s cubic-bezier(.2,.9,.3,1.15)}
.t2v-dialog-wide{width:min(820px,100%);max-height:min(88vh,780px)}
.t2v-dialog-head{display:flex;align-items:flex-start;gap:10px;padding:15px 16px 12px 18px;border-bottom:1px solid var(--t2v-line)}
.t2v-dialog-head h2{margin:0;font-size:15px;font-weight:650;letter-spacing:-.01em;line-height:1.3}
.t2v-dialog-head p{margin:3px 0 0;font-size:11.5px;line-height:1.6;color:var(--t2v-muted)}
.t2v-x{flex:0 0 auto;margin-left:auto;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--t2v-muted);font:inherit;font-size:17px;line-height:1;cursor:pointer}
.t2v-x:hover{background:var(--t2v-surface-2);color:var(--t2v-text)}
.t2v-x:focus-visible{outline:2px solid color-mix(in srgb,var(--t2v-accent) 60%,transparent);outline-offset:1px}
.t2v-dialog-body{display:flex;flex-direction:column;gap:10px;padding:14px 18px 16px;overflow:auto}
.t2v-dialog-foot{display:flex;align-items:center;gap:8px;padding:12px 18px 15px;border-top:1px solid var(--t2v-line)}
.t2v-dialog-actions{display:flex;align-items:center;gap:8px;margin-left:auto}
.t2v-keyinput{width:100%;height:34px;padding:0 11px;border:1px solid var(--t2v-line);border-radius:9px;background:var(--t2v-surface-2);color:var(--t2v-text);font:inherit;font-size:12.5px;outline:none}
.t2v-keyinput:focus{border-color:color-mix(in srgb,var(--t2v-accent) 55%,var(--t2v-line));box-shadow:0 0 0 3px color-mix(in srgb,var(--t2v-accent) 13%,transparent)}
.t2v-dialog-hint{margin:0;font-size:10.5px;line-height:1.6;color:var(--t2v-muted)}
.t2v-keymeta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:10.5px;color:var(--t2v-muted)}
.t2v-keymeta b{color:var(--t2v-text);font-weight:600}
.t2v-keymask{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 6px;border:1px solid var(--t2v-line);border-radius:5px;background:var(--t2v-surface-2);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;letter-spacing:.01em;color:var(--t2v-muted)}
@keyframes t2v-fade{from{opacity:0}to{opacity:1}}
@keyframes t2v-pop{from{opacity:0;transform:translateY(6px) scale(.985)}to{opacity:1;transform:none}}
@keyframes t2v-spin{to{transform:rotate(360deg)}}
@keyframes t2v-bar{0%{transform:scaleX(.06)}55%{transform:scaleX(.82)}100%{transform:scaleX(.06);transform-origin:right center}}
@keyframes t2v-pulse{0%,100%{opacity:.35}50%{opacity:1}}

/* ── 菜单 ─────────────────────────────────────────────── */
.t2v-menu{position:absolute;z-index:60;top:calc(100% + 6px);left:0;min-width:228px;padding:5px;border:1px solid var(--t2v-line-2);border-radius:11px;background:var(--t2v-surface);box-shadow:0 18px 44px -14px rgba(0,0,0,.38),0 2px 8px rgba(0,0,0,.08)}
.t2v-menu[data-align="end"]{left:auto;right:0}
.t2v-menu-label{padding:5px 9px 3px;font-size:10px;letter-spacing:.05em;color:var(--t2v-faint)}
.t2v-menu button{display:flex;align-items:center;gap:8px;width:100%;min-height:30px;padding:0 9px;border:0;border-radius:7px;background:transparent;color:var(--t2v-text);font:inherit;font-size:12px;text-align:left;cursor:pointer}
.t2v-menu button:hover{background:var(--t2v-surface-2)}
.t2v-menu button[data-on="1"]{font-weight:600}
.t2v-menu button[data-on="1"] svg{color:var(--t2v-ok)}
.t2v-menu button[data-danger="1"]{color:var(--t2v-hot)}
.t2v-menu hr{margin:4px 8px;border:0;border-top:1px solid var(--t2v-line)}
.t2v-menu-backdrop{position:fixed;inset:0;z-index:55}
.t2v-menu svg{opacity:.85}
.t2v-count{margin-left:auto;padding-left:12px;font-size:10.5px;color:var(--t2v-faint);font-variant-numeric:tabular-nums}

/* ── 参考视频 ─────────────────────────────────────────── */
.t2v-ref-form{display:flex;flex-wrap:wrap;align-items:center;gap:9px 14px}
.t2v-ref-field{display:flex;align-items:center;gap:6px;font-size:10.5px;color:var(--t2v-muted)}
.t2v-ref-check{display:inline-flex;align-items:center;gap:6px;height:30px;font-size:11.5px;color:var(--t2v-muted);cursor:pointer;user-select:none}
.t2v-ref-check input{accent-color:var(--t2v-accent);margin:0}
.t2v-ref-brief{display:flex;flex-direction:column;gap:3px;flex:1 1 100%;max-width:520px;font-size:10.5px;color:var(--t2v-muted)}
.t2v-input{height:30px;padding:0 10px;border:1px solid var(--t2v-line);border-radius:8px;background:var(--t2v-surface-2);color:var(--t2v-text);font:inherit;font-size:12px;outline:none}
.t2v-input:focus{border-color:color-mix(in srgb,var(--t2v-accent) 55%,var(--t2v-line))}
.t2v-ref-list{display:flex;flex-direction:column;gap:9px;margin-top:2px}
.t2v-ref-history{display:flex;flex-direction:column;gap:7px;margin-top:6px;padding-top:11px;border-top:1px solid var(--t2v-line)}
.t2v-ref-record{border:1px solid var(--t2v-line);border-radius:11px;overflow:hidden;background:var(--t2v-surface-2)}
.t2v-ref-record[data-on="1"]{border-color:color-mix(in srgb,var(--t2v-accent) 38%,var(--t2v-line))}
.t2v-ref-head{display:flex;align-items:center;gap:9px;padding:8px 11px;flex-wrap:wrap}
.t2v-ref-toggle{display:flex;flex:1 1 240px;align-items:center;gap:9px;min-width:0;flex-wrap:wrap;padding:0;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.t2v-ref-toggle:focus-visible{outline:2px solid color-mix(in srgb,var(--t2v-accent) 60%,transparent);outline-offset:2px}
.t2v-ref-name{max-width:min(320px,46vw);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600}
.t2v-ref-meta{font-size:10.5px;color:var(--t2v-muted);font-variant-numeric:tabular-nums}
.t2v-ref-tag{padding:1px 6px;border:1px solid var(--t2v-line);border-radius:5px;font-size:10px;color:var(--t2v-muted);white-space:nowrap}
.t2v-ref-tag[data-state="succeeded"]{color:var(--t2v-ok);border-color:color-mix(in srgb,var(--t2v-ok) 40%,var(--t2v-line))}
.t2v-ref-tag[data-state="failed"]{color:var(--t2v-hot);border-color:color-mix(in srgb,var(--t2v-hot) 40%,var(--t2v-line))}
.t2v-ref-tag[data-state="running"]{color:var(--t2v-run);border-color:color-mix(in srgb,var(--t2v-run) 40%,var(--t2v-line))}
.t2v-ref-actions{display:flex;align-items:center;gap:6px;margin-left:auto}
.t2v-ref-body{padding:0 11px 12px;background:var(--t2v-surface)}
.t2v-ref-progress{display:flex;flex-direction:column;gap:9px;padding:6px 0 2px}
.t2v-ref-note{margin:8px 0 0;font-size:10.5px;line-height:1.6;color:var(--t2v-muted)}
.t2v-ref-earlier{display:inline-flex;align-items:center;gap:3px;margin-top:8px;padding:0;border:0;background:none;color:var(--t2v-muted);font:inherit;font-size:10.5px;cursor:pointer}
.t2v-ref-earlier:hover{color:var(--t2v-text)}
.t2v-ref-note b{color:var(--t2v-text);font-weight:600}
.t2v-ref-note-warn{color:color-mix(in srgb,var(--t2v-warn) 76%,var(--t2v-text))}
.t2v-ref-warn{margin:8px 0 0;padding:8px 10px;border:1px solid color-mix(in srgb,var(--t2v-warn) 36%,var(--t2v-line));border-radius:8px;background:color-mix(in srgb,var(--t2v-warn) 6%,transparent);font-size:10.5px;line-height:1.6;white-space:pre-wrap}
.t2v-shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(214px,1fr));gap:10px;margin-top:10px}
.t2v-shot{display:flex;flex-direction:column;min-width:0;border:1px solid var(--t2v-line);border-radius:10px;overflow:hidden;background:var(--t2v-surface)}
.t2v-shot-frame{position:relative;aspect-ratio:16/9;overflow:hidden;background:var(--t2v-stage)}
.t2v-shot-frame img{display:block;width:100%;height:100%;object-fit:cover}
.t2v-shot-index{position:absolute;top:6px;left:6px;padding:1px 6px;border-radius:5px;background:rgba(6,9,16,.68);color:#fff;font-size:10px;font-weight:600}
.t2v-shot-time{position:absolute;right:6px;bottom:6px;padding:1px 5px;border-radius:5px;background:rgba(6,9,16,.68);color:#fff;font-size:9.5px;font-variant-numeric:tabular-nums}
.t2v-shot-body{display:flex;flex:1 1 auto;flex-direction:column;gap:5px;padding:8px 9px 9px;min-height:0}
.t2v-shot-title{font-size:11.5px;font-weight:600;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.t2v-shot-title[data-empty="1"]{color:var(--t2v-muted);font-weight:500}
.t2v-shot-head{display:flex;align-items:center;gap:6px;min-width:0}
.t2v-shot-head .t2v-shot-title{flex:1 1 auto;min-width:0}
.t2v-shot-role{flex:0 0 auto;padding:1px 6px;border:1px solid var(--t2v-line);border-radius:5px;font-size:9.5px;color:var(--t2v-muted);white-space:nowrap}
.t2v-shot-note{font-size:9.5px;line-height:1.5;color:var(--t2v-faint)}
.t2v-shot-line{margin-top:6px;padding:6px 8px;border-left:2px solid color-mix(in srgb,var(--t2v-accent) 45%,var(--t2v-line));border-radius:0 6px 6px 0;background:color-mix(in srgb,var(--t2v-accent) 5%,transparent);font-size:10.5px;line-height:1.55;color:var(--t2v-text);white-space:pre-wrap}
.t2v-shot-line-k{display:block;margin-bottom:2px;font-size:9.5px;color:var(--t2v-muted)}
.t2v-shot-line[data-empty="1"]{border-left-color:var(--t2v-line);background:transparent;color:var(--t2v-muted)}
.t2v-ref-overview{margin-top:10px;padding:10px 12px;border:1px solid var(--t2v-line);border-radius:9px;background:var(--t2v-surface-2)}
.t2v-ref-overview b{display:block;margin-bottom:3px;font-size:10px;letter-spacing:.04em;color:var(--t2v-muted)}
.t2v-ref-overview p{margin:0;font-size:11px;line-height:1.7;color:var(--t2v-text)}
.t2v-ref-sources{display:flex;flex-direction:column;gap:3px;margin:6px 0 0;padding:0 0 0 2px;list-style:none;font-size:10.5px;color:var(--t2v-muted)}
.t2v-shot-script{margin:0;flex:1 1 auto;font-size:10.5px;line-height:1.6;color:var(--t2v-muted);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.t2v-shot-script[data-error="1"]{color:var(--t2v-hot)}
.t2v-shot-foot{display:flex;align-items:center;gap:6px;margin-top:2px}
.t2v-shot-foot .t2v-btn{height:24px;padding:0 8px;font-size:10.5px}

/* ── 成片库 ───────────────────────────────────────────── */
.t2v-lib-list{display:flex;flex-direction:column}
.t2v-lib-row{display:flex;align-items:center;gap:12px;padding:10px 2px;border-bottom:1px solid var(--t2v-line)}
.t2v-lib-row:last-child{border-bottom:0}
.t2v-lib-main{flex:1 1 auto;min-width:0}
.t2v-lib-name{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.t2v-lib-script{margin:2px 0 0;font-size:11px;line-height:1.55;color:var(--t2v-muted);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.t2v-lib-meta{margin-top:3px;font-size:10px;color:var(--t2v-faint);font-variant-numeric:tabular-nums}
.t2v-lib-side{display:flex;align-items:center;gap:7px;flex:0 0 auto}
.t2v-badge{padding:1px 6px;border:1px solid var(--t2v-line);border-radius:5px;font-size:9.5px;color:var(--t2v-muted);white-space:nowrap}
.t2v-badge[data-kind="merge"]{color:color-mix(in srgb,var(--t2v-accent) 55%,var(--t2v-text));border-color:color-mix(in srgb,var(--t2v-accent) 34%,var(--t2v-line))}
.t2v-lib-empty{padding:28px 16px;border:1px dashed var(--t2v-line-2);border-radius:10px;text-align:center;font-size:11.5px;color:var(--t2v-muted)}

/* ── 页脚 / 提示 ──────────────────────────────────────── */
.t2v-foot{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:20px;padding-top:14px;border-top:1px solid var(--t2v-line);font-size:10.5px;line-height:1.6;color:var(--t2v-muted)}
.t2v-foot-meta{display:inline-flex;align-items:center;gap:10px;min-width:0;margin-left:auto}
.t2v-foot-meta>code{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px}
.t2v-toast{position:fixed;right:24px;bottom:24px;z-index:1200;max-width:min(420px,calc(100vw - 48px));padding:8px 12px;border:1px solid var(--t2v-line-2);border-radius:9px;background:var(--t2v-surface);box-shadow:0 14px 34px -14px rgba(0,0,0,.42),0 2px 8px rgba(0,0,0,.08);font-size:11.5px;color:var(--t2v-text);text-align:left}

@media (max-width:840px){
  .t2v-inspector-grid{grid-template-columns:minmax(0,1fr)}
  .t2v-editor{padding-right:0;border-right:0;padding-bottom:18px;border-bottom:1px solid var(--t2v-line)}
  .t2v-player{padding-left:0;padding-top:18px}
}
@media (max-width:480px){
  .t2v-drag-keys{display:none}
}
@media (max-width:640px){
  .t2v-shell{padding:18px 16px 32px}
  .t2v-work-title{font-size:22px}
  .t2v-clip{flex-basis:128px}
  .t2v-add-cell{flex-basis:112px;min-height:86px}
  .t2v-shots{grid-template-columns:repeat(auto-fill,minmax(160px,1fr))}
  .t2v-work-actions{margin-left:0;width:100%}
  .t2v-work-actions .t2v-btn-primary{flex:1 1 auto}
  .t2v-fields{grid-template-columns:repeat(2,minmax(0,1fr))}
  .t2v-frames{grid-template-columns:minmax(0,1fr)}
  .t2v-modal{padding:12px}
  .t2v-dialog{width:100%;max-height:calc(100vh - 24px);border-radius:14px}
}
@media (prefers-reduced-motion:reduce){
  .t2v-modal,.t2v-dialog,.t2v-clip-run i,.t2v-bar i,.t2v-spin{animation:none}
  .t2v-strip[data-drag="1"] .t2v-clip{transition:none}
}

/* ══════════════════════════════════════════════════════════════════
   成片间 · 「片场」主题
   墨绿放映间 + 象牙白纸感文字 + 钨丝灯琥珀。
   去掉层层卡片：版头 → 胶片轨道 → 左右开本的剪辑桌。
   ══════════════════════════════════════════════════════════════════ */
.t2v-root{
  --t2v-bg:#0b1311;
  --t2v-line:#20312a;
  --t2v-line-2:#2e453c;
  --t2v-line-3:#486459;
  --t2v-surface:#101a17;
  --t2v-surface-2:#17261f;
  --t2v-text:#f3eddf;
  --t2v-muted:#a3b1a6;
  --t2v-faint:#7b8c81;
  --t2v-accent:#f2b44b;
  --t2v-accent-ink:#1b1507;
  --t2v-ok:#86d6a6;
  --t2v-warn:#eac15e;
  --t2v-hot:#ff8570;
  --t2v-run:#7bcce8;
  --t2v-stage:#030807;
  --t2v-serif:"Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC",serif;
  --t2v-mono:"SF Mono","SFMono-Regular",ui-monospace,Menlo,Consolas,monospace;
  color-scheme:dark;
  background:
    radial-gradient(1000px 560px at 74% -8%, rgba(242,180,75,.10), transparent 66%),
    radial-gradient(900px 520px at 4% 100%, rgba(110,195,185,.05), transparent 64%),
    #0b1311;
  color:var(--t2v-text);
  font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;
  scrollbar-color:#2e453c transparent;
}
.t2v-root ::selection{background:rgba(242,180,75,.30);color:var(--t2v-text)}
.t2v-shell{max-width:1240px;padding:26px 32px 48px}
.t2v-btn-primary{color:var(--t2v-accent-ink)}
.t2v-btn-primary:hover:not(:disabled){background:#ffc765;color:var(--t2v-accent-ink)}

/* 顶栏：身份与出口，克制到只占一行 */
.t2v-brand{margin-bottom:22px;min-height:26px;align-items:center}
.t2v-brand-id{gap:10px}
.t2v-brand h1{font-family:var(--t2v-serif);font-size:14px;font-weight:600;letter-spacing:.14em;color:var(--t2v-text)}
.t2v-version{padding:0 5px;border-color:var(--t2v-line);border-radius:4px;background:transparent;color:var(--t2v-faint);font-family:var(--t2v-mono);font-size:9.5px;letter-spacing:0;line-height:1.7}
.t2v-brand-tools{gap:6px}
.t2v-chip{height:28px;padding:0 11px;border-color:var(--t2v-line);background:transparent;color:var(--t2v-muted);font-size:11px}
.t2v-chip:hover{border-color:var(--t2v-line-3);background:rgba(255,255,255,.025);color:var(--t2v-text)}
.t2v-navbtn[data-on="1"]{border-color:color-mix(in srgb,var(--t2v-accent) 46%,var(--t2v-line));color:var(--t2v-text)}
.t2v-navcount{min-width:16px;height:16px;padding:0 4px;border-color:var(--t2v-line);background:transparent;color:var(--t2v-muted);font-family:var(--t2v-mono);font-size:9.5px;line-height:14px}
.t2v-dot{width:5px;height:5px}

/* 作品头：宋体大标题，下面只留一条细轨 */
.t2v-work{padding:0 0 18px;border:0;border-bottom:1px solid var(--t2v-line);border-radius:0;background:transparent;box-shadow:none;gap:11px}
.t2v-work-title{margin-left:-3px;padding:0 3px;font-family:var(--t2v-serif);font-size:40px;font-weight:600;letter-spacing:.015em;line-height:1.18;color:var(--t2v-text)}
.t2v-work-title:hover{border-color:var(--t2v-line-2)}
.t2v-work-title:focus{border-color:var(--t2v-line-3);background:var(--t2v-surface)}
.t2v-work-id .t2v-iconbtn{width:30px;height:30px;color:var(--t2v-faint)}
.t2v-work-meta{font-size:11px;letter-spacing:.045em;color:var(--t2v-muted);gap:4px 10px}
.t2v-work-meta b{font-family:var(--t2v-mono);font-weight:500;font-size:11.5px;color:var(--t2v-text)}
.t2v-work-meta .t2v-sep{color:var(--t2v-line-3)}
.t2v-work-bar{height:2px;gap:3px;border-radius:0;background:var(--t2v-line);margin-top:2px}
.t2v-work-bar button{border-radius:1px;background:var(--t2v-faint);opacity:.55}
.t2v-work-bar button[data-take="1"]{background:var(--t2v-accent);opacity:.9}
.t2v-work-bar button[data-on="1"]{background:var(--t2v-text);opacity:1}
.t2v-work-actions{gap:5px}
.t2v-work-actions .t2v-btn{height:32px;padding:0 12px;border-color:transparent;background:transparent;color:var(--t2v-muted);font-size:11.5px}
.t2v-work-actions .t2v-btn:hover{border-color:var(--t2v-line-2);background:var(--t2v-surface);color:var(--t2v-text)}
.t2v-work-actions .t2v-btn-primary{height:34px;padding:0 16px;border-color:transparent;background:var(--t2v-accent);color:var(--t2v-accent-ink);font-size:12px;font-weight:650}
.t2v-work-actions .t2v-btn-primary:hover:not(:disabled){background:#ffc765;color:var(--t2v-accent-ink)}
.t2v-save{gap:10px}
.t2v-save-state{font-size:10.5px;color:var(--t2v-faint);letter-spacing:.03em}
.t2v-btn-save{color:var(--t2v-faint)!important}
.t2v-btn-save[data-dirty="1"]{color:var(--t2v-text)!important}
.t2v-btn-save[data-dirty="1"] svg{color:var(--t2v-accent)}

/* 片段轨道：一条胶片带，卡片退成小格子 */
.t2v-rail{padding:15px 0 13px;border:0;border-bottom:1px solid var(--t2v-line);border-radius:0;background:transparent;box-shadow:none}
.t2v-section-head{gap:9px;min-height:18px}
.t2v-section-title{font-family:var(--t2v-serif);font-size:17px;font-weight:600;letter-spacing:.08em;line-height:1.3;color:var(--t2v-text)}
.t2v-section-title::before{width:5px;height:5px;border-radius:50%;background:var(--t2v-accent);opacity:1}
.t2v-section-count{font-family:var(--t2v-mono);font-size:10px;letter-spacing:.02em;color:var(--t2v-faint)}
.t2v-section-rule{height:1px;background:var(--t2v-line);opacity:1;margin-left:4px}
.t2v-strip{gap:8px;padding:10px 0 2px}
.t2v-clip{flex-basis:152px;gap:6px;padding:6px;border-radius:12px;border-color:transparent}
.t2v-clip:hover{background:var(--t2v-surface)}
.t2v-clip[data-on="1"]{border-color:var(--t2v-line-2);background:var(--t2v-surface);box-shadow:0 18px 34px -26px rgba(0,0,0,.85)}
.t2v-clip[data-on="1"]::after{content:'';position:absolute;left:16px;right:16px;top:-1px;height:2px;border-radius:0 0 2px 2px;background:var(--t2v-accent)}
.t2v-clip-thumb{border-radius:8px}
.t2v-clip[data-on="1"] .t2v-clip-thumb{border-color:var(--t2v-line-3)}
.t2v-clip-index{top:6px;left:6px;min-width:18px;height:18px;padding:0 4px;border:1px solid rgba(255,255,255,.12);border-radius:5px;background:rgba(3,8,7,.76);color:var(--t2v-text);font-family:var(--t2v-mono);font-size:9.5px;font-weight:500;line-height:16px}
.t2v-clip[data-on="1"] .t2v-clip-index{border-color:transparent;background:var(--t2v-accent);color:var(--t2v-accent-ink)}
.t2v-clip-title{font-size:11.5px;font-weight:600;letter-spacing:.01em}
.t2v-clip-meta{font-size:10px;letter-spacing:.03em}
.t2v-add-cell{flex-basis:126px;min-height:98px;border-color:var(--t2v-line-2);border-radius:12px;background:transparent;color:var(--t2v-faint);font-size:11px}
.t2v-add-cell:hover{background:var(--t2v-surface);color:var(--t2v-text)}

/* 片段编辑：两栏开本，中线分开；预览在滚动时留在身边 */
.t2v-inspector{margin-top:0;padding:18px 0 0;border:0;border-radius:0;background:transparent;box-shadow:none}
.t2v-inspector-head{gap:10px;margin-bottom:18px;padding-bottom:0;min-height:22px;border-bottom:0}
.t2v-kicker{height:20px;padding:0 7px;border-color:var(--t2v-line);border-radius:5px;background:transparent;color:var(--t2v-faint);font-family:var(--t2v-mono);font-size:9.5px;font-weight:500;letter-spacing:.01em}
.t2v-inspector-grid{grid-template-columns:minmax(0,1.16fr) minmax(0,.84fr)}
.t2v-editor{padding-right:34px;border-right:1px solid var(--t2v-line)}
.t2v-player{padding-left:34px;position:sticky;top:16px;align-self:start}

/* 编辑区里的分区标题：条目化、安静、有刻度 */
.t2v-block{gap:9px}
.t2v-block + .t2v-block{margin-top:20px;padding-top:17px;border-top:1px solid var(--t2v-line)}
.t2v-block-head{gap:7px}
.t2v-block-title{font-size:10.5px;font-weight:650;letter-spacing:.16em;color:var(--t2v-muted)}
.t2v-block-title::before{width:4px;height:4px;border-radius:50%;background:var(--t2v-accent);opacity:1}
.t2v-block-rule{height:1px;background:var(--t2v-line);opacity:1}

/* 输入与参数：边缘用细线，焦点用暖光 */
.t2v-field label{font-size:10px;letter-spacing:.05em;color:var(--t2v-faint)}
.t2v-titlefield{height:42px;padding:0 12px;border-color:var(--t2v-line);border-radius:10px;background:rgba(255,255,255,.022);color:var(--t2v-text);font-size:15px;font-weight:600;letter-spacing:.01em}
.t2v-titlefield:hover{border-color:var(--t2v-line-2)}
.t2v-titlefield:focus{border-color:color-mix(in srgb,var(--t2v-accent) 55%,var(--t2v-line));background:var(--t2v-surface);box-shadow:0 0 0 3px color-mix(in srgb,var(--t2v-accent) 10%,transparent)}
.t2v-textarea{min-height:236px;padding:13px 14px;border-color:var(--t2v-line);border-radius:10px;background:rgba(255,255,255,.022);color:var(--t2v-text);font-size:13.5px;line-height:1.9;letter-spacing:.01em;scrollbar-color:#2e453c transparent}
.t2v-textarea:hover{border-color:var(--t2v-line-2)}
.t2v-textarea:focus{border-color:color-mix(in srgb,var(--t2v-accent) 55%,var(--t2v-line));background:var(--t2v-surface);box-shadow:0 0 0 3px color-mix(in srgb,var(--t2v-accent) 10%,transparent)}
.t2v-fields{gap:11px 16px}
.t2v-frames{gap:11px 16px}
.t2v-select{height:36px;padding:0 10px;border-color:var(--t2v-line);border-radius:8px;background:rgba(255,255,255,.022);color:var(--t2v-text);font-size:12px}
.t2v-select:hover{border-color:var(--t2v-line-3)}
.t2v-select:focus{border-color:color-mix(in srgb,var(--t2v-accent) 55%,var(--t2v-line));box-shadow:0 0 0 2px color-mix(in srgb,var(--t2v-accent) 10%,transparent)}
.t2v-static{height:36px;padding:0 10px;border-color:var(--t2v-line);border-radius:8px;background:transparent;color:var(--t2v-muted);font-size:11.5px}
.t2v-frame-btn{height:44px;padding:0 11px 0 6px;border-color:var(--t2v-line);border-radius:10px;background:rgba(255,255,255,.022);font-size:12px;gap:8px}
.t2v-frame-btn:hover{border-color:var(--t2v-line-3);background:var(--t2v-surface)}
.t2v-frame-btn[data-on="1"]{border-color:color-mix(in srgb,var(--t2v-accent) 48%,var(--t2v-line));box-shadow:0 0 0 2px color-mix(in srgb,var(--t2v-accent) 9%,transparent)}
.t2v-frame-btn img{width:30px;height:30px;border-radius:6px}
.t2v-frame-clear{font-size:10.5px;color:var(--t2v-faint)}
.t2v-frame-clear:hover{color:var(--t2v-hot)}

/* 模型与费用、操作区 */
.t2v-model>summary{min-height:26px;font-size:12px;letter-spacing:.01em;color:var(--t2v-muted)}
.t2v-model-k{font-size:10.5px;letter-spacing:.05em;color:var(--t2v-faint)}
.t2v-model-name{color:var(--t2v-text);font-weight:600}
.t2v-model-calc{font-size:11px;color:var(--t2v-muted)}
.t2v-model-calc b{font-family:var(--t2v-mono);font-size:12px;font-weight:500;color:var(--t2v-text)}
.t2v-model-body{gap:10px}
.t2v-actions{margin-top:22px;padding-top:18px;gap:8px;border-top:1px solid var(--t2v-line)}
.t2v-actions .t2v-btn{height:38px;padding:0 16px;border-color:var(--t2v-line);border-radius:9px;background:transparent;color:var(--t2v-muted);font-size:12px}
.t2v-actions .t2v-btn:hover{border-color:var(--t2v-line-3);color:var(--t2v-text);background:var(--t2v-surface)}
.t2v-actions .t2v-btn-primary{height:42px;padding:0 22px;border-color:transparent;border-radius:10px;background:var(--t2v-accent);color:var(--t2v-accent-ink);font-size:13.5px;font-weight:700;letter-spacing:.02em}
.t2v-actions .t2v-btn-primary:hover:not(:disabled){background:#ffc765;color:var(--t2v-accent-ink)}
.t2v-actions .t2v-btn-primary:disabled{border-color:var(--t2v-line);background:var(--t2v-surface-2);color:var(--t2v-faint)}
.t2v-actions .t2v-hint{font-size:10.5px;color:var(--t2v-faint)}

/* 成片段落：标题与左栏的小节标题对齐，画面和版本各归其位 */
.t2v-player-head{min-height:20px;gap:8px;margin-bottom:12px}
.t2v-player-k{font-size:10.5px;font-weight:650;letter-spacing:.16em;color:var(--t2v-muted);gap:7px}
.t2v-player-k::before{width:4px;height:4px;border-radius:50%;background:var(--t2v-accent);opacity:1}
.t2v-player-time{font-size:10.5px;color:var(--t2v-faint)}
.t2v-frame{border-radius:10px;border-color:var(--t2v-line-2);box-shadow:0 26px 60px -34px rgba(0,0,0,.9)}
.t2v-state{height:22px;border-color:var(--t2v-line);background:transparent;font-size:10px;letter-spacing:.02em}
.t2v-metas{gap:6px;margin-top:12px}
.t2v-meta{padding:0 6px;border-color:var(--t2v-line);border-radius:4px;background:transparent;color:var(--t2v-muted);font-family:var(--t2v-mono);font-size:9.5px}
.t2v-takes{margin-top:15px;padding-top:13px;border-top:1px solid var(--t2v-line);gap:5px}
.t2v-takes-label{font-size:10px;letter-spacing:.06em;color:var(--t2v-faint)}
.t2v-take{height:26px;border-color:var(--t2v-line);font-family:var(--t2v-mono);font-size:10px}
.t2v-take[data-on="1"]{border-color:color-mix(in srgb,var(--t2v-accent) 55%,var(--t2v-line));background:color-mix(in srgb,var(--t2v-accent) 10%,transparent);color:var(--t2v-text)}
.t2v-path{margin-top:12px;padding-top:12px;border-top:1px solid var(--t2v-line);gap:6px}
.t2v-path code{border-color:var(--t2v-line);background:transparent;color:var(--t2v-faint);font-size:9.5px}
.t2v-path .t2v-btn{height:26px;padding:0 9px;border-color:var(--t2v-line);background:transparent;color:var(--t2v-muted);font-size:10.5px}
.t2v-path .t2v-btn:hover{border-color:var(--t2v-line-3);color:var(--t2v-text)}


@keyframes t2v-rise{from{opacity:0;transform:translateY(9px)}to{opacity:1;transform:none}}
.t2v-work{animation:t2v-rise .55s cubic-bezier(.2,.75,.2,1) both}
@media (prefers-reduced-motion:reduce){.t2v-work{animation:none}}

/* 页脚、弹框与作品列表随同一套夜色 */
.t2v-foot{margin-top:26px;padding-top:16px;border-top:1px solid var(--t2v-line);font-size:10px;color:var(--t2v-faint);letter-spacing:.03em}
.t2v-modal{background:rgba(3,7,6,.70)}
.t2v-dialog-head h2{font-family:var(--t2v-serif);font-size:19px;font-weight:600;letter-spacing:.03em}
.t2v-dialog{background:var(--t2v-surface);border-color:var(--t2v-line-2)}
.t2v-works-head h2{font-family:var(--t2v-serif);font-size:24px;letter-spacing:.04em}
.t2v-works-id h2{font-family:var(--t2v-serif)}
.t2v-workcard{background:var(--t2v-surface);border-color:var(--t2v-line)}
.t2v-workcard:hover{border-color:var(--t2v-line-3)}
.t2v-workcard-hit:focus-visible{outline-color:var(--t2v-accent)}
.t2v-kf-preview,.t2v-toast{background:var(--t2v-surface);border-color:var(--t2v-line-2)}
.t2v-toast{color:var(--t2v-text)}
.t2v-dialog .t2v-btn-primary{height:34px;padding:0 18px;border-radius:9px}
.t2v-dialog-foot{border-top-color:var(--t2v-line)}
.t2v-dialog-head{border-bottom-color:var(--t2v-line)}
.t2v-gallery-thumb{border-color:var(--t2v-line);background:var(--t2v-stage)}
.t2v-gallery-empty,.t2v-lib-empty{background:transparent;border-color:var(--t2v-line-2);color:var(--t2v-muted)}

@media (max-width:840px){
  .t2v-inspector-grid{grid-template-columns:minmax(0,1fr)}
  .t2v-editor{padding-right:0;border-right:0;padding-bottom:20px;border-bottom:1px solid var(--t2v-line)}
  .t2v-player{padding-left:0;padding-top:20px;position:static}
  .t2v-shell{padding-left:22px;padding-right:22px}
}
@media (max-width:640px){
  .t2v-work-title{font-size:30px}
  .t2v-fields{grid-template-columns:repeat(2,minmax(0,1fr))}
  .t2v-frames{grid-template-columns:minmax(0,1fr)}
  .t2v-clip{flex-basis:128px}
  .t2v-add-cell{flex-basis:108px}
  .t2v-work-actions{width:100%;margin-left:0}
}

/* ══════════════════════════════════════════════════════════════════
   04 · 胶片卷 Film Reel — 选中的片段排序手感
   齿孔片基 + 被拎起时带速度侧倾的胶片帧 + FLIP 换位 + 落槽回弹。
   ══════════════════════════════════════════════════════════════════ */
.t2v-reel{margin-top:6px;border:1px solid #233b32;border-radius:14px;overflow:hidden;background:#07100d}
.t2v-reel-edge{height:22px;pointer-events:none;background-color:#1c322a;background-image:radial-gradient(circle at 12px 11px,#07100d 0 4px,transparent 4.4px);background-size:24px 22px;border-top:1px solid #2d463b;border-bottom:1px solid #193028}
.t2v-reel .t2v-strip{padding:12px 10px 8px;gap:9px;scrollbar-color:#304b3f transparent}
.t2v-reel .t2v-clip{flex-basis:152px;padding:6px;gap:5px;border:1px solid #263d33;border-radius:7px;background:#0e1914;transition:opacity .12s ease,border-color .16s ease,background .16s ease}
.t2v-reel .t2v-clip:hover{border-color:#3b5a4b;background:#101e18}
.t2v-reel .t2v-clip[data-on="1"]{border-color:#486557;background:#101e18;box-shadow:0 18px 34px -26px rgba(0,0,0,.85)}
.t2v-reel .t2v-clip[data-on="1"]::after{left:18px;right:18px;top:0;height:2px}
.t2v-reel .t2v-clip-thumb{border-radius:4px;border-color:#2a4338}
.t2v-reel .t2v-clip[data-on="1"] .t2v-clip-thumb{border-color:#4a6657}
.t2v-reel .t2v-clip-index{border-radius:2px;background:rgba(3,8,7,.86);border-color:rgba(255,255,255,.11)}
.t2v-reel .t2v-clip[data-on="1"] .t2v-clip-index{border-color:transparent;background:var(--t2v-accent);color:var(--t2v-accent-ink)}
.t2v-reel .t2v-add-cell{border-radius:7px;border-color:#304b3f;background:transparent}

/* 拖动时：其余胶片保持原亮度；被拿起的卡只留一格细虚线槽，实体交给浮在指针下的克隆. */
.t2v-reel .t2v-strip[data-drag="1"] .t2v-clip:not([data-drag="1"]){opacity:1}
.t2v-reel .t2v-clip[data-drag="1"]{z-index:1;border-color:transparent;background:transparent;box-shadow:none;pointer-events:none}
.t2v-reel .t2v-clip[data-drag="1"] > *{opacity:0!important}
.t2v-reel .t2v-clip[data-drag="1"]::after{display:none}
.t2v-reel .t2v-clip[data-drag="1"]::before{content:'';position:absolute;inset:0;z-index:0;border-radius:7px;border:1px dashed rgba(242,180,75,.42);background:repeating-linear-gradient(180deg,rgba(242,180,75,.10) 0 2px,transparent 2px 8px),rgba(242,180,75,.025)}
.t2v-clip.t2v-clip-ghost{position:fixed;left:0;top:0;z-index:1200;margin:0;display:flex;flex-direction:column;gap:5px;padding:6px;border:1px solid #3e5d4e;border-radius:7px;background:#101f19;box-shadow:0 30px 56px -16px rgba(0,0,0,.9),0 8px 24px rgba(0,0,0,.35),0 0 0 1px rgba(242,180,75,.08);overflow:hidden;pointer-events:none;cursor:grabbing;will-change:transform;transform-origin:50% 50%;transition:none!important}
.t2v-clip.t2v-clip-ghost .t2v-clip-thumb{border-radius:4px;border-color:#3a5748}
.t2v-clip.t2v-clip-ghost .t2v-clip-index{border-radius:2px;background:rgba(3,8,7,.86);border-color:rgba(255,255,255,.1);color:var(--t2v-text)}
@media (max-width:640px){.t2v-reel .t2v-clip{flex-basis:128px}}

/* ══════════════════════════════════════════════════════════════════
   06 · 页签 Tabs — 选中的主页面版式
   编辑区只面对一段：正文 / 画面 / 模型。同时把 12 条分区横线收干净，
   分区交给页签、留白和字号的层级；胶片带与拖动排序照旧。
   ══════════════════════════════════════════════════════════════════ */
.t2v-work{border-bottom:0!important;padding-bottom:22px}
.t2v-rail{border-bottom:0!important;padding:20px 0 16px}
.t2v-inspector{padding-top:22px}
.t2v-section-rule,.t2v-block-rule{display:none!important}
.t2v-actions{border-top:0!important;margin-top:26px!important;padding-top:0!important}
.t2v-takes{border-top:0!important;margin-top:18px!important;padding-top:0!important}
.t2v-path{border-top:0!important;margin-top:12px!important;padding-top:0!important}
.t2v-foot{border-top:0!important;margin-top:30px!important;padding-top:0!important}

.t2v-tabs{display:flex;gap:4px;width:max-content;max-width:100%;margin-bottom:14px;padding:4px;border-radius:11px;background:var(--t2v-surface);overflow-x:auto;scrollbar-width:none}
.t2v-tabs::-webkit-scrollbar{display:none}
.t2v-tab{flex:0 0 auto;display:flex;align-items:center;gap:6px;height:28px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:var(--t2v-muted);font-family:inherit;font-size:11.5px;line-height:1;cursor:pointer;white-space:nowrap;transition:background .16s ease,color .16s ease}
.t2v-tab:hover{color:var(--t2v-text)}
.t2v-tab small{max-width:270px;overflow:hidden;text-overflow:ellipsis;font-family:var(--t2v-mono);font-size:9px;font-weight:400;letter-spacing:.01em;color:var(--t2v-faint)}
.t2v-tab[aria-selected="true"]{background:var(--t2v-surface-2);color:var(--t2v-text);font-weight:600}
.t2v-tab[aria-selected="true"] small{color:var(--t2v-muted)}
.t2v-tab:focus-visible{outline:2px solid color-mix(in srgb,var(--t2v-accent) 62%,transparent);outline-offset:1px}
.t2v-block[hidden]{display:none!important}
.t2v-editor > .t2v-block + .t2v-block{margin-top:0!important;padding-top:0!important;border-top:0!important}
.t2v-tab-empty{margin:0;padding:6px 0;font-size:12px;line-height:1.8;color:var(--t2v-muted)}
#t2v-panel-model .t2v-model-body{margin-top:0}
@media (max-width:840px){.t2v-editor{border-bottom:0!important}}

/* ══════════════════════════════════════════════════════════════════
   0.19.2 · 页签细节
   保存 / 生成回到片段编辑版头右端，删除退到字段末尾；脚本可放大编写。
   ══════════════════════════════════════════════════════════════════ */

/* 片段编辑版头：左标题 / 计数 / 拖动提示，右主操作 */
.t2v-inspector-head{flex-wrap:wrap;row-gap:9px}
.t2v-head-actions{margin:0 0 0 auto!important;padding:0!important;border:0!important;display:flex;align-items:center;justify-content:flex-end;gap:4px;flex-wrap:wrap}
.t2v-head-actions .t2v-iconbtn{width:30px;height:30px;border-radius:8px}
.t2v-head-actions .t2v-iconbtn-go{color:color-mix(in srgb,var(--t2v-accent) 82%,var(--t2v-muted))}
.t2v-head-actions .t2v-iconbtn-go:hover:not(:disabled){color:var(--t2v-accent);border-color:color-mix(in srgb,var(--t2v-accent) 28%,var(--t2v-line));background:color-mix(in srgb,var(--t2v-accent) 9%,transparent)}
.t2v-head-actions .t2v-iconbtn:disabled{opacity:.38;cursor:default}
.t2v-head-actions .t2v-hint{white-space:nowrap;margin-right:3px}

/* 脚本输入框：只有聚焦时才在右上角浮出「放大编辑」，不占额外的行 */
.t2v-script-wrap{position:relative;display:flex;flex-direction:column}
.t2v-script-wrap .t2v-textarea{padding-right:92px}
.t2v-expand{position:absolute;top:8px;right:8px;z-index:2;display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 9px;border:1px solid var(--t2v-line);border-radius:999px;background:var(--t2v-surface);color:var(--t2v-muted);font-family:inherit;font-size:10px;line-height:1;letter-spacing:.01em;cursor:pointer;white-space:nowrap;opacity:0;visibility:hidden;pointer-events:none;transform:translateY(2px);transition:opacity .16s ease,transform .16s ease,visibility .16s ease,color .16s ease,border-color .16s ease}
.t2v-script-wrap:focus-within .t2v-expand{opacity:1;visibility:visible;pointer-events:auto;transform:none}
.t2v-expand:hover{color:var(--t2v-text);border-color:var(--t2v-line-3)}
.t2v-expand:focus-visible{outline:2px solid color-mix(in srgb,var(--t2v-accent) 62%,transparent);outline-offset:2px}

/* 放大脚本：整屏高的大字框，仍是同一份 clip.script */
.t2v-dialog.t2v-dialog-script{width:min(1060px,100%);height:min(900px,92vh);max-height:92vh}
.t2v-script-zoom-body{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:10px;overflow:hidden!important;padding:14px 18px 10px!important}
.t2v-textarea.t2v-script-zoom{flex:1 1 auto;width:100%;height:auto;min-height:0!important;resize:none;padding:16px 18px;font-size:14.5px!important;line-height:1.95!important;letter-spacing:.005em;background:rgba(255,255,255,.022)!important;scrollbar-color:#2e453c transparent}
.t2v-textarea.t2v-script-zoom:focus{background:var(--t2v-surface)!important;box-shadow:0 0 0 3px color-mix(in srgb,var(--t2v-accent) 10%,transparent)}
.t2v-script-zoom-foot{flex-wrap:wrap;padding:12px 18px 14px}
.t2v-script-count{font-family:var(--t2v-mono);font-size:10px;letter-spacing:.01em;color:var(--t2v-faint);white-space:nowrap;margin-right:2px}
@media (max-width:640px){
  .t2v-head-actions{width:100%;justify-content:flex-start;margin-left:0!important}
  .t2v-dialog.t2v-dialog-script{height:min(900px,calc(100dvh - 20px));max-height:calc(100dvh - 20px)}
}

/* ── 全片角色与角色参考 ─────────────────────────────── */
.t2v-work-meta .t2v-cast-entry{height:24px;padding:0 9px;gap:5px;font-size:10.5px;letter-spacing:.02em}
.t2v-work-meta .t2v-cast-entry svg{color:var(--t2v-accent)}
.t2v-clip-cast{position:absolute;left:6px;bottom:6px;display:flex;gap:2px;pointer-events:none}
.t2v-clip-cast img,.t2v-clip-cast i{width:19px;height:19px;border-radius:50%;object-fit:cover;border:1.5px solid rgba(3,8,7,.85);background:var(--t2v-surface-2);box-shadow:0 1px 4px rgba(0,0,0,.35)}
.t2v-clip-cast img+img,.t2v-clip-cast img+i,.t2v-clip-cast i+i{margin-left:-5px}
.t2v-clip-cast i{display:inline-flex;align-items:center;justify-content:center;color:var(--t2v-accent);font-style:normal;font-size:9px;font-weight:700;line-height:1}
.t2v-cast-clip{display:flex;flex-direction:column;gap:7px;margin-bottom:14px;padding:11px 12px;border:1px solid var(--t2v-line);border-radius:11px;background:rgba(255,255,255,.022)}
.t2v-cast-clip-head{display:flex;align-items:center;gap:8px}
.t2v-cast-clip-title{font-size:10.5px;font-weight:600;letter-spacing:.08em;color:var(--t2v-muted)}
.t2v-cast-manage{display:inline-flex;align-items:center;gap:5px;margin-left:auto;height:24px;padding:0 8px;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--t2v-muted);font:inherit;font-size:10.5px;cursor:pointer}
.t2v-cast-manage:hover{color:var(--t2v-text);border-color:var(--t2v-line);background:var(--t2v-surface-2)}
.t2v-cast-chips{display:flex;flex-wrap:wrap;gap:6px}
.t2v-cast-chip{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px 0 5px;border:1px solid var(--t2v-line);border-radius:999px;background:transparent;color:var(--t2v-muted);font:inherit;font-size:11.5px;cursor:pointer;transition:border-color .15s,background .15s,color .15s}
.t2v-cast-chip:hover{border-color:var(--t2v-line-3);color:var(--t2v-text)}
.t2v-cast-chip img,.t2v-cast-chip .t2v-cast-initial{width:23px;height:23px;border-radius:50%;object-fit:cover;flex:0 0 auto}
.t2v-cast-chip .t2v-cast-initial{display:inline-flex;align-items:center;justify-content:center;background:var(--t2v-surface-2);color:var(--t2v-muted);font-size:10px;font-weight:650}
.t2v-cast-chip[data-on="1"]{border-color:color-mix(in srgb,var(--t2v-accent) 50%,var(--t2v-line));background:color-mix(in srgb,var(--t2v-accent) 9%,transparent);color:var(--t2v-text)}
.t2v-cast-chip[data-on="1"] svg{color:var(--t2v-accent)}
.t2v-cast-clip-hint{margin:0!important}
.t2v-cast-summary{margin:0;font-size:10.5px;line-height:1.6;color:color-mix(in srgb,var(--t2v-ok) 58%,var(--t2v-text))}
.t2v-cast-warn{margin-top:0!important;padding:7px 10px;border:1px solid color-mix(in srgb,var(--t2v-warn) 38%,var(--t2v-line));border-radius:8px;font-size:11px}
.t2v-editor>.t2v-cast-topwarn{margin:0 0 12px!important}
.t2v-cast-mode{display:flex;flex-direction:column;gap:6px;padding:9px 10px;border:1px solid var(--t2v-line);border-radius:9px;background:var(--t2v-surface-2)}
.t2v-cast-mode-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.t2v-cast-clip-empty{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:11px;line-height:1.6;color:var(--t2v-muted)}
.t2v-cast-clip-empty .t2v-btn{height:28px;padding:0 10px;font-size:11px;margin-left:auto}
.t2v-cast-body{gap:12px}
.t2v-cast-toolbar{display:flex;align-items:flex-start;gap:10px 14px;flex-wrap:wrap}
.t2v-cast-toolbar .t2v-dialog-hint{flex:1 1 240px;margin:0;padding-top:3px}
.t2v-cast-toolbar-actions{display:flex;align-items:center;gap:7px;margin-left:auto;flex-wrap:wrap}
.t2v-cast-toolbar-actions .t2v-btn{height:30px;padding:0 11px;font-size:11.5px}
.t2v-cast-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:34px 20px;border:1px dashed var(--t2v-line-2);border-radius:12px;text-align:center;color:var(--t2v-muted)}
.t2v-cast-empty b{font-size:13px;color:var(--t2v-text)}
.t2v-cast-empty p{margin:0;max-width:480px;font-size:11.5px;line-height:1.7}
.t2v-cast-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:10px}
.t2v-cast-card{display:flex;flex-direction:column;gap:9px;padding:11px;border:1px solid var(--t2v-line);border-radius:12px;background:rgba(255,255,255,.022);min-width:0}
.t2v-cast-card-head{display:flex;align-items:flex-start;gap:9px}
.t2v-cast-avatar{width:42px;height:42px;flex:0 0 auto;border-radius:10px;overflow:hidden;background:var(--t2v-surface-2);display:flex;align-items:center;justify-content:center;color:var(--t2v-muted)}
.t2v-cast-avatar img{width:100%;height:100%;object-fit:cover;display:block}
.t2v-cast-card-id{min-width:0;flex:1 1 auto;display:flex;flex-direction:column;gap:3px}
.t2v-cast-card-name{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px}
.t2v-cast-badge{padding:1px 6px;border:1px solid var(--t2v-line-2);border-radius:999px;font-size:9.5px;font-weight:500;color:var(--t2v-muted);white-space:nowrap}
.t2v-cast-badge[data-series="1"]{border-color:color-mix(in srgb,var(--t2v-accent) 45%,var(--t2v-line));color:color-mix(in srgb,var(--t2v-accent) 74%,var(--t2v-text))}
.t2v-cast-used{font-size:10px;color:var(--t2v-faint);font-variant-numeric:tabular-nums}
.t2v-cast-card-tools{display:flex;align-items:center;gap:4px;flex:0 0 auto}
.t2v-cast-card-tools .t2v-btn{height:26px;padding:0 8px;font-size:10.5px;border-color:transparent;background:transparent;color:var(--t2v-muted)}
.t2v-cast-card-tools .t2v-btn:hover{border-color:var(--t2v-line-2);color:var(--t2v-text)}
.t2v-cast-card-tools .t2v-btn-danger{color:var(--t2v-hot)}
.t2v-cast-desc{margin:0;font-size:11px;line-height:1.65;color:var(--t2v-muted);word-break:break-word}
.t2v-cast-desc[data-empty="1"]{color:var(--t2v-faint);font-style:italic}
.t2v-cast-thumbs{display:flex;gap:5px;flex-wrap:wrap}
.t2v-cast-thumb{position:relative;display:block;width:54px;height:54px;border:1px solid var(--t2v-line);border-radius:8px;overflow:hidden;background:var(--t2v-surface-2)}
.t2v-cast-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.t2v-cast-thumb small{position:absolute;left:2px;bottom:2px;padding:0 4px;border-radius:4px;background:rgba(3,8,7,.8);color:var(--t2v-text);font-size:8px;line-height:1.5}
.t2v-cast-form{gap:12px}
.t2v-cast-form .t2v-titlefield{height:38px;font-size:13.5px}
.t2v-cast-form .t2v-cast-textarea{min-height:90px!important;font-size:12.5px!important;line-height:1.7!important}
.t2v-cast-refs-head{display:flex;align-items:center;gap:6px;margin-bottom:3px}
.t2v-cast-refs-head label{font-size:10px;letter-spacing:.05em;color:var(--t2v-faint)}
.t2v-cast-refcount{margin-left:auto;font-size:10px;color:var(--t2v-faint);font-variant-numeric:tabular-nums}
.t2v-cast-refgrid{display:flex;flex-wrap:wrap;gap:8px;margin-top:7px}
.t2v-cast-ref{position:relative;width:82px;height:82px;border:1px solid var(--t2v-line);border-radius:10px;overflow:hidden;background:var(--t2v-surface-2)}
.t2v-cast-ref>img{width:100%;height:100%;object-fit:cover;display:block}
.t2v-cast-primary{position:absolute;left:4px;bottom:4px;padding:1px 5px;border-radius:6px;background:rgba(3,8,7,.82);color:var(--t2v-text);font-size:8.5px;line-height:1.5}
.t2v-cast-refx{position:absolute;top:3px;right:3px;width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.18);border-radius:50%;background:rgba(3,8,7,.78);color:#fff;font:inherit;font-size:14px;line-height:1;cursor:pointer}
.t2v-cast-refx:hover{background:var(--t2v-hot)}
.t2v-cast-addref{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;width:82px;height:82px;padding:0 6px;border:1px dashed var(--t2v-line-2);border-radius:10px;background:transparent;color:var(--t2v-muted);font:inherit;font-size:9.5px;line-height:1.3;text-align:center;cursor:pointer}
.t2v-cast-addref:hover:not(:disabled){border-color:var(--t2v-line-3);color:var(--t2v-text);background:var(--t2v-surface-2)}
.t2v-cast-addref:disabled{opacity:.55;cursor:default}
.t2v-cast-series{display:flex;align-items:flex-start;gap:9px;padding:10px 11px;border:1px solid var(--t2v-line);border-radius:10px;background:var(--t2v-surface-2);font-size:11px;line-height:1.55;color:var(--t2v-muted);cursor:pointer}
.t2v-cast-series input{accent-color:var(--t2v-accent);margin:2px 0 0;flex:0 0 auto}
.t2v-cast-series b{display:block;font-size:11.5px;color:var(--t2v-text);font-weight:600}
.t2v-cast-series small{display:block;margin-top:1px;font-size:10.5px;color:var(--t2v-muted);line-height:1.55}
.t2v-cast-entry:focus-visible,.t2v-cast-chip:focus-visible,.t2v-cast-manage:focus-visible,.t2v-cast-refx:focus-visible,.t2v-cast-addref:focus-visible,.t2v-cast-series:focus-within{outline:2px solid color-mix(in srgb,var(--t2v-accent) 62%,transparent);outline-offset:2px}
@media (max-width:640px){
  .t2v-cast-grid{grid-template-columns:minmax(0,1fr)}
  .t2v-cast-toolbar-actions{margin-left:0}
  .t2v-cast-card-tools .t2v-btn{padding:0 6px}
  .t2v-cast-mode-head{align-items:flex-start;flex-direction:column}
  .t2v-cast-clip-empty .t2v-btn{margin-left:0}
}
`

    const providerName = (t, id) => (id === 'local' ? t('providerLocal') : id === 'dashscope' ? t('providerDashscope') : t('providerMinimax'))

    const money = (currency, value, digits = 2) => {
      const n = Number(value)
      if (!Number.isFinite(n)) return ''
      return `${currency === 'USD' ? 'US$' : '¥'}${n.toFixed(digits)}`
    }
    const unitMoney = (currency, value) => money(currency, value, currency === 'USD' ? 4 : 2)
    /** 模型 id → 文案键。文案键里不放点，免得被当成多级路径。 */
    const MODEL_LABEL_KEYS = {
      'MiniMax-H3': 'modelH3',
      'MiniMax-H3-Highspeed': 'modelH3Highspeed',
      'MiniMax-H3-Lite': 'modelH3Lite',
      'MiniMax-H3-Max': 'modelH3Max',
      'wan3.0-video': 'modelWan30',
      'wan3.0-video-prime': 'modelWan30Prime',
      'wan2.7-t2v': 'modelWan27',
    }
    /** 模型 id 走文案表；缺条目时退回 id，避免出现半句中文。 */
    const modelLabel = (t, id) => {
      const key = MODEL_LABEL_KEYS[id]
      const label = key ? t(key) : ''
      return label && label !== key ? label : String(id ?? '')
    }
    const modelName = (t, model) => (model ? modelLabel(t, model.id) : '')
    const estimateMoney = (estimate) => {
      if (!estimate) return ''
      const total = money(estimate.currency, estimate.amount, 2)
      if (estimate.currency === 'USD' && Number.isFinite(Number(estimate.cny))) {
        return `${total}（≈¥${Number(estimate.cny).toFixed(2)}）`
      }
      return total
    }

    const pad2 = (value) => String(value).padStart(2, '0')

    /** 秒 → m:ss：进度用时和作品总时长是同一套写法。 */
    const fmtClock = (seconds) => {
      const total = Math.max(0, Math.round(Number(seconds) || 0))
      return `${Math.floor(total / 60)}:${pad2(total % 60)}`
    }
    /** 任务用时是毫秒，换算成同一套 m:ss。 */
    const fmtElapsed = (ms) => fmtClock(Number(ms) / 1000)

    const fmtSeconds = (value) => {
      const n = Number(value)
      if (!Number.isFinite(n)) return ''
      return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1)
    }

    const fmtTime = (value) => {
      if (!value) return ''
      const date = new Date(value)
      return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
    }

    const fmtSize = (bytes) => {
      const value = Number(bytes)
      if (!Number.isFinite(value) || value <= 0) return ''
      return value >= 1024 * 1024 ? `${(value / 1024 / 1024).toFixed(1)} MB` : `${Math.round(value / 1024)} KB`
    }

    const ratioNumber = (value) => {
      const match = /^\s*(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)\s*$/.exec(String(value ?? ''))
      if (match === null) return null
      const width = Number(match[1])
      const height = Number(match[2])
      return width > 0 && height > 0 ? width / height : null
    }

    const aspectText = (width, height) => {
      const w = Math.round(Number(width))
      const h = Math.round(Number(height))
      if (!(w > 0 && h > 0)) return ''
      let a = w
      let b = h
      while (b) {
        const next = a % b
        a = b
        b = next
      }
      return `${Math.round(w / a)}:${Math.round(h / a)}`
    }

    const frameNumber = (frame) => {
      const width = Number(frame?.width)
      const height = Number(frame?.height)
      return width > 0 && height > 0 ? width / height : null
    }

    /**
     * 画框跟着画面走：选中的首帧/尾帧优先，其次才是成片或比例档。
     * 竖屏图进竖画框，横屏图进横画框，不再一律 16:9。
     */
    const previewAspect = (clip) => {
      const hasCast = (clip?.characterIds ?? []).length > 0
      const mode = clip?.generationMode === 'reference' || clip?.generationMode === 'frames'
        ? clip.generationMode
        : (hasCast ? 'reference' : '')
      // 参考模式不发送首尾帧，画框别再被保留的帧带偏；首尾帧模式才跟帧走。
      const frameAspect = mode === 'reference' ? null : (frameNumber(clip?.keyframe) ?? frameNumber(clip?.lastFrame))
      return frameAspect ?? ratioNumber(clip?.take?.ratio) ?? ratioNumber(clip?.ratio) ?? 16 / 9
    }

    /** 列表里的「上次改到什么时候」：比绝对时间更容易扫读。 */
    const fmtAgo = (t, value) => {
      const ts = Number(value)
      if (!Number.isFinite(ts) || ts <= 0) return ''
      const minutes = Math.floor((Date.now() - ts) / 60000)
      if (minutes < 1) return t('justNow')
      if (minutes < 60) return t('agoMinute').replace('{count}', String(minutes))
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return t('agoHour').replace('{count}', String(hours))
      return t('agoDay').replace('{count}', String(Math.floor(hours / 24)))
    }

    function PanelIcon(props) {
      const size = Number(props?.size) || 20
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none', 'aria-hidden': 'true',
        style: { display: 'block', flex: '0 0 auto' },
      },
        h('path', { d: 'M3.5 7h4M3.5 11h4M3.5 15h2.5', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
        h('rect', { x: 9.5, y: 5, width: 11, height: 14, rx: 3, stroke: 'currentColor', strokeWidth: 1.7 }),
        h('path', { d: 'M13.3 9.6v4.8l3.9-2.4z', fill: 'currentColor' }),
      )
    }

    const ICON_PATHS = {
      play: 'M8 5.4v13.2L19 12z',
      stop: 'M7 7h10v10H7z',
      plus: 'M12 5v14M5 12h14',
      download: 'M12 4v11m0 0 4.2-4.2M12 15l-4.2-4.2M5 19h14',
      left: 'M14.5 6 8.5 12l6 6',
      right: 'M9.5 6l6 6-6 6',
      grip: 'M9 6.5h.01M15 6.5h.01M9 12h.01M15 12h.01M9 17.5h.01M15 17.5h.01',
      down: 'M6 9.5l6 6 6-6',
      film: 'M4 6.5h16v11H4zM8 6.5v11M16 6.5v11M4 10h4M4 14h4M16 10h4M16 14h4',
      check: 'M5 12.5 10 17l9-10',
      trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12',
      grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
      users: 'M8.5 11.4a3.2 3.2 0 1 0 0-6.4a3.2 3.2 0 0 0 0 6.4M3 19.5c.4-3.1 2.8-5 5.5-5s5.1 1.9 5.5 5M16 5.5a2.9 2.9 0 0 1 0 5.8M17.7 14.8c1.8.5 3.1 2 3.4 4.4',
      image: 'M4 5h16v14H4zM8.5 9.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0M4.6 16.8l4.4-4.3 3.1 3 2.6-2.4 4.7 4.4',
      save: 'M5 4.5h9.4L19 9.1v10.4H5zM8.6 4.5v5h5.8v-5M8.6 19.5v-5.4h6.8v5.4',
      pencil: 'M5 19h3l9.5-9.5-3-3L5 16zM13.5 6.5l3 3',
      expand: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5',
      spark: 'M12 4.5l1.7 5.3L19 11.5l-5.3 1.7L12 18.5l-1.7-5.3L5 11.5l5.3-1.7z',
    }

    function Icon({ name, size = 16 }) {
      const path = ICON_PATHS[name] ?? ICON_PATHS.film
      return h('svg', {
        viewBox: '0 0 24 24',
        width: size,
        height: size,
        fill: name === 'play' || name === 'stop' ? 'currentColor' : 'none',
        'aria-hidden': 'true',
        style: { display: 'block', flex: '0 0 auto' },
      }, h('path', {
        d: path,
        stroke: name === 'play' || name === 'stop' ? 'none' : 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    /** 面板里的弹框：Esc 关闭、Tab 圈在框内、关闭后焦点回到触发点。 */
    function Dialog({ title, subtitle, wide, closeLabel, onClose, children, dialogClass }) {
      const ref = useRef(null)
      const backFocus = useRef(null)
      // onClose 每次父组件渲染都会换一个新函数；如果把它放进依赖，
      // 弹框会每敲一个字就重跑一次「聚焦第一个控件」，输入框会被抢焦点。
      const closeRef = useRef(onClose)
      closeRef.current = onClose
      useEffect(() => {
        backFocus.current = document.activeElement
        const timer = setTimeout(() => {
          const node = ref.current?.querySelector('[data-autofocus]')
            || ref.current?.querySelector('button, input, textarea, select, a[href]')
          if (node && typeof node.focus === 'function') node.focus()
        }, 40)
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            closeRef.current()
            return
          }
          if (event.key !== 'Tab') return
          const root = ref.current
          if (!root) return
          const nodes = Array.from(root.querySelectorAll(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex]:not([tabindex="-1"])',
          ))
          if (nodes.length === 0) return
          const first = nodes[0]
          const last = nodes[nodes.length - 1]
          const inside = root.contains(document.activeElement)
          if (event.shiftKey && (!inside || document.activeElement === first)) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          clearTimeout(timer)
          document.removeEventListener('keydown', onKeyDown, true)
          const back = backFocus.current
          backFocus.current = null
          if (back && typeof back.focus === 'function' && document.contains(back)) back.focus()
        }
      }, [])
      return h('div', {
        className: 't2v-modal',
        onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() },
      },
        h('div', {
          className: ['t2v-dialog', wide ? 't2v-dialog-wide' : '', dialogClass || ''].filter(Boolean).join(' '),
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': title,
          ref,
        },
          h('div', { className: 't2v-dialog-head' },
            h('div', null,
              h('h2', null, title),
              subtitle ? h('p', null, subtitle) : null,
            ),
            h('button', {
              type: 'button',
              className: 't2v-x',
              title: closeLabel,
              'aria-label': closeLabel,
              onClick: onClose,
            }, '×'),
          ),
          children,
        ),
      )
    }

    /** 关键帧缩略图：文件不在了就退回一个图标，别让破图标占着位置。 */
    function FrameImage({ src, alt }) {
      const [failed, setFailed] = useState(false)
      if (failed) {
        return h('span', { className: 't2v-thumb-fallback', 'aria-hidden': 'true' },
          h(Icon, { name: 'film', size: 13 }))
      }
      return h('img', { src, alt: alt || '', loading: 'lazy', onError: () => setFailed(true) })
    }

    /** 成片的参数胶囊：谁做的、多长、什么画幅、多大。adaptive 成片用实际视频的宽高出画幅。 */
    function MetaRow({ t, take, dims }) {
      if (!take) return null
      const pxW = Math.round(Number(dims?.width ?? take.width ?? take.videoWidth ?? 0))
      const pxH = Math.round(Number(dims?.height ?? take.height ?? take.videoHeight ?? 0))
      const dimsText = pxW > 0 && pxH > 0 ? `${pxW}×${pxH}` : ''
      const ratio = take.ratio && take.ratio !== 'adaptive' ? take.ratio : aspectText(pxW, pxH)
      const parts = [{ text: providerName(t, take.provider) }]
      if (take.model) parts.push({ text: modelLabel(t, take.model), title: take.model })
      if (take.duration) parts.push({ text: `${fmtSeconds(take.duration)}${t('seconds')}` })
      if (ratio) parts.push({ text: ratio })
      if (take.resolution) parts.push({ text: take.resolution })
      if (dimsText) parts.push({ text: dimsText })
      if (take.bytes) parts.push({ text: fmtSize(take.bytes) })
      return h('div', { className: 't2v-metas' },
        parts.map((part, index) => h('span', { key: index, className: 't2v-meta', title: part.title }, part.text)))
    }

    /** 轨道上的一格：缩略图 + 序号 + 标题 + 状态。它同时是「作品」的组成单位。 */
    function ClipCell({ t, clip, index, active, dragging, job, cast = [], onSelect, onGrab }) {
      const running = Boolean(job) && (job.status === 'running' || job.status === 'downloading')
      const failed = Boolean(job) && job.status === 'failed'
      const tone = running ? 'run' : failed ? 'fail' : clip.take ? 'ok' : 'draft'
      const castMembers = (clip.characterIds ?? [])
        .map((id) => cast.find((character) => character.id === id))
        .filter(Boolean)
      const status = running
        ? (job.status === 'downloading' ? t('statusDownloading') : t('statusRunning'))
        : failed
          ? t('statusFailed')
          : clip.take
            ? `${fmtSeconds(clip.take.duration)}${t('seconds')}`
            : t('clipDraft')
      const thumb = clip.take
        ? h('video', {
            src: `${clip.take.media}#t=0.1`,
            muted: true,
            playsInline: true,
            preload: 'metadata',
            'aria-hidden': 'true',
          })
        : clip.keyframe
          ? h('img', { src: clip.keyframe.url, alt: '', loading: 'lazy' })
          : clip.lastFrame
            ? h('img', { src: clip.lastFrame.url, alt: '', loading: 'lazy' })
            : null
      return h('button', {
        type: 'button',
        className: 't2v-clip',
        'data-on': active ? '1' : '0',
        'data-drag': dragging ? '1' : '0',
        'data-clip': clip.id,
        draggable: false,
        'aria-current': active ? 'true' : undefined,
        'aria-keyshortcuts': 'Alt+ArrowLeft Alt+ArrowRight',
        'aria-label': `${t('clipN').replace('{index}', String(index + 1))} · ${clip.title || t('clipUntitled')} · ${status}${castMembers.length > 0 ? ` · ${castMembers.map((character) => character.name).join('、')}` : ''}`,
        onClick: onSelect,
        onPointerDown: onGrab,
        // 缩略图是 <video>/<img>：先把浏览器原生的拖拽挡掉，排序拖动才归面板管。
        onDragStart: (event) => event.preventDefault(),
      },
        h('span', {
          className: 't2v-clip-thumb',
          'data-empty': thumb ? '0' : '1',
          style: { aspectRatio: String(previewAspect(clip)) },
        },
          thumb,
          h('span', { className: 't2v-clip-index' }, String(index + 1)),
          running ? h('span', { className: 't2v-clip-run' }, h('i', null)) : null,
          castMembers.length > 0
            ? h('span', { className: 't2v-clip-cast', title: castMembers.map((character) => character.name).join('、') },
                castMembers.slice(0, 3).map((character) => (character.refs?.[0]
                  ? h('img', { key: character.id, src: character.refs[0].url, alt: '' })
                  : h('i', { key: character.id, className: 't2v-clip-cast-initial' }, character.name.slice(0, 1)))))
            : null,
        ),
        h('span', {
          className: 't2v-clip-title',
          'data-empty': clip.title ? '0' : '1',
        }, clip.title || t('clipUntitled')),
        h('span', { className: 't2v-clip-meta', 'data-tone': tone },
          h('i', { 'aria-hidden': 'true' }),
          status,
        ),
      )
    }

    /** 参考视频里的一段：关键帧、标题、脚本、台词，一个动作——加入作品。 */
    function ShotCard({ t, shot, busy, locked, inWork, onAdd, aspect }) {
      const range = `${fmtSeconds(shot.start)}–${fmtSeconds(shot.end)}${t('seconds')}`
      return h('article', { className: 't2v-shot' },
        h('div', { className: 't2v-shot-frame', style: aspect ? { aspectRatio: String(aspect) } : undefined },
          h('img', { src: shot.keyframeUrl, alt: '', loading: 'lazy' }),
          h('span', { className: 't2v-shot-index' }, String(shot.index + 1)),
          h('span', { className: 't2v-shot-time' }, range),
        ),
        h('div', { className: 't2v-shot-body' },
          h('div', { className: 't2v-shot-head' },
            h('div', { className: 't2v-shot-title', 'data-empty': shot.title ? '0' : '1' },
              shot.title || t('shotUntitled').replace('{index}', String(shot.index + 1))),
            shot.role ? h('span', { className: 't2v-shot-role', title: shot.note || '' }, shot.role) : null,
          ),
          shot.note ? h('div', { className: 't2v-shot-note' }, shot.note) : null,
          h('p', {
            className: 't2v-shot-script',
            'data-error': shot.error ? '1' : '0',
            title: shot.script || '',
          },
            shot.error ? `${t('shotFailed')}${shot.error}` : (shot.script || t('shotNoScript'))),
          shot.dialogue
            ? h('div', { className: 't2v-shot-line' },
                h('span', { className: 't2v-shot-line-k' }, t('lineLabel')),
                h('span', null, shot.dialogue))
            : shot.hasSpeech
              ? h('div', { className: 't2v-shot-line', 'data-empty': '1' }, t('speechOnly'))
              : null,
          h('div', { className: 't2v-shot-foot' },
            h('button', {
              type: 'button', className: 't2v-btn t2v-btn-primary',
              disabled: Boolean(locked) || Boolean(inWork),
              onClick: () => onAdd(shot),
            }, inWork ? t('inWork') : busy ? t('adding') : t('addToWork')),
            h('a', {
              className: 't2v-btn',
              href: shot.clipUrl,
              download: `shot-${shot.index + 1}.mp4`,
              style: { textDecoration: 'none' },
            }, t('exportShot')),
          ),
        ),
      )
    }

    function ReferenceRecord({ t, item, open, retrying, shotBusy, isShotInWork, onToggle, onRetry, onDelete, onAddShot, onAddAll }) {
      const stage = item.status === 'running'
        ? item.stage === 'compose' ? t('stageCompose')
          : item.stage === 'detect' ? t('stageDetect')
            : item.stage === 'frames' ? t('stageFrames')
              : item.stage === 'transcribe' ? t('stageTranscribe')
                : item.stage === 'analyze' ? t('stageAnalyze')
                : item.stage === 'overview' ? t('stageOverview')
                  : t('statusRunning')
        : ''
      const done = (item.shots ?? []).filter((shot) => shot.title && shot.script).length
      const segments = Number(item.segments) || (item.shots ?? []).length
      const canAdd = item.status === 'succeeded' && (item.shots ?? []).length > 0
      const sources = Array.isArray(item.sources) ? item.sources : []
      const sourceLabel = { video: t('srcVideo'), audio: t('srcAudio'), subtitle: t('srcSubtitle') }
      const sourceBits = ['video', 'audio', 'subtitle']
        .map((kind) => [kind, sources.filter((source) => source.kind === kind).length])
        .filter(([, count]) => count > 0)
        .map(([kind, count]) => `${sourceLabel[kind]} ${count}`)
      const transcriptCount = Array.isArray(item.transcript) ? item.transcript.length : 0
      const statusText = item.status === 'draft' ? t('draftStatus')
        : item.status === 'running' ? t('statusRunning')
          : item.status === 'failed' ? t('statusFailed')
            : item.analyze ? `${done}/${segments}` : t('splitOnly')
      return h('div', { className: 't2v-ref-record', 'data-on': open ? '1' : '0' },
        h('div', { className: 't2v-ref-head' },
          h('button', {
            type: 'button', className: 't2v-ref-toggle',
            'aria-expanded': open ? 'true' : 'false',
            onClick: onToggle,
          },
            h('span', { className: 't2v-ref-name', title: item.name }, item.name),
            h('span', { className: 't2v-ref-meta' },
              `${t('segmentsCount').replace('{count}', String(segments))}`
              + `${sourceBits.length ? ` · ${sourceBits.join(' · ')}` : ''}`),
            transcriptCount > 0
              ? h('span', { className: 't2v-ref-tag', 'data-state': 'succeeded' },
                  t('transcriptCount').replace('{count}', String(transcriptCount)))
              : null,
            transcriptCount > 0
              ? h('span', {
                  className: 't2v-ref-tag',
                  title: item.transcriptSource === 'speech-to-text' ? t('transcriptLocal') : t('transcriptSubtitle'),
                }, item.transcriptSource === 'speech-to-text' ? t('transcriptLocal') : t('transcriptSubtitle'))
              : null,
            h('span', { className: 't2v-ref-tag', 'data-state': item.status }, statusText),
          ),
          h('div', { className: 't2v-ref-actions' },
            canAdd
              ? h('button', {
                  type: 'button', className: 't2v-btn',
                  disabled: Boolean(shotBusy),
                  onClick: () => onAddAll(item),
                }, t('addAllShots'))
              : null,
            item.status === 'failed'
              ? h('button', {
                  type: 'button', className: 't2v-btn',
                  disabled: Boolean(retrying),
                  onClick: onRetry,
                }, retrying ? t('retrying') : t('retry'))
              : null,
            h('button', {
              type: 'button', className: 't2v-btn t2v-btn-danger',
              onClick: onDelete,
            }, t('delete')),
          ),
        ),
        open
          ? h('div', { className: 't2v-ref-body' },
              item.status === 'draft'
                ? h('div', null,
                    h('p', { className: 't2v-ref-note' }, t('draftHint')),
                    sources.length
                      ? h('ul', { className: 't2v-ref-sources' },
                          sources.map((source) => h('li', { key: source.id ?? source.file },
                            `${sourceLabel[source.kind] ?? source.kind} · ${source.name}`)))
                      : null,
                  )
                : item.status === 'running'
                ? h('div', { className: 't2v-ref-progress' },
                    h('div', { className: 't2v-progress-top' },
                      h('i', { className: 't2v-spin' }),
                      h('b', null, stage),
                      h('span', null, `${done}/${segments}`),
                    ),
                    h('div', { className: 't2v-bar' }, h('i')),
                  )
                : item.status === 'failed'
                  ? h('div', { className: 't2v-bad', role: 'alert', style: { marginTop: '10px' } },
                      `${t('errorPrefix')}${item.error || t('unknownReason')}${item.hint ? `\n${item.hint}` : ''}`)
                  : h('div', null,
                      item.overview
                        ? h('div', { className: 't2v-ref-overview' },
                            h('b', null, t('overviewTitle')),
                            h('p', null, item.overview))
                        : null,
                      item.analysis
                        ? h('p', { className: 't2v-ref-note' },
                            `${t('analysisModel')} · ${item.analysis.provider}/${item.analysis.model}`)
                        : h('p', { className: 't2v-ref-note' }, t('splitHint')),
                      item.transcriptError
                        ? h('p', { className: 't2v-ref-note' }, item.transcriptError)
                        : null,
                      item.analysisError
                        ? h('div', { className: 't2v-ref-warn', role: 'status' },
                            t('analysisFailed').replace('{error}', item.analysisError))
                        : null,
                      h('div', { className: 't2v-shots' },
                        (item.shots ?? []).map((shot) => h(ShotCard, {
                          key: shot.index,
                          t,
                          shot,
                          aspect: Number(item.width) > 0 && Number(item.height) > 0 ? item.width / item.height : null,
                          inWork: isShotInWork(shot),
                          busy: shotBusy === `${item.id}:${shot.index}`,
                          locked: Boolean(shotBusy),
                          onAdd: onAddShot,
                        })),
                      ),
                    ),
            )
          : null,
      )
    }

    /**
     * 作品列表卡片的封面：先用关键帧（一张图，一定画得出来），
     * 没有关键帧才拿成片当缩略图（video 只读元数据，不播），最后退回占位图标。
     */
    function WorkCover({ work }) {
      const clips = work.clips ?? []
      const withTake = clips.find((entry) => entry.take?.media) ?? null
      const withFrame = clips.find((entry) => entry.keyframe?.url)
        ?? clips.find((entry) => entry.lastFrame?.url) ?? null
      const [failed, setFailed] = useState(false)
      if (withFrame) {
        const src = withFrame.keyframe?.url ?? withFrame.lastFrame?.url
        return h('div', { className: 't2v-workcard-media' },
          h('img', {
            className: 't2v-workcard-bg', src, alt: '', 'aria-hidden': 'true', loading: 'lazy',
          }),
          h(FrameImage, { src }),
        )
      }
      if (withTake && !failed) {
        return h('video', {
          className: 't2v-workcard-video',
          src: withTake.take.media,
          muted: true,
          playsInline: true,
          preload: 'metadata',
          'aria-hidden': 'true',
          tabIndex: -1,
          onError: () => setFailed(true),
        })
      }
      return h('span', { className: 't2v-workcard-fallback', 'aria-hidden': 'true' }, h(Icon, { name: 'film', size: 24 }))
    }

    /** 卡片只读统计：片段数、成片数、总时长，跟工作台用的是同一份数据形状。 */
    function workStats(work) {
      const clips = work.clips ?? []
      return {
        clips: clips.length,
        ready: clips.filter((entry) => entry.take).length,
        seconds: clips.reduce((sum, entry) => sum + (Number(entry.take?.duration) || 0), 0),
      }
    }

    /** 作品列表页：所有作品一屏看完，点卡片回到工作台。 */
    function WorksBoard({ t, works, activeId, limit, busy, error, onBack, onOpen, onNew, onRename, onDelete }) {
      const [renamingId, setRenamingId] = useState('')
      const [draft, setDraft] = useState('')
      const settled = useRef(false)

      const startRename = (work) => {
        settled.current = false
        setRenamingId(work.id)
        setDraft(work.title || '')
      }
      // Enter 和失焦都会结束重命名：第一次结束之后的调用直接忽略，避免重复落盘。
      const finishRename = (save) => {
        if (settled.current) return
        settled.current = true
        const id = renamingId
        const title = draft.trim().slice(0, 60)
        setRenamingId('')
        if (!save || !id || !title) return
        const current = works.find((item) => item.id === id)
        if (!current || title === (current.title || '')) return
        const pending = onRename(id, title)
        // 落盘失败时别把输入吞掉：把那一行重新打开，草稿还在，改一下就能重试。
        if (pending && typeof pending.then === 'function') {
          void pending.then((ok) => {
            if (ok !== false) return
            settled.current = false
            setRenamingId(id)
            setDraft(title)
          })
        }
      }

      const card = (work) => {
        const stats = workStats(work)
        const renaming = renamingId === work.id
        const title = work.title || t('workUntitled')
        const hasCover = (work.clips ?? []).some((entry) => entry.keyframe?.url || entry.lastFrame?.url || entry.take?.media)
        return h('div', {
          key: work.id,
          className: 't2v-workcard',
          'data-on': work.id === activeId ? '1' : '0',
        },
          renaming
            ? null
            : h('button', {
                type: 'button',
                className: 't2v-workcard-hit',
                onClick: () => onOpen(work.id),
                'aria-label': `${t('openWork')} · ${title}`,
              }),
          h('div', {
            className: 't2v-workcard-cover',
            'data-empty': hasCover ? '0' : '1',
          },
            h(WorkCover, { work }),
            h('span', { className: 't2v-workcard-count' }, String(stats.clips)),
          ),
          h('div', { className: 't2v-workcard-body' },
            renaming
              ? h('input', {
                  className: 't2v-rename-input',
                  value: draft,
                  maxLength: 60,
                  placeholder: t('workTitlePlaceholder'),
                  'aria-label': t('renameWork'),
                  autoFocus: true,
                  onChange: (event) => setDraft(event.target.value.slice(0, 60)),
                  onBlur: () => finishRename(true),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      finishRename(true)
                    } else if (event.key === 'Escape') {
                      event.preventDefault()
                      // 只取消重命名，别让 Esc 继续冒泡到列表页的「返回工作台」。
                      event.stopPropagation()
                      finishRename(false)
                    }
                  },
                })
              : h('div', { className: 't2v-workcard-titleline' },
                  h('span', { className: 't2v-workcard-title' }, title),
                  work.id === activeId ? h('span', { className: 't2v-workcard-flag' }, t('currentWork')) : null,
                ),
            h('div', { className: 't2v-workcard-meta' },
              h('span', null, `${stats.clips} ${t('clipCount')}`),
              // 空作品不摆「— · takes 0/0」：没有片段时这两项没有信息量。
              stats.clips > 0 ? h('i', null, '·') : null,
              stats.clips > 0 ? h('span', null, stats.seconds > 0 ? fmtClock(stats.seconds) : '—') : null,
              stats.clips > 0 ? h('i', null, '·') : null,
              stats.clips > 0 ? h('span', null, `${t('readyCount')} ${stats.ready}/${stats.clips}`) : null,
            ),
            renaming ? null : h('div', { className: 't2v-workcard-time' }, fmtAgo(t, work.updatedAt)),
          ),
          renaming
            ? null
            : h('div', { className: 't2v-workcard-tools' },
                h('button', {
                  type: 'button', className: 't2v-iconbtn',
                  title: t('renameWork'), 'aria-label': t('renameWork'),
                  onClick: () => startRename(work),
                }, h(Icon, { name: 'pencil', size: 14 })),
                h('button', {
                  type: 'button', className: 't2v-iconbtn',
                  title: t('deleteWork'), 'aria-label': t('deleteWork'),
                  onClick: () => onDelete(work),
                }, h(Icon, { name: 'trash', size: 14 })),
              ),
        )
      }

      // 当前作品永远第一张：进列表先回答「我现在在哪个作品」这个问题。
      const ordered = [...works].sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId))
      const limited = works.length >= limit
      return h('section', { className: 't2v-works', 'aria-label': t('worksTitle') },
        h('div', { className: 't2v-works-head' },
          h('button', { type: 'button', className: 't2v-btn t2v-works-back', onClick: onBack },
            h(Icon, { name: 'left', size: 14 }),
            t('backToWorkbench'),
          ),
          h('div', { className: 't2v-works-id' },
            h('h2', null, t('worksTitle')),
            h('span', null, t('worksSummary').replace('{count}', String(works.length))),
          ),
          works.length === 0
            ? null
            : h('button', {
                type: 'button',
                className: 't2v-btn t2v-btn-primary',
                disabled: limited || busy,
                title: limited ? t('worksLimit').replace('{count}', String(limit)) : '',
                onClick: onNew,
              },
                h(Icon, { name: 'plus', size: 14 }),
                t('newWork'),
              ),
        ),

        // 创建 / 重命名 / 删除都可能失败，列表页自己得说一声，别让按钮看起来「点了没反应」。
        error ? h('div', { className: 't2v-bad', role: 'alert' }, `${t('errorPrefix')}${error}`) : null,
        works.length === 0
          ? h('div', { className: 't2v-empty' },
              h(Icon, { name: 'film', size: 30 }),
              h('b', null, t('worksEmptyTitle')),
              h('span', null, t('worksEmptyHint')),
              h('div', { className: 't2v-empty-actions' },
                h('button', { type: 'button', className: 't2v-btn t2v-btn-primary', onClick: onNew }, t('newWork')),
              ),
            )
          : h('div', { className: 't2v-works-grid' }, ordered.map(card)),
      )
    }

    // 按住多久算「要排序」、指针挪多远算「在滑轨道」、贴边多宽开始自动滚动。
    const CLIP_HOLD_MS = 420
    // 触屏上按住会漂：用直线距离，16px 以内都还当「没动」。
    const CLIP_SLOP_PX = 16
    // 鼠标/触控笔按下就挪：越过几个像素就该是排序，不必先按住等 0.4 秒。
    const CLIP_DRAG_START_PX = 5
    const CLIP_EDGE_PX = 42

    const stopClipGesture = (gesture) => {
      if (gesture.timer) clearTimeout(gesture.timer)
      gesture.timer = 0
      if (gesture.raf) cancelAnimationFrame(gesture.raf)
      gesture.raf = 0
      document.removeEventListener('pointermove', gesture.onMove)
      document.removeEventListener('pointerup', gesture.onUp)
      document.removeEventListener('pointercancel', gesture.onAbort)
      document.removeEventListener('touchmove', gesture.onTouch)
      document.removeEventListener('contextmenu', gesture.onContext)
      document.removeEventListener('keydown', gesture.onKey, true)
      window.removeEventListener('blur', gesture.onAbort)
    }

    /**
     * 片段排序只靠拖动：鼠标按下后挪过几个像素就进入拖动，横向拖到新位置，松手才写盘；
     * 触屏上「按下就挪」是滑轨道，所以要按住约 0.4 秒才算拖动。
     * 短按仍然是选中；按住后没挪动就松手也不算拖动。
     * 落点跟「进入拖动时量下的格子中心」比，格子边拖边换位也不会互相追赶。
     */
    function useClipReorder({ clips, stripRef, commit }) {
      const [draft, setDraft] = useState(null) // { clipId, index, active }
      const gestureRef = useRef(null)
      const ignoreClickRef = useRef({ clipId: '', until: 0 })
      // 落盘在飞的时候别再开一次拖动/键盘移动，否则两次排序的落点会互相盖掉。
      const busyRef = useRef(false)

      // 拖到一半就按新顺序渲染，松手前已经能看到结果。
      const order = useMemo(() => {
        if (!draft) return clips
        const from = clips.findIndex((item) => item.id === draft.clipId)
        if (from < 0) return clips
        const next = clips.slice()
        const [moved] = next.splice(from, 1)
        next.splice(Math.max(0, Math.min(draft.index, next.length)), 0, moved)
        return next
      }, [clips, draft])

      // 换位后的 FLIP：位置量取发生在 setDraft 之前（见 queueDraft），
      // React 把 DOM 排成新顺序后，在绘制前把卡片从旧位置平滑移到新位置。
      useLayoutEffect(() => {
        const gesture = gestureRef.current
        if (!gesture || !gesture.flipPrev) return
        const before = gesture.flipPrev
        gesture.flipPrev = null
        const reduce = typeof window !== 'undefined' && window.matchMedia
          && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (reduce) return
        for (const node of gesture.strip.querySelectorAll('.t2v-clip')) {
          const old = before.get(node.getAttribute('data-clip'))
          if (!old) continue
          const now = node.getBoundingClientRect()
          const dx = old.left - now.left
          const dy = old.top - now.top
          if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue
          node.animate([
            { transform: `translate3d(${dx}px,${dy}px,0)` },
            { transform: 'translate3d(0,0,0)' },
          ], { duration: 360, easing: 'cubic-bezier(.3,.9,.3,1)' })
        }
      }, [order])

      /** 先把旧位置量下来，再更新预览顺序；渲染提交后由 useLayoutEffect 完成 FLIP。 */
      const queueDraft = (gesture, index) => {
        const strip = gesture.strip
        for (const node of strip.querySelectorAll('.t2v-clip')) {
          for (const animation of node.getAnimations ? node.getAnimations() : []) {
            try { animation.finish() } catch { /* finish 可能对某些动画抛错，忽略 */ }
          }
        }
        const before = new Map()
        for (const node of strip.querySelectorAll('.t2v-clip')) {
          before.set(node.getAttribute('data-clip'), node.getBoundingClientRect())
        }
        gesture.flipPrev = before
        setDraft({ clipId: gesture.clipId, index, active: true })
      }

      /** 胶片被拎起来以后跟着指针：轻微放大 + 随速度轻轻侧倾。 */
      const paintClipGhost = (gesture) => {
        const ghost = gesture.ghost
        if (!ghost) return
        const x = gesture.lastX - gesture.grabDx
        const y = gesture.lastY - gesture.grabDy
        const tilt = gesture.vx ? Math.max(-5, Math.min(5, gesture.vx * 3)) : 0
        ghost.style.transform = `translate3d(${x}px,${y}px,0) rotate(${tilt.toFixed(2)}deg) scale(1.045)`
      }

      const moveTo = (clipId, index, from) => {
        if (index === from) {
          setDraft(null)
          return Promise.resolve(false)
        }
        setDraft({ clipId, index, active: false })
        busyRef.current = true
        return Promise.resolve(commit(clipId, index))
          .catch(() => false)
          .finally(() => {
            busyRef.current = false
            setDraft(null)
          })
      }

      /** 指针落到第几格：拿按下时量下的格子中心比，滚动条挪多少就补多少。 */
      const indexAt = (gesture, clientX) => {
        const rect = gesture.strip.getBoundingClientRect()
        const x = clientX - rect.left + gesture.strip.scrollLeft
        let index = 0
        for (const center of gesture.centers) if (x > center) index += 1
        return Math.max(0, Math.min(index, gesture.count - 1))
      }

      /** 指针停在轨道边缘时自己接着滚：不用来回甩鼠标也能把远处片段拖到跟前。 */
      const autoScroll = (gesture) => {
        gesture.raf = 0
        if (!gesture.active || !gesture.scrollDir) return
        const strip = gesture.strip
        const before = strip.scrollLeft
        strip.scrollLeft += gesture.scrollDir * 14
        if (strip.scrollLeft === before) return // 已经到头
        const index = indexAt(gesture, gesture.lastX)
        if (index !== gesture.index) {
          gesture.index = index
          queueDraft(gesture, index)
        }
        gesture.raf = requestAnimationFrame(() => autoScroll(gesture))
      }

      /** 松手（或 Esc 取消）时，让那张被拿起来的胶片落到槽里再收掉。 */
      const settleGhost = (gesture, rect) => new Promise((resolve) => {
        const ghost = gesture.ghost
        if (!ghost) { resolve(); return }
        const reduce = typeof window !== 'undefined' && window.matchMedia
          && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (reduce) {
          ghost.remove()
          gesture.ghost = null
          resolve()
          return
        }
        const from = ghost.style.transform || getComputedStyle(ghost).transform
        const to = `translate3d(${rect.left}px,${rect.top}px,0) rotate(0deg) scale(1)`
        const animation = ghost.animate([{ transform: from }, { transform: to }], {
          duration: 260, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'both',
        })
        Promise.resolve(animation.finished).catch(() => {}).then(() => {
          ghost.remove()
          gesture.ghost = null
          resolve()
        })
      })

      const finish = (gesture, drop) => {
        if (gestureRef.current !== gesture) return
        stopClipGesture(gesture)
        if (!gesture.active) {
          gestureRef.current = null
          setDraft(null) // 还没进入拖动，什么也没发生
          return
        }
        for (const item of gesture.strip.querySelectorAll('.t2v-clip')) {
          for (const animation of item.getAnimations ? item.getAnimations() : []) {
            try { animation.finish() } catch { /* ignore */ }
          }
        }
        const landed = drop && gesture.index !== gesture.from
        if (landed) {
          // 松手后浏览器还会补一个 click：刚拖的那个片段这时不算点选，别的片段照常点。
          ignoreClickRef.current = { clipId: gesture.clipId, until: Date.now() + 400 }
        }
        if (!drop) {
          // 取消：先把顺序还回去，再把胶片送回它原来的位置。
          gesture.flipPrev = null
          setDraft(null)
          void settleGhost(gesture, gesture.startRect).then(() => { gestureRef.current = null })
          return
        }
        const node = gesture.node
          || [...gesture.strip.querySelectorAll('.t2v-clip')]
            .find((item) => item.getAttribute('data-clip') === gesture.clipId)
        const rect = node ? node.getBoundingClientRect() : gesture.startRect
        void settleGhost(gesture, rect).then(() => {
          gestureRef.current = null
          if (landed) void moveTo(gesture.clipId, gesture.index, gesture.from)
          else setDraft(null) // 原地松手：顺序没变，click 照常选中
        })
      }

      /**
       * 进入拖动：先把剩下几格的中心量下来，再切到预览顺序。
       * 鼠标一挪就进来，触屏要按住够久才进来——两条路都走这里。
       */
      const activate = (gesture) => {
        if (gesture.active) return
        const strip = gesture.strip
        const rect = strip.getBoundingClientRect()
        // 一次量下每格的原始中心（内容坐标，滚动也不影响），后面只拿这些比。
        gesture.centers = [...strip.querySelectorAll('.t2v-clip')]
          .filter((node) => node.getAttribute('data-clip') !== gesture.clipId)
          .map((node) => {
            const box = node.getBoundingClientRect()
            return box.left - rect.left + strip.scrollLeft + box.width / 2
          })
        const node = [...strip.querySelectorAll('.t2v-clip')]
          .find((item) => item.getAttribute('data-clip') === gesture.clipId)
        if (node) {
          const box = node.getBoundingClientRect()
          gesture.node = node
          gesture.startRect = box
          gesture.grabDx = gesture.lastX - box.left
          gesture.grabDy = gesture.lastY - box.top
          const ghost = node.cloneNode(true)
          ghost.removeAttribute('data-clip')
          ghost.removeAttribute('data-drag')
          ghost.removeAttribute('data-on')
          ghost.removeAttribute('aria-current')
          ghost.setAttribute('aria-hidden', 'true')
          ghost.setAttribute('tabindex', '-1')
          ghost.classList.add('t2v-clip-ghost')
          ghost.style.width = `${box.width}px`
          ghost.style.height = `${box.height}px`
          ;(strip.closest('.t2v-root') || document.body).appendChild(ghost)
          gesture.ghost = ghost
        }
        gesture.vx = 0
        gesture.lastT = performance.now()
        gesture.active = true
        setDraft({ clipId: gesture.clipId, index: gesture.index, active: true })
        paintClipGhost(gesture)
      }

      const start = (event, clipId) => {
        if (event.button !== 0 || gestureRef.current || busyRef.current) return
        const strip = stripRef.current
        if (!strip) return
        const from = clips.findIndex((item) => item.id === clipId)
        if (from < 0) return
        const gesture = {
          clipId,
          pointerId: event.pointerId,
          pointerType: event.pointerType || 'mouse',
          startX: event.clientX,
          startY: event.clientY,
          from,
          index: from,
          count: clips.length,
          active: false,
          timer: 0,
          centers: [],
          strip,
          lastX: event.clientX,
          lastY: event.clientY,
          lastT: performance.now(),
          vx: 0,
          ghost: null,
          node: null,
          startRect: null,
          grabDx: 0,
          grabDy: 0,
          flipPrev: null,
          scrollDir: 0,
          raf: 0,
        }
        gesture.onMove = (move) => {
          if (move.pointerId !== gesture.pointerId) return
          if (!gesture.active) {
            const moved = Math.hypot(move.clientX - gesture.startX, move.clientY - gesture.startY)
            if (gesture.pointerType === 'touch') {
              // 触屏上「按下就挪」是滑轨道，只有按住够久才算排序；一旦滑起来就放弃这次手势。
              if (moved > CLIP_SLOP_PX) finish(gesture, false)
              return
            }
            // 鼠标/触控笔没有「拖动滚轨道」这个手势：挪过阈值就是排序，立刻进入拖动。
            if (moved <= CLIP_DRAG_START_PX) return
            gesture.lastX = move.clientX
            gesture.lastY = move.clientY
            gesture.lastT = performance.now()
            gesture.vx = 0
            activate(gesture)
          } else {
            const now = performance.now()
            const dt = Math.max(1, now - gesture.lastT)
            gesture.vx = gesture.vx * 0.55 + ((move.clientX - gesture.lastX) / dt) * 0.45
            gesture.lastT = now
            gesture.lastX = move.clientX
            gesture.lastY = move.clientY
            paintClipGhost(gesture)
          }
          move.preventDefault()
          const rect = strip.getBoundingClientRect()
          // 指针进了两侧边缘带就持续滚；之后每帧自己滚，不用每动一下才滚一点。
          gesture.scrollDir = move.clientX < rect.left + CLIP_EDGE_PX ? -1
            : move.clientX > rect.right - CLIP_EDGE_PX ? 1 : 0
          const index = indexAt(gesture, move.clientX)
          if (index !== gesture.index) {
            gesture.index = index
            queueDraft(gesture, index)
          }
          if (gesture.scrollDir && !gesture.raf) gesture.raf = requestAnimationFrame(() => autoScroll(gesture))
        }
        gesture.onUp = (up) => { if (up.pointerId === gesture.pointerId) finish(gesture, true) }
        gesture.onAbort = () => finish(gesture, false)
        // 触屏上按住会开始滚轨道：进了拖动就拦住滚动；还没进拖动就放行。
        gesture.onTouch = (touch) => { if (gesture.active) touch.preventDefault() }
        // 手机长按到 500 毫秒上下会弹系统菜单：已经进入拖动了就别弹。
        gesture.onContext = (context) => { if (gesture.active) context.preventDefault() }
        gesture.onKey = (key) => {
          if (!gesture.active || key.key !== 'Escape') return
          key.preventDefault()
          key.stopPropagation()
          finish(gesture, false)
        }
        gesture.timer = setTimeout(() => {
          gesture.timer = 0
          activate(gesture)
        }, CLIP_HOLD_MS)
        gestureRef.current = gesture
        document.addEventListener('pointermove', gesture.onMove)
        document.addEventListener('pointerup', gesture.onUp)
        document.addEventListener('pointercancel', gesture.onAbort)
        document.addEventListener('touchmove', gesture.onTouch, { passive: false })
        document.addEventListener('contextmenu', gesture.onContext)
        document.addEventListener('keydown', gesture.onKey, true)
        window.addEventListener('blur', gesture.onAbort)
      }

      useEffect(() => () => {
        const gesture = gestureRef.current
        if (gesture) {
          stopClipGesture(gesture)
          if (gesture.ghost) gesture.ghost.remove()
        }
      }, [])

      return {
        order,
        active: Boolean(draft?.active),
        dragId: draft?.active ? draft.clipId : '',
        start,
        ignoreClick: (clipId) => (
          ignoreClickRef.current.until > Date.now() && ignoreClickRef.current.clipId === clipId
        ),
        move: (clipId, index) => {
          if (gestureRef.current || busyRef.current) return Promise.resolve(false)
          const from = clips.findIndex((item) => item.id === clipId)
          if (from < 0 || index < 0 || index >= clips.length) return Promise.resolve(false)
          return moveTo(clipId, index, from)
        },
      }
    }

    function Workbench({ t, lang }) {
      const [state, setState] = useState(null)
      const [works, setWorks] = useState([])
      const [activeWorkId, setActiveWorkId] = useState(() => {
        try {
          const stored = [WORK_KEY, ...LEGACY_WORK_KEYS].map((key) => localStorage.getItem(key)).find(Boolean) || ''
          if (stored) localStorage.setItem(WORK_KEY, stored)
          return stored
        } catch { return '' }
      })
      const [selectedClipId, setSelectedClipId] = useState('')
      const [loadError, setLoadError] = useState('')
      const [hostOutdated, setHostOutdated] = useState(false)
      const [actionError, setActionError] = useState('')
      const [notice, setNotice] = useState('')
      const [dirty, setDirty] = useState(false)
      const [titleDirty, setTitleDirty] = useState(false)
      const [savedAt, setSavedAt] = useState(0)
      const [view, setView] = useState('work')
      const [saveBusy, setSaveBusy] = useState(false)
      const [clipSaveBusy, setClipSaveBusy] = useState(false)
      const [createBusy, setCreateBusy] = useState(false)
      const [submitBusy, setSubmitBusy] = useState(false)
      const [mergeBusy, setMergeBusy] = useState(false)
      const [pending, setPending] = useState({})
      const [menu, setMenu] = useState('')
      const [editorTab, setEditorTab] = useState('script')
      const [scriptOpen, setScriptOpen] = useState(false)
      const [addOpen, setAddOpen] = useState(false)
      const [libraryOpen, setLibraryOpen] = useState(false)
      const [refOpen, setRefOpen] = useState(false)
      const [playAt, setPlayAt] = useState(-1)
      const [playerDims, setPlayerDims] = useState(null)
      const [takeBusy, setTakeBusy] = useState('')
      const [keyOpen, setKeyOpen] = useState(false)
      const [keyValue, setKeyValue] = useState('')
      const [keyBusy, setKeyBusy] = useState(false)
      const [keyError, setKeyError] = useState('')
      const [uploadBusy, setUploadBusy] = useState(false)
      const [framePreview, setFramePreview] = useState(null)
      const [keyframeDeleting, setKeyframeDeleting] = useState('')
      const [bulkSelected, setBulkSelected] = useState(null)
      // null = 图库弹框关着；first / last = 来给当前片段选首帧 / 尾帧；manage = 只管理图库。
      const [galleryRole, setGalleryRole] = useState(null)
      // 全片角色：弹框里可以在「角色表」和「新建 / 编辑角色」之间切换。
      const [castOpen, setCastOpen] = useState(false)
      const [castForm, setCastForm] = useState(null)
      const [castBusy, setCastBusy] = useState(false)
      const [castError, setCastError] = useState('')
      const [castImageBusy, setCastImageBusy] = useState(false)
      const [breakdownSegments, setBreakdownSegments] = useState(6)
      const [breakdownAnalyze, setBreakdownAnalyze] = useState(true)
      const [breakdownOverview, setBreakdownOverview] = useState(true)
      const [uploadLabel, setUploadLabel] = useState('')
      const [breakdownBrief, setBreakdownBrief] = useState('')
      const [breakdownBusy, setBreakdownBusy] = useState(false)
      const [breakdownIdBusy, setBreakdownIdBusy] = useState('')
      const [breakdownRetryId, setBreakdownRetryId] = useState('')
      const [breakdownError, setBreakdownError] = useState('')
      const [shotBusy, setShotBusy] = useState('')
      const [breakdownOpenId, setBreakdownOpenId] = useState('')
      // 打开对话框那一刻就已经存在的记录：不属于「本次拆解」，一进屋就当它们不在。
      const [refHidden, setRefHidden] = useState(() => new Set())

      const mounted = useRef(true)
      const keyInputRef = useRef(null)
      const keyReturnFocus = useRef(null)
      const fileInputRef = useRef(null)
      const videoInputRef = useRef(null)
      const castFileRef = useRef(null)
      const scriptRef = useRef(null)
      const videoRef = useRef(null)
      const saveRef = useRef({ workId: '', clipId: '', patch: {}, timer: 0 })
      const titleSaveRef = useRef({ workId: '', timer: 0 })
      // 落盘请求在飞的时候别让轮询拿旧快照盖掉本地新输入。
      const savingRef = useRef(0)
      const pendingRef = useRef({})
      const saveAllRef = useRef(null)
      const rootRef = useRef(null)
      const stripRef = useRef(null)
      const requestedOpenRef = useRef('')
      const language = String(lang ?? '').toLowerCase().startsWith('zh') ? 'zh' : 'en'

      useEffect(() => {
        mounted.current = true
        return () => { mounted.current = false }
      }, [])

      /** 动作失败统一回显在编辑区顶部：别在 14 个 catch 里各抄一遍。 */
      const report = (failure) => {
        if (mounted.current) setActionError(String(failure?.message || failure))
      }

      const readJson = async (response, fallback) => {
        const text = await response.text()
        const failed = response.status === 404 ? t('apiNotReady') : `${fallback || t('httpFailed')} · HTTP ${response.status}`
        if (!text.trim()) throw new Error(failed)
        try {
          return JSON.parse(text)
        } catch {
          throw new Error(failed)
        }
      }

      const load = useCallback(async (forceWorks = false) => {
        try {
          const response = await fetch(`${API}/state`, { headers: { 'cache-control': 'no-cache' } })
          const data = await readJson(response, t('loadFailed'))
          if (!mounted.current) return
          if (!data?.ok) {
            setLoadError(String(data?.error || t('loadFailed')))
            return
          }
          setState(data)
          setLoadError('')
          // 面板和 Host 是一起发布的：Host 还是旧版本（没有 works）时先说清楚，别渲染一个空作品。
          setHostOutdated(!Array.isArray(data.works))
          // 有未落盘的编辑时不要用远端快照盖掉用户正在打的字；下一次轮询会自己追平。
          if (forceWorks || (!saveRef.current.clipId && !titleSaveRef.current.workId && savingRef.current === 0)) {
            setWorks(data.works ?? [])
          }
        } catch (failure) {
          if (mounted.current) setLoadError(String(failure?.message || failure))
        }
      }, [])

      useEffect(() => {
        void load()
        const timer = setInterval(() => { void load() }, 2500)
        return () => clearInterval(timer)
      }, [load])

      useEffect(() => {
        if (!notice) return undefined
        const timer = setTimeout(() => setNotice(''), 3200)
        return () => clearTimeout(timer)
      }, [notice])

      const api = useCallback(async (path, body, method = 'POST') => {
        const response = await fetch(`${API}${path}`, {
          method,
          headers: { 'content-type': 'application/json' },
          body: method === 'DELETE' ? undefined : JSON.stringify(body ?? {}),
        })
        const data = await readJson(response, t('requestFailed'))
        if (!data?.ok) throw new Error(String(data?.error || t('requestFailed')))
        return data
      }, [])

      const providerList = state?.providers ?? {}
      const jobs = state?.jobs ?? []
      const history = state?.history ?? []
      const breakdowns = state?.breakdowns ?? []
      const stateReady = state !== null
      const workList = works
      const work = workList.find((item) => item.id === activeWorkId) ?? workList[0] ?? null
      const clips = work?.clips ?? []
      const clip = clips.find((item) => item.id === selectedClipId) ?? clips[0] ?? null
      const commitClipOrder = async (clipId, index) => {
        if (!work) return false
        try {
          const data = await api('/work/clip', { workId: work.id, op: 'move', clipId, index })
          applyWorks(data)
          return true
        } catch (failure) {
          report(failure)
          return false
        }
      }
      const reorder = useClipReorder({ clips, stripRef, commit: commitClipOrder })
      // 轨道、时间条和检查器编号都按拖动预览的顺序走，松手落盘后回到 clips。
      const orderedClips = reorder.order
      const clipIndex = clip ? orderedClips.findIndex((item) => item.id === clip.id) : -1
      // 「本次拆解」只指这一次导入：上一条记录（上一轮会话留下的）不在这儿露头。
      const refBreakdowns = breakdowns.filter((item) => (
        item.status === 'running'
        || item.id === breakdownOpenId
        || !refHidden.has(item.id)
      ))
      // 上一次拆出来、还没加入作品的分镜：留一行小字指路，不占版面。
      const addedShotKeys = new Set()
      for (const entry of clips) {
        const origin = entry.origin
        if (origin?.kind === 'shot' && origin.breakdownId) addedShotKeys.add(`${origin.breakdownId}:${origin.shotIndex}`)
      }
      const unaddedShots = (item) => (item.shots ?? [])
        .filter((shot) => !addedShotKeys.has(`${item.id}:${shot.index}`)).length
      const leftoverBreakdown = refBreakdowns.length > 0
        ? null
        : breakdowns.find((item) => item.status === 'succeeded'
          && refHidden.has(item.id)
          && unaddedShots(item) > 0) ?? null

      useEffect(() => {
        if (!work) return
        if (work.id !== activeWorkId) {
          setActiveWorkId(work.id)
          try { localStorage.setItem(WORK_KEY, work.id) } catch { /* 隐私模式下写不进去，只用内存 */ }
        }
      }, [work, activeWorkId])

      useEffect(() => {
        if (!clip) return
        if (clip.id !== selectedClipId) setSelectedClipId(clip.id)
      }, [clip, selectedClipId])

      useEffect(() => {
        if (!state) return
        const list = breakdowns
        if (list.length === 0) {
          if (breakdownOpenId) setBreakdownOpenId('')
          return
        }
        // 刚上传/刚重试的记录可能还没进快照：等它出现，别在这个时候切回第一条。
        const requested = requestedOpenRef.current
        if (requested) {
          if (list.some((item) => item.id === requested)) {
            requestedOpenRef.current = ''
            if (breakdownOpenId !== requested) setBreakdownOpenId(requested)
          }
          return
        }
        // 默认不展开任何历史记录：这个对话框的主任务是「导入下一条」，不是接着看上次的分镜。
        if (breakdownOpenId && !list.some((item) => item.id === breakdownOpenId)) setBreakdownOpenId('')
      }, [state, breakdowns, breakdownOpenId])

      // 提交过的任务：success/failed 之后把「生成中」摘掉，并把结果说清楚。
      useEffect(() => {
        if (!state) return
        const live = state.jobs ?? []
        let changed = false
        const next = { ...pendingRef.current }
        for (const [clipId, jobId] of Object.entries(next)) {
          const job = live.find((item) => item.id === jobId)
          if (!job) continue
          if (job.status === 'succeeded') {
            delete next[clipId]
            changed = true
            setNotice(t('generateDone'))
          } else if (job.status === 'failed') {
            delete next[clipId]
            changed = true
            setNotice(job.error ? `${t('errorPrefix')}${job.error}${job.hint ? `（${job.hint}）` : ''}` : t('unknownReason'))
          }
        }
        if (changed) {
          pendingRef.current = next
          setPending(next)
        }
      }, [state])

      const persistActive = (id) => {
        setActiveWorkId(id)
        try { localStorage.setItem(WORK_KEY, id) } catch { /* 同上 */ }
      }

      /** 片段字段一边本地生效、一边攒批落盘：打字不卡，也不丢。 */
      const queueClip = (patch) => {
        if (!clip || !work) return
        const workId = work.id
        setWorks((list) => list.map((item) => (item.id !== workId
          ? item
          : { ...item, clips: (item.clips ?? []).map((entry) => (entry.id === clip.id ? { ...entry, ...patch } : entry)) })))
        setDirty(true)
        if (saveRef.current.clipId && saveRef.current.clipId !== clip.id) void flushClip()
        // flushClip() 会同步换掉 saveRef.current，所以这里重新取一次，别写进被丢弃的对象。
        const box = saveRef.current
        box.workId = workId
        box.clipId = clip.id
        box.patch = { ...box.patch, ...patch }
        clearTimeout(box.timer)
        box.timer = setTimeout(() => { void flushClip() }, 620)
      }

      const flushClip = async () => {
        const box = saveRef.current
        clearTimeout(box.timer)
        if (!box.clipId || Object.keys(box.patch).length === 0) return true
        const task = { workId: box.workId, clipId: box.clipId, patch: box.patch }
        saveRef.current = { workId: '', clipId: '', patch: {}, timer: 0 }
        savingRef.current += 1
        try {
          await api('/work/clip', { workId: task.workId, op: 'update', clipId: task.clipId, patch: task.patch })
          if (!mounted.current) return true
          // 请求期间可能又敲了几个字：有新的待落盘内容就不要把状态说成「已保存」。
          if (!saveRef.current.clipId) {
            setDirty(false)
            setSavedAt(Date.now())
          }
          return true
        } catch (failure) {
          report(failure)
          return false
        } finally {
          savingRef.current = Math.max(0, savingRef.current - 1)
        }
      }

      const flushWorkTitle = async () => {
        const box = titleSaveRef.current
        clearTimeout(box.timer)
        if (!box.workId) return true
        const task = { workId: box.workId, title: box.title ?? '' }
        titleSaveRef.current = { workId: '', title: '', timer: 0 }
        savingRef.current += 1
        try {
          const data = await api('/work', { id: task.workId, title: task.title })
          if (!mounted.current) return true
          if (!titleSaveRef.current.workId) setTitleDirty(false)
          if (!saveRef.current.clipId && !titleSaveRef.current.workId) {
            setWorks(data.works ?? [])
            setSavedAt(Date.now())
          }
          return true
        } catch (failure) {
          report(failure)
          return false
        } finally {
          savingRef.current = Math.max(0, savingRef.current - 1)
        }
      }

      const queueWorkTitle = (title) => {
        if (!work) return
        const workId = work.id
        setWorks((list) => list.map((item) => (item.id === workId ? { ...item, title } : item)))
        setTitleDirty(true)
        const box = titleSaveRef.current
        clearTimeout(box.timer)
        box.workId = workId
        box.title = title
        box.timer = setTimeout(() => { void flushWorkTitle() }, 520)
      }

      /** 顶栏「保存作品」：把攒着的作品标题和片段改动一次落盘，并给出明确的落点时间。 */
      const saveAll = async () => {
        if (!work || view !== 'work' || saveBusy) return
        setSaveBusy(true)
        try {
          const clipOk = await flushClip()
          const titleOk = await flushWorkTitle()
          if (!mounted.current || !clipOk || !titleOk) return
          if (!saveRef.current.clipId && !titleSaveRef.current.workId) {
            setDirty(false)
            setTitleDirty(false)
            setSavedAt(Date.now())
            setNotice(t('workSaved'))
          }
        } finally {
          if (mounted.current) setSaveBusy(false)
        }
      }

      const applyWorks = (data) => {
        if (Array.isArray(data?.works)) setWorks(data.works)
        else if (data?.work) setWorks((list) => list.map((item) => (item.id === data.work.id ? data.work : item)))
      }

      /**
       * 面板上的「保存片段」：把这一格的标题、脚本和选中的首帧一次显式落盘，不等 620ms 的攒批。
       * 攒批里还压着模型/时长这类字段：一起并进这次快照，只发一次请求，省得两次写入互相盖。
       * 发请求前先清空攒批——请求期间新敲的字会进新的攒批、随后自己落盘，不会被这份旧快照覆盖。
       */
      const saveClipNow = async () => {
        if (!clip || !work || clipSaveBusy) return
        setClipSaveBusy(true)
        setActionError('')
        try {
          // 攒批压在别的片段上（刚切过来、上一条还没落）：先按它自己的身份落掉，别混进这一格的快照。
          if (saveRef.current.clipId && saveRef.current.clipId !== clip.id) {
            const flushed = await flushClip()
            if (!flushed) return
          }
          const box = saveRef.current
          clearTimeout(box.timer)
          const pending = box.clipId === clip.id ? { ...box.patch } : {}
          saveRef.current = { workId: '', clipId: '', patch: {}, timer: 0 }
          const patch = {
            ...pending,
            title: clip.title,
            script: clip.script,
            keyframeId: clip.keyframeId,
            firstFrameName: clip.firstFrameName,
            firstFrameFrom: clip.firstFrameFrom,
            lastFrameId: clip.lastFrameId,
            lastFrameName: clip.lastFrameName,
          }
          savingRef.current += 1
          try {
            await api('/work/clip', { workId: work.id, op: 'update', clipId: clip.id, patch })
          } catch (failure) {
            // 没落成：把并进来的攒批放回去，模型/时长这类改动还有下一次落盘机会。
            if (Object.keys(pending).length > 0) {
              saveRef.current = { workId: work.id, clipId: clip.id, patch: pending, timer: 0 }
            }
            throw failure
          } finally {
            savingRef.current = Math.max(0, savingRef.current - 1)
          }
          if (!mounted.current) return
          // 请求期间又改了东西：新的攒批还没落，就别报「已保存」——让位给「未保存」，下次保存再说。
          if (saveRef.current.clipId) return
          setDirty(false)
          if (!titleSaveRef.current.workId) setSavedAt(Date.now())
          setNotice(t('clipSaved'))
        } catch (failure) {
          report(failure)
        } finally {
          if (mounted.current) setClipSaveBusy(false)
        }
      }

      useEffect(() => {
        saveAllRef.current = saveAll
      })

      /** 只在焦点落在面板里（或还没落到任何控件上）时接管按键，别把 DSH 其他输入的快捷键吃掉。 */
      const ownsKeyboard = () => {
        const active = document.activeElement
        if (!active || active === document.body) return true
        return Boolean(rootRef.current?.contains(active))
      }

      // ⌘S / Ctrl+S 落盘：写脚本时手指不用离开键盘。列表页没有可存的攒批，就不拦这一下。
      useEffect(() => {
        const onKeyDown = (event) => {
          if (!(event.metaKey || event.ctrlKey) || event.altKey) return
          if (String(event.key).toLowerCase() !== 's') return
          if (view !== 'work' || !ownsKeyboard()) return
          event.preventDefault()
          if (typeof saveAllRef.current === 'function') void saveAllRef.current()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [view])

      // 作品列表页按 Esc 回工作台。
      useEffect(() => {
        if (view !== 'works') return undefined
        const onKeyDown = (event) => {
          if (event.defaultPrevented || !ownsKeyboard()) return
          if (event.key === 'Escape') setView('work')
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [view])

      const selectClip = (id) => {
        if (id === clip?.id) return
        void flushClip()
        setPlayAt(-1)
        setSelectedClipId(id)
      }

      const addClip = async (body) => {
        if (!work) return null
        await flushClip()
        setActionError('')
        try {
          const data = await api('/work/clip', { workId: work.id, op: 'add', ...body })
          applyWorks(data)
          const newId = data?.clip?.id
          if (newId) {
            setSelectedClipId(newId)
            setPlayAt(-1)
            // 有的 Host 只回 id：从刚回来的作品里取完整片段，标题脚本才不会是空的。
            const full = (data.works ?? []).flatMap((item) => item.clips ?? []).find((item) => item.id === newId)
            return full ?? data.clip ?? null
          }
          return null
        } catch (failure) {
          report(failure)
          return null
        }
      }

      const removeClip = async () => {
        if (!work || !clip) return
        if (!window.confirm(t('removeClipConfirm').replace('{name}', clip.title || t('clipUntitled')))) return
        try {
          const data = await api('/work/clip', { workId: work.id, op: 'remove', clipId: clip.id })
          applyWorks(data)
          setSelectedClipId('')
          setPlayAt(-1)
          setNotice(t('clipRemoved'))
        } catch (failure) {
          report(failure)
        }
      }

      // 不拖也能排序：片段拿着焦点时 ⌥/Alt + ←/→ 挪一位，键盘用户不至于没有路。
      const reorderByKey = (event) => {
        if (!event.altKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
        const clipId = String(event.target?.getAttribute?.('data-clip') ?? '')
        if (!clipId) return
        event.preventDefault()
        const from = clips.findIndex((item) => item.id === clipId)
        const to = from + (event.key === 'ArrowLeft' ? -1 : 1)
        if (from < 0 || to < 0 || to >= clips.length) return
        void reorder.move(clipId, to).then((moved) => {
          if (moved) setNotice(t('clipMoved').replace('{index}', String(to + 1)))
        })
      }

      /** 切走之前先把两个攒批落盘，不然换作品/进列表会把正在打的字留在旧作品里。 */
      const settleEdits = async () => {
        const clipOk = await flushClip()
        const titleOk = await flushWorkTitle()
        if (mounted.current && clipOk && titleOk) setTitleDirty(false)
      }

      const openWork = (id) => {
        if (!id) return
        setMenu('')
        void settleEdits()
        persistActive(id)
        setSelectedClipId('')
        setPlayAt(-1)
        setView('work')
      }

      const openWorks = () => {
        setMenu('')
        setActionError('')
        void settleEdits()
        setView('works')
      }

      const createWork = async () => {
        if (createBusy) return
        setMenu('')
        setCreateBusy(true)
        try {
          await settleEdits()
          const data = await api('/work', {})
          applyWorks(data)
          if (data?.work) {
            persistActive(data.work.id)
            setSelectedClipId('')
            setView('work')
            setNotice(t('workCreated'))
          }
        } catch (failure) {
          report(failure)
        } finally {
          if (mounted.current) setCreateBusy(false)
        }
      }

      const deleteWork = async (target = work) => {
        setMenu('')
        if (!target) return
        if (!window.confirm(t('deleteWorkConfirm').replace('{name}', target.title || t('workUntitled')))) return
        const removingActive = target.id === work?.id
        if (removingActive) {
          // 作品要没了，攒着的改动没有落点：先取消定时器和待写内容，别让它 404。
          clearTimeout(saveRef.current.timer)
          clearTimeout(titleSaveRef.current.timer)
          saveRef.current = { workId: '', clipId: '', patch: {}, timer: 0 }
          titleSaveRef.current = { workId: '', title: '', timer: 0 }
          setDirty(false)
          setTitleDirty(false)
        }
        try {
          const data = await api(`/work?id=${encodeURIComponent(target.id)}`, null, 'DELETE')
          applyWorks(data)
          if (removingActive) {
            setSelectedClipId('')
            setPlayAt(-1)
          }
          const next = (data?.works ?? [])[0]
          if (next && (removingActive || !work)) persistActive(next.id)
          setNotice(t('workDeleted'))
        } catch (failure) {
          report(failure)
        }
      }

      const renameWorkById = async (id, title) => {
        try {
          await settleEdits()
          const data = await api('/work', { id, title })
          applyWorks(data)
          setActionError('')
          setNotice(t('workRenamed'))
          return true
        } catch (failure) {
          report(failure)
          return false
        }
      }

      const switchWork = (id) => {
        setMenu('')
        void settleEdits()
        persistActive(id)
        setSelectedClipId('')
        setPlayAt(-1)
        setView('work')
      }

      const currentProvider = clip?.provider ?? state?.provider ?? ''
      const providerInfo = currentProvider ? providerList[currentProvider] ?? null : null
      const keyInfo = currentProvider ? state?.keys?.[currentProvider] ?? null : null
      const keyConfigured = Boolean(keyInfo?.configured)
      const modelInfo = providerInfo?.models?.find((item) => item.id === clip?.model) ?? providerInfo?.models?.[0] ?? null
      const durations = modelInfo?.durations ?? [6]
      const ratios = modelInfo?.ratios ?? ['16:9']
      const resolutions = modelInfo?.resolutions ?? ['768P']
      const cast = work?.characters ?? []
      const clipCharacterIds = clip?.characterIds ?? []
      const clipCharacters = clipCharacterIds
        .map((id) => cast.find((character) => character.id === id))
        .filter(Boolean)
      const hasFrame = Boolean(clip?.keyframeId || clip?.firstFrameFrom || clip?.lastFrameId)
      const clipGenerationMode = clip?.generationMode === 'reference' || clip?.generationMode === 'frames'
        ? clip.generationMode
        : ''
      const effectiveMode = clipGenerationMode || (clipCharacters.length > 0 ? 'reference' : 'frames')
      const needsModeChoice = Boolean(clip && clipCharacters.length > 0 && hasFrame)
      const clipReferenceCount = clipCharacters.reduce((sum, character) => sum + (character.refs?.length ?? 0), 0)
      const referenceLimit = Number(providerInfo?.referenceLimit) || 9
      const modelSupportsReference = Boolean(modelInfo?.reference)
      let characterIssue = ''
      if (clip && clipCharacters.length > 0 && effectiveMode === 'reference') {
        if (!modelSupportsReference) characterIssue = t('castModelUnsupported')
        else {
          const missingRefs = clipCharacters.find((character) => !(character.refs?.length))
          if (missingRefs) characterIssue = t('castMissingRefs').replace('{name}', missingRefs.name)
          else if (clipReferenceCount > referenceLimit) {
            characterIssue = t('castTooManyRefs')
              .replace('{count}', String(clipReferenceCount))
              .replace('{model}', modelName(t, modelInfo) || clip.model)
              .replace('{limit}', String(referenceLimit))
          }
        }
      }
      const unitPrice = modelInfo?.price?.[clip?.resolution]
      const currency = modelInfo?.currency ?? providerInfo?.currency ?? 'CNY'
      const estimate = Number.isFinite(Number(unitPrice)) && clip
        ? Number(unitPrice) * Number(clip.duration)
        : null
      const estimateLabel = estimate === null ? t('priceUnavailable') : money(currency, estimate, 2)
      const estimateCny = currency === 'USD' && estimate !== null
        ? `≈¥${(estimate * (Number(state?.pricing?.usdToCny) || 7.2)).toFixed(2)}`
        : ''

      /**
       * 某个片段最近的一条任务：进行中的任务直接显示；失败的任务只在它比片段本身更新时显示，
       * 这样刷新页面后仍能看到失败原因，改过片段之后这条旧错误就自然退场。
       */
      const jobForClip = (clipId) => {
        const target = clips.find((item) => item.id === clipId)
        const candidates = jobs
          .filter((item) => item.clipId === clipId && item.status !== 'succeeded')
          .sort((a, b) => b.createdAt - a.createdAt)
        const newest = candidates[0]
        if (!newest) return null
        if (newest.status === 'failed' && newest.createdAt < (Number(target?.updatedAt) || 0)) return null
        return newest
      }

      const runningJob = clip ? jobForClip(clip.id) : null
      const isRunning = Boolean(runningJob) && (runningJob.status === 'running' || runningJob.status === 'downloading')
      const canGenerate = Boolean(clip && work && clip.script.trim() && keyConfigured && !isRunning && !submitBusy && !characterIssue)

      const generate = async () => {
        if (!clip || !work || !canGenerate) return
        await flushClip()
        setSubmitBusy(true)
        setActionError('')
        try {
          const body = {
            prompt: clip.script.trim(),
            title: clip.title.trim(),
            provider: clip.provider,
            model: clip.model,
            duration: Number(clip.duration),
            ratio: clip.ratio,
            resolution: clip.resolution,
            workId: work.id,
            clipId: clip.id,
          }
          if (clip.keyframeId) body.keyframeId = clip.keyframeId
          if (clip.firstFrameFrom) body.firstFrameFrom = clip.firstFrameFrom
          if (clip.lastFrameId) body.lastFrameId = clip.lastFrameId
          body.characterIds = clipCharacters.map((character) => character.id)
          const modeToSend = clipGenerationMode || (needsModeChoice ? effectiveMode : '')
          if (modeToSend) body.generationMode = modeToSend
          const data = await api('/generate', body)
          if (!mounted.current) return
          if (data?.job) {
            pendingRef.current = { ...pendingRef.current, [clip.id]: data.job.id }
            setPending(pendingRef.current)
          }
          void load()
        } catch (failure) {
          report(failure)
        } finally {
          if (mounted.current) setSubmitBusy(false)
        }
      }

      const chooseTake = async (takeId) => {
        if (!clip || !work || takeBusy) return
        setTakeBusy(takeId)
        setPlayAt(-1)
        try {
          const data = await api('/work/clip', { workId: work.id, op: 'take', clipId: clip.id, takeId })
          applyWorks(data)
        } catch (failure) {
          report(failure)
        } finally {
          if (mounted.current) setTakeBusy('')
        }
      }

      /**
       * 删掉片段当前选中的那一版：mp4、末帧缓存、历史记录和作品里的引用一起清掉。
       * 删完由 Host 决定退回哪一版；一版不剩就回到草稿。
       */
      const deleteTake = async () => {
        if (!work || !clip || !clip.take || takeBusy) return
        const take = clip.take
        const label = `${t('takeShort')}${takeVersion.get(take.id) ?? '?'} · ${fmtSeconds(take.duration)}${t('seconds')}`
        if (!window.confirm(t('deleteTakeConfirm').replace('{name}', label))) return
        setTakeBusy(take.id)
        setPlayAt(-1)
        try {
          const data = await api(`/take?id=${encodeURIComponent(take.id)}`, null, 'DELETE')
          applyWorks(data)
          // 历史列表也当场收短：别等下一次轮询，成片库里还能看见刚删的这一版。
          if (Array.isArray(data?.history)) {
            setState((current) => (current ? { ...current, history: data.history } : current))
          }
          setNotice(t('takeDeleted'))
        } catch (failure) {
          report(failure)
        } finally {
          if (mounted.current) setTakeBusy('')
        }
      }

      const switchProvider = (id) => {
        if (!clip || !providerList[id] || id === clip.provider) return
        const params = providerList[id].current ?? {}
        const patch = { provider: id, ...params }
        if (id !== 'minimax' && hasFrame) {
          patch.keyframeId = ''
          patch.firstFrameName = ''
          patch.firstFrameFrom = ''
          patch.lastFrameId = ''
          patch.lastFrameName = ''
          patch.keyframe = null
          patch.lastFrame = null
          // 首尾帧被清掉后，有角色的片段回到角色参考；没有角色就回到普通文生视频。
          patch.generationMode = ''
          setNotice(t('framesClearedByProvider'))
        }
        queueClip(patch)
      }

      const changeModel = (id) => {
        if (!clip || !providerInfo) return
        const model = providerInfo.models.find((item) => item.id === id)
        if (!model) return
        const duration = model.durations.includes(Number(clip.duration)) ? Number(clip.duration) : model.defaults.duration
        const ratio = model.ratios.includes(clip.ratio) ? clip.ratio : model.defaults.ratio
        const resolution = model.resolutions.includes(clip.resolution) ? clip.resolution : model.defaults.resolution
        queueClip({ model: id, duration, ratio, resolution })
        if (duration !== Number(clip.duration) || resolution !== clip.resolution) {
          setNotice(t('modelAdjusted').replace('{duration}', String(duration)).replace('{resolution}', resolution))
        }
      }

      const selectKeyframe = (frame) => {
        if (!clip) return
        setFramePreview(null)
        if (clip.provider !== 'minimax') {
          const params = providerList.minimax?.current ?? {}
          queueClip({
            provider: 'minimax',
            ...params,
            keyframeId: frame.id,
            firstFrameName: frame.name,
            firstFrameFrom: '',
            keyframe: frame,
            ...clipCharacterIds.length > 0 ? { generationMode: 'frames' } : {},
          })
          setNotice(clipCharacterIds.length > 0 ? t('frameModeNotice') : t('firstFrameSwitched'))
          return
        }
        queueClip({
          keyframeId: frame.id,
          firstFrameName: frame.name,
          firstFrameFrom: '',
          keyframe: frame,
          ...clipCharacterIds.length > 0 ? { generationMode: 'frames' } : {},
        })
        if (clipCharacterIds.length > 0) setNotice(t('frameModeNotice'))
      }

      const clearFirstFrame = () => {
        setFramePreview(null)
        const patch = { keyframeId: '', firstFrameName: '', firstFrameFrom: '', keyframe: null }
        if (clipGenerationMode === 'frames' && !clip?.lastFrameId) patch.generationMode = ''
        queueClip(patch)
        setNotice(t('firstFrameCleared'))
      }

      const selectLastFrame = (frame) => {
        if (!clip) return
        setFramePreview(null)
        if (clip.provider !== 'minimax') {
          const params = providerList.minimax?.current ?? {}
          queueClip({
            provider: 'minimax',
            ...params,
            lastFrameId: frame.id,
            lastFrameName: frame.name,
            lastFrame: frame,
            ...clipCharacterIds.length > 0 ? { generationMode: 'frames' } : {},
          })
          setNotice(clipCharacterIds.length > 0 ? t('frameModeNotice') : t('lastFrameSwitched'))
          return
        }
        queueClip({
          lastFrameId: frame.id,
          lastFrameName: frame.name,
          lastFrame: frame,
          ...clipCharacterIds.length > 0 ? { generationMode: 'frames' } : {},
        })
        if (clipCharacterIds.length > 0) setNotice(t('frameModeNotice'))
      }

      const clearLastFrame = () => {
        setFramePreview(null)
        const patch = { lastFrameId: '', lastFrameName: '', lastFrame: null }
        if (clipGenerationMode === 'frames' && !clip?.keyframeId && !clip?.firstFrameFrom) patch.generationMode = ''
        queueClip(patch)
        setNotice(t('lastFrameCleared'))
      }

      /** 图库弹框：从片段的「首帧 / 尾帧」入口打开就是选图，从顶栏「图库」打开就只做管理。 */
      const openGallery = (role) => {
        if (role !== 'manage' && !clip) return
        setFramePreview(null)
        setActionError('')
        setBulkSelected(null)
        setGalleryRole(role)
      }

      const closeGallery = () => {
        setFramePreview(null)
        setBulkSelected(null)
        setGalleryRole(null)
      }

      const openFileDialog = () => fileInputRef.current?.click()

      const uploadKeyframe = async (event, role = 'first') => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
          setActionError(t('keyframeType'))
          return
        }
        if (file.size > 15 * 1024 * 1024) {
          setActionError(t('keyframeTooLarge'))
          return
        }
        setUploadBusy(true)
        setActionError('')
        try {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result))
            reader.onerror = () => reject(new Error('read failed'))
            reader.readAsDataURL(file)
          })
          const data = await api('/keyframe', { dataUrl, name: file.name })
          if (!mounted.current) return
          if (data?.keyframe) {
            if (role === 'last') {
              selectLastFrame(data.keyframe)
              setNotice(t('lastFrameUploaded'))
              closeGallery()
            } else if (role === 'first') {
              selectKeyframe(data.keyframe)
              setNotice(t('keyframeUploaded'))
              closeGallery()
            } else {
              // 从顶栏「图库」上传：只入库，不自动改当前片段的首帧 / 尾帧。
              setNotice(t('galleryUploaded'))
            }
          }
          void load()
        } catch (failure) {
          report(failure)
        } finally {
          if (mounted.current) setUploadBusy(false)
        }
      }

      const removeKeyframes = async (frames) => {
        const targets = (Array.isArray(frames) ? frames : []).filter((frame) => frame?.id)
        if (targets.length === 0 || keyframeDeleting) return { removed: 0, failed: [] }
        if (!(await flushClip())) return { removed: 0, failed: targets }
        setKeyframeDeleting(targets.length === 1 ? targets[0].id : '__batch__')
        setActionError('')
        let removed = 0
        const failed = []
        try {
          for (const frame of targets) {
            try {
              await api(`/keyframe?id=${encodeURIComponent(frame.id)}`, null, 'DELETE')
              removed += 1
            } catch (failure) {
              failed.push(frame)
              report(failure)
            }
          }
          if (removed > 0) {
            if (!mounted.current) return { removed, failed }
            setFramePreview(null)
            setNotice(failed.length === 0
              ? (targets.length === 1
                ? t('keyframeDeleted')
                : t('keyframesDeleted').replace('{count}', String(removed)))
              : t('keyframesDeletedPartial').replace('{count}', String(removed)).replace('{failed}', String(failed.length)))
            // 删除时 Host 会一并清掉片段里对这张图的首帧/尾帧引用：把 works 也从远端重新拿一次。
            await load(true)
          }
        } finally {
          if (mounted.current) setKeyframeDeleting('')
        }
        return { removed, failed }
      }

      const deleteKeyframe = async (frame) => {
        if (!frame?.id || keyframeDeleting) return
        const name = frame.name || t('keyframeLabel')
        if (!window.confirm(t('deleteKeyframeConfirm').replace('{name}', name))) return
        await removeKeyframes([frame])
      }

      const deleteSelectedKeyframes = async () => {
        if (!Array.isArray(bulkSelected) || bulkSelected.length === 0 || keyframeDeleting) return
        const wanted = new Set(bulkSelected)
        const targets = (state?.keyframes ?? []).filter((item) => wanted.has(item.id))
        if (targets.length === 0) {
          setBulkSelected(null)
          return
        }
        if (!window.confirm(t('bulkDeleteConfirm').replace('{count}', String(targets.length)))) return
        const result = await removeKeyframes(targets)
        if (!mounted.current) return
        setBulkSelected(result.failed.length === 0 ? null : result.failed.map((item) => item.id))
      }

      // ------------------------------------------------------------ 全片角色
      const castRefsCount = (form) => {
        if (!form) return 0
        return form.existingRefs.filter((ref) => !form.removedRefIds.includes(ref.id)).length + form.newRefs.length
      }

      const openCast = () => {
        setCastError('')
        setCastForm(null)
        setCastOpen(true)
      }

      const closeCast = () => {
        if (castBusy || castImageBusy) return
        setCastOpen(false)
        setCastForm(null)
        setCastError('')
      }

      const startNewCharacter = () => {
        setCastError('')
        setCastForm({ id: '', name: '', description: '', series: true, existingRefs: [], newRefs: [], removedRefIds: [] })
      }

      const editCharacter = (character) => {
        setCastError('')
        setCastForm({
          id: character.id,
          name: character.name,
          description: character.description ?? '',
          series: character.series !== false,
          existingRefs: (character.refs ?? []).map((ref) => ({ ...ref })),
          newRefs: [],
          removedRefIds: [],
        })
      }

      const readCharacterFile = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(new Error('read failed'))
        reader.readAsDataURL(file)
      })

      const loadCharacterImage = (src) => new Promise((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = () => reject(new Error('image failed'))
        image.src = src
      })

      /** 参考图上传前在浏览器里缩放成最长边 1280 的 JPEG，避免几张原图把 base64 请求体撑爆。 */
      const prepareCharacterImage = async (file) => {
        if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) throw new Error(t('keyframeType'))
        if (file.size > 30 * 1024 * 1024) throw new Error(t('castImageTooLarge'))
        const raw = await readCharacterFile(file)
        const image = await loadCharacterImage(raw)
        const sourceWidth = image.naturalWidth || image.width || 0
        const sourceHeight = image.naturalHeight || image.height || 0
        if (!(sourceWidth > 0 && sourceHeight > 0)) throw new Error(t('castImageFailed'))
        const scale = Math.min(1, 1280 / Math.max(sourceWidth, sourceHeight))
        const width = Math.max(1, Math.round(sourceWidth * scale))
        const height = Math.max(1, Math.round(sourceHeight * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')
        if (!context) throw new Error(t('castImageFailed'))
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, width, height)
        context.drawImage(image, 0, 0, width, height)
        return {
          dataUrl: canvas.toDataURL('image/jpeg', 0.86),
          name: `${file.name.replace(/\.[^.]+$/, '')}.jpg`,
        }
      }

      const addCharacterImages = async (event) => {
        const files = Array.from(event.target.files ?? [])
        event.target.value = ''
        if (!castForm || files.length === 0) return
        const room = Math.max(0, 3 - castRefsCount(castForm))
        if (room === 0) {
          setCastError(t('castRefLimit'))
          return
        }
        setCastImageBusy(true)
        setCastError('')
        const next = []
        let failure = ''
        try {
          for (const file of files.slice(0, room)) {
            try {
              const prepared = await prepareCharacterImage(file)
              next.push({ key: `${Date.now()}-${next.length}-${file.name}`, ...prepared })
            } catch (error) {
              failure = String(error?.message || t('castImageFailed'))
              break
            }
          }
          if (files.length > room) failure = t('castRefLimit')
        } finally {
          if (mounted.current) {
            if (next.length > 0) {
              setCastForm((form) => (form ? { ...form, newRefs: [...form.newRefs, ...next] } : form))
            }
            if (failure) setCastError(failure)
            setCastImageBusy(false)
          }
        }
      }

      const toggleCastExistingRef = (refId) => {
        setCastForm((form) => {
          if (!form) return form
          const removed = form.removedRefIds.includes(refId)
          return {
            ...form,
            removedRefIds: removed ? form.removedRefIds.filter((id) => id !== refId) : [...form.removedRefIds, refId],
          }
        })
      }

      const removeNewCastRef = (key) => {
        setCastForm((form) => (form ? { ...form, newRefs: form.newRefs.filter((ref) => ref.key !== key) } : form))
      }

      const saveCharacter = async () => {
        if (!work || !castForm || castBusy || castImageBusy) return
        const name = castForm.name.replace(/\s+/gu, ' ').trim()
        if (!name) {
          setCastError(t('castNameRequired'))
          return
        }
        const totalRefs = castRefsCount(castForm)
        if (totalRefs < 1) {
          setCastError(t('castRefMin'))
          return
        }
        if (totalRefs > 3) {
          setCastError(t('castRefLimit'))
          return
        }
        const editing = Boolean(castForm.id)
        setCastBusy(true)
        setCastError('')
        try {
          if (!(await flushClip())) return
          const payload = {
            workId: work.id,
            op: editing ? 'update' : 'create',
            name,
            description: castForm.description,
            series: Boolean(castForm.series),
          }
          if (editing) {
            payload.id = castForm.id
            payload.removeRefIds = castForm.removedRefIds
            payload.addRefs = castForm.newRefs.map((ref) => ({ dataUrl: ref.dataUrl, name: ref.name }))
          } else {
            payload.refs = castForm.newRefs.map((ref) => ({ dataUrl: ref.dataUrl, name: ref.name }))
          }
          const data = await api('/work/character', payload)
          if (!mounted.current) return
          applyWorks(data)
          setCastForm(null)
          setNotice((editing ? t('castSaved') : t('castAdded')).replace('{name}', name))
        } catch (failure) {
          if (mounted.current) setCastError(String(failure?.message || failure))
        } finally {
          if (mounted.current) setCastBusy(false)
        }
      }

      const deleteCharacter = async (character) => {
        if (!work || !character || castBusy) return
        if (!window.confirm(t('castDeleteConfirm').replace('{name}', character.name))) return
        setCastBusy(true)
        setCastError('')
        try {
          if (!(await flushClip())) return
          const data = await api('/work/character', { workId: work.id, op: 'delete', id: character.id })
          if (!mounted.current) return
          applyWorks(data)
          setCastForm((form) => (form?.id === character.id ? null : form))
          setNotice(t('castDeleted').replace('{name}', character.name))
        } catch (failure) {
          if (mounted.current) setCastError(String(failure?.message || failure))
        } finally {
          if (mounted.current) setCastBusy(false)
        }
      }

      const applyCharacters = async () => {
        if (!work || castBusy) return
        setCastBusy(true)
        setCastError('')
        try {
          if (!(await flushClip())) return
          const data = await api('/work/character', { workId: work.id, op: 'apply' })
          if (!mounted.current) return
          applyWorks(data)
          setNotice(Number(data?.clipsChanged) > 0 ? t('castApplied') : t('castAppliedNoChange'))
        } catch (failure) {
          if (mounted.current) setCastError(String(failure?.message || failure))
        } finally {
          if (mounted.current) setCastBusy(false)
        }
      }

      const toggleClipCharacter = (characterId) => {
        if (!clip || !work) return
        const next = new Set(clipCharacterIds)
        const adding = !next.has(characterId)
        if (adding) next.add(characterId)
        else next.delete(characterId)
        const patch = { characterIds: [...next] }
        if (adding && hasFrame) patch.generationMode = 'reference'
        if (next.size === 0 && clipGenerationMode === 'reference') patch.generationMode = ''
        queueClip(patch)
        setNotice(t('castUpdateClip'))
      }

      const playable = clips
        .map((entry, index) => ({ clip: entry, take: entry.take, index }))
        .filter((entry) => Boolean(entry.take))
      const playing = playAt >= 0 && playAt < playable.length
      const playItem = playing ? playable[playAt] : null
      const playerTake = playItem ? playItem.take : clip?.take ?? null
      const playerClip = playItem ? playItem.clip : clip
      const playerAspect = previewAspect(playerClip)

      /** 缩略图只有 38px，鼠标悬停或键盘聚焦时在旁边浮一张大图，先看清再决定选不选。 */
      const showFramePreview = (item, element) => {
        if (!item?.url) return
        const rect = element.getBoundingClientRect()
        setFramePreview({
          url: item.url,
          name: item.name ?? '',
          width: Number(item.width) || 0,
          height: Number(item.height) || 0,
          left: rect.left,
          right: rect.right,
          top: rect.top,
        })
      }
      const framePreviewProps = (item) => ({
        onMouseEnter: (event) => showFramePreview(item, event.currentTarget),
        onMouseLeave: () => setFramePreview(null),
        onFocus: (event) => showFramePreview(item, event.currentTarget),
        onBlur: () => setFramePreview(null),
      })
      const keyframeDeleteButton = (item) => h('button', {
        type: 'button',
        className: 't2v-gallery-del',
        title: t('deleteKeyframe'),
        'aria-label': `${t('deleteKeyframe')} ${item.name || ''}`.trim(),
        disabled: keyframeDeleting === item.id,
        onClick: (event) => {
          event.stopPropagation()
          void deleteKeyframe(item)
        },
      }, '×')
      const bulkIds = Array.isArray(bulkSelected) ? bulkSelected : []
      const bulkAllSelected = (state?.keyframes?.length ?? 0) > 0
        && bulkIds.length === (state?.keyframes?.length ?? 0)
      const toggleBulkFrame = (id) => {
        setBulkSelected((current) => {
          if (!Array.isArray(current)) return current
          return current.includes(id)
            ? current.filter((value) => value !== id)
            : [...current, id]
        })
      }
      const toggleAllBulkFrames = () => {
        setBulkSelected(bulkAllSelected ? [] : (state?.keyframes ?? []).map((item) => item.id))
      }

      /**
       * 版本号是成片的身份，按出片时间数：最早的一版是 v1，新出的一版往后接。
       * 不能按数组下标数——Host 把你选中的那一版挪到版本列表最前面，
       * 下标会跟着选中变，切回旧版时版本号反而顶着最新那版的号。
       * 显示时新的排前面，但号码只由出片时间决定，点谁都不会改号。
       */
      const clipTakes = (clip?.takes ?? [])
        .slice()
        .sort((left, right) => {
          const delta = (Number(left.createdAt) || 0) - (Number(right.createdAt) || 0)
          // 时间戳打平（老数据没有 createdAt）时按 id 定序：号码可以没意义，但不能跟着选中漂移。
          return delta !== 0 ? delta : String(left.id).localeCompare(String(right.id))
        })
      const takeVersion = new Map(clipTakes.map((take, index) => [take.id, index + 1]))
      const takeList = clipTakes.slice().reverse()

      const startPlay = () => {
        if (playable.length === 0) {
          setActionError(t('playEmpty'))
          return
        }
        const missing = clips.findIndex((entry) => !entry.take)
        if (missing >= 0) setNotice(t('playSkip').replace('{index}', String(missing + 1)))
        setActionError('')
        setPlayAt(0)
        setSelectedClipId(playable[0].clip.id)
      }

      const stopPlay = () => setPlayAt(-1)

      // 点「播放作品」之后按顺序播：显式 play() 一次，避免浏览器把自动播放挡掉。
      useEffect(() => {
        if (!playing) return
        const node = videoRef.current
        if (!node) return
        const result = node.play?.()
        if (result && typeof result.catch === 'function') result.catch(() => {})
      }, [playing, playAt, playerTake?.id])

      const onPlayerEnded = () => {
        if (!playing) return
        if (playAt + 1 < playable.length) {
          setPlayAt(playAt + 1)
          setSelectedClipId(playable[playAt + 1].clip.id)
        } else {
          setPlayAt(-1)
          setNotice(t('playDone'))
        }
      }

      const exportWork = async () => {
        if (!work || mergeBusy) return
        await flushClip()
        const ready = clips.map((entry) => entry.take).filter(Boolean)
        const missing = clips.length - ready.length
        if (clips.length === 0) return
        if (missing > 0) {
          setActionError(t('exportNeedTakes').replace('{count}', String(missing)))
          return
        }
        setMergeBusy(true)
        setActionError('')
        try {
          if (ready.length === 1) {
            const take = ready[0]
            const anchor = document.createElement('a')
            anchor.href = take.media
            anchor.download = String(take.path).split('/').pop() || 'work.mp4'
            document.body.append(anchor)
            anchor.click()
            anchor.remove()
            setNotice(t('exportSingle'))
            return
          }
          const data = await api('/merge', { ids: ready.map((take) => take.id), name: work.title, workId: work.id })
          setNotice(t('exportDone'))
          if (data?.merged) void load()
        } catch (failure) {
          report(failure)
        } finally {
          if (mounted.current) setMergeBusy(false)
        }
      }

      const openKeyDialog = () => {
        setKeyError('')
        setKeyOpen(true)
      }

      const closeKeyDialog = useCallback(() => {
        setKeyOpen(false)
        setKeyValue('')
        setKeyError('')
      }, [])

      const closeScriptEditor = () => {
        void flushClip()
        setScriptOpen(false)
      }

      useEffect(() => {
        if (!keyOpen) return undefined
        keyReturnFocus.current = document.activeElement
        const timer = setTimeout(() => { keyInputRef.current?.focus() }, 40)
        return () => {
          clearTimeout(timer)
          const back = keyReturnFocus.current
          keyReturnFocus.current = null
          if (back && typeof back.focus === 'function' && document.contains(back)) back.focus()
        }
      }, [keyOpen])

      const saveKey = async () => {
        const value = keyValue.trim()
        if (!value || keyBusy || !currentProvider) return
        setKeyBusy(true)
        setKeyError('')
        try {
          await api('/key', { provider: currentProvider, value })
          if (!mounted.current) return
          setKeyValue('')
          setKeyOpen(false)
          setNotice(t('keyConfigured'))
          void load()
        } catch (failure) {
          if (!mounted.current) return
          setKeyError(String(failure?.message || failure))
        } finally {
          if (mounted.current) setKeyBusy(false)
        }
      }

      const clearKey = async () => {
        if (keyBusy || !currentProvider) return
        setKeyBusy(true)
        setKeyError('')
        try {
          await api(`/key?provider=${encodeURIComponent(currentProvider)}`, null, 'DELETE')
          if (!mounted.current) return
          setNotice(t('clearDone'))
          void load()
        } catch (failure) {
          if (!mounted.current) return
          setKeyError(String(failure?.message || failure))
        } finally {
          if (mounted.current) setKeyBusy(false)
        }
      }

      const copyPath = async (value) => {
        try {
          await navigator.clipboard.writeText(value)
          setNotice(t('copied'))
        } catch {
          setNotice(t('copyFailed'))
        }
      }

      /** 打开「参考视频 → 片段」：这一刻之前留下的拆解记录都不再露面，屋里只有这一次导入。 */
      const openReference = (id = '') => {
        setRefHidden(new Set(breakdowns.filter((item) => item.status !== 'running').map((item) => item.id)))
        setBreakdownError('')
        setBreakdownOpenId(id)
        setRefOpen(true)
      }

      /** 找回上一次没加入作品的分镜：这条记录重新回到列表里。 */
      const revealEarlier = (item) => {
        setRefHidden(new Set())
        setBreakdownOpenId(item.id)
      }

      const openVideoDialog = () => {
        setBreakdownError('')
        videoInputRef.current?.click()
      }

      const VIDEO_RE = /\.(mp4|mov|m4v|webm|mkv|avi|mpg|mpeg|flv|wmv)$/i
      const AUDIO_RE = /\.(mp3|wav|m4a|aac|flac|ogg|opus|wma|aiff)$/i
      const SUBTITLE_RE = /\.(srt|vtt|ass|ssa)$/i
      const kindOfFile = (file) => (VIDEO_RE.test(file.name) ? 'video'
        : AUDIO_RE.test(file.name) ? 'audio'
          : SUBTITLE_RE.test(file.name) ? 'subtitle' : '')

      /**
       * 一次可以选多个文件：视频分段、单独的音轨、字幕。
       * 逐个上传成一条草稿，最后统一点「开始」——服务端把视频拼起来、把音轨盖上去、
       * 字幕解析成台词，再进入拆解。
       */
      const uploadVideo = async (event) => {
        const files = Array.from(event.target.files ?? [])
        event.target.value = ''
        if (files.length === 0 || breakdownBusy) return
        const items = files.map((file) => ({ file, kind: kindOfFile(file) }))
        const unknown = items.find((item) => !item.kind)
        if (unknown) {
          setBreakdownError(t('unknownFile').replace('{name}', unknown.file.name))
          return
        }
        if (!items.some((item) => item.kind === 'video')) {
          setBreakdownError(t('needVideo'))
          return
        }
        const maxBytes = Number(state?.breakdown?.maxBytes) || 0
        const oversized = maxBytes > 0 ? items.find((item) => item.file.size > maxBytes) : undefined
        if (oversized) {
          setBreakdownError(t('fileTooLarge')
            .replace('{name}', oversized.file.name)
            .replace('{size}', String(Math.round(maxBytes / 1024 / 1024))))
          return
        }
        setBreakdownBusy(true)
        setBreakdownError('')
        let id = ''
        let attached = []
        try {
          for (const [index, item] of items.entries()) {
            if (mounted.current) {
              setUploadLabel(t('uploadingFile')
                .replace('{index}', String(index + 1))
                .replace('{count}', String(items.length))
                .replace('{name}', item.file.name))
            }
            const query = new URLSearchParams({ name: item.file.name, kind: item.kind })
            if (id) query.set('id', id)
            else query.set('draft', '1')
            const response = await fetch(`${API}/breakdown?${query}`, {
              method: 'POST',
              headers: { 'content-type': item.file.type || 'application/octet-stream' },
              body: item.file,
            })
            const data = await readJson(response, t('importFailed'))
            if (!mounted.current) return
            if (!data?.ok) throw new Error(String(data?.error || t('importFailed')))
            id = String(data.breakdown?.id ?? '')
            if (!id) throw new Error(t('importFailed'))
            // 扩展名说是视频、实际只有音轨的文件会被 Host 改判成音频：全都没画面就别往下走。
            attached = data.breakdown?.sources ?? attached
          }
          if (!attached.some((source) => source.kind === 'video')) {
            await api(`/breakdown?id=${encodeURIComponent(id)}`, null, 'DELETE').catch(() => {})
            throw new Error(t('needRealVideo'))
          }
          if (mounted.current) setUploadLabel(t('composeLabel'))
          const started = await api('/breakdown/start', {
            id,
            segments: breakdownSegments,
            analyze: breakdownAnalyze,
            overview: breakdownOverview,
            language,
            brief: breakdownBrief.trim(),
          })
          if (!mounted.current) return
          if (!started?.ok) throw new Error(String(started?.error || t('importFailed')))
          requestedOpenRef.current = id
          setBreakdownOpenId(id)
          setNotice(t('importStarted'))
        } catch (failure) {
          if (mounted.current) setBreakdownError(String(failure?.message || failure))
        } finally {
          if (mounted.current) {
            setBreakdownBusy(false)
            setUploadLabel('')
          }
          void load()
        }
      }

      const retryBreakdown = async (item) => {
        if (breakdownRetryId || breakdownIdBusy) return
        setBreakdownRetryId(item.id)
        setBreakdownError('')
        try {
          const data = await api('/breakdown/retry', { id: item.id })
          if (!mounted.current) return
          if (data.breakdown?.id) {
            requestedOpenRef.current = data.breakdown.id
            setBreakdownOpenId(data.breakdown.id)
          }
          void load()
        } catch (failure) {
          if (mounted.current) setBreakdownError(String(failure?.message || failure))
        } finally {
          if (mounted.current) setBreakdownRetryId('')
        }
      }

      const deleteBreakdown = async (item) => {
        if (breakdownIdBusy || breakdownRetryId) return
        if (!window.confirm(t('deleteBreakdownConfirm'))) return
        setBreakdownIdBusy(item.id)
        setBreakdownError('')
        try {
          await api(`/breakdown?id=${encodeURIComponent(item.id)}`, null, 'DELETE')
          if (!mounted.current) return
          if (breakdownOpenId === item.id) setBreakdownOpenId('')
          void load()
        } catch (failure) {
          if (mounted.current) setBreakdownError(String(failure?.message || failure))
        } finally {
          if (mounted.current) setBreakdownIdBusy('')
        }
      }

      /** 参考视频的一段 → 作品里的一个片段。关键帧进首帧库，标题脚本跟着过来。 */
      const addShot = async (item, shot) => {
        if (!work || shotBusy) return
        setShotBusy(`${item.id}:${shot.index}`)
        setBreakdownError('')
        try {
          const created = await addClip({ from: 'shot', breakdownId: item.id, shotIndex: shot.index })
          if (created) {
            setSelectedClipId(created.id)
            setNotice(t('shotAdded').replace('{name}', created.title || t('clipUntitled')))
          }
        } finally {
          if (mounted.current) setShotBusy('')
        }
      }

      const addAllShots = async (item) => {
        if (!work || shotBusy) return
        const shots = item.shots ?? []
        if (shots.length === 0) return
        setShotBusy(`${item.id}:all`)
        setBreakdownError('')
        let added = 0
        try {
          for (const shot of shots) {
            const created = await addClip({ from: 'shot', breakdownId: item.id, shotIndex: shot.index })
            if (created) added += 1
          }
          if (!mounted.current) return
          setNotice(t('shotsAdded').replace('{count}', String(added)))
          setRefOpen(false)
        } catch (failure) {
          if (mounted.current) setBreakdownError(String(failure?.message || failure))
        } finally {
          if (mounted.current) setShotBusy('')
        }
      }

      const addTake = async (take) => {
        const created = await addClip({ from: 'take', takeId: take.id })
        if (created) {
          setLibraryOpen(false)
          setNotice(t('takeAdded'))
        }
      }

      const usedTakes = new Set(clips.map((entry) => entry.take?.id).filter(Boolean))
      const runningBreakdown = breakdowns.find((item) => item.status === 'running') ?? null
      // 有声音却没拿到台词：只说这一次导入的结果，不翻旧账。
      const latestBreakdown = refBreakdowns.find((item) => item.status === 'succeeded') ?? null
      const missingLines = Boolean(latestBreakdown
        && latestBreakdown.hasAudio
        && (latestBreakdown.transcript ?? []).length === 0)
      const totalSeconds = clips.reduce((sum, entry) => sum + (Number(entry.take?.duration) || 0), 0)
      const exportedTake = work?.exportId ? history.find((entry) => entry.id === work.exportId) ?? null : null
      const exportStale = Boolean(exportedTake) && Number(work?.updatedAt ?? 0) > Number(exportedTake?.createdAt ?? 0)
      const readyCount = clips.filter((entry) => entry.take).length
      const activeWorkTitle = work?.title ?? ''

      const closeMenu = () => setMenu('')
      const toggleMenu = (name) => setMenu((current) => (current === name ? '' : name))
      const showGroup = providerList && Object.keys(providerList)

      // 工作台的「首帧 / 尾帧」字段只显示一张缩略图和选图入口；图库管理都在弹框里。
      const firstFrameItem = clip
        ? clip.keyframe ?? (clip.firstFrameFrom
            ? { url: `/cutroom/frame/${clip.firstFrameFrom}`, name: t('continueTake'), width: 0, height: 0 }
            : null)
        : null
      const lastFrameItem = clip?.lastFrame ?? null
      const galleryItems = state?.keyframes ?? []
      const galleryPicking = galleryRole === 'first' || galleryRole === 'last'
      const galleryCurrentId = galleryRole === 'first'
        ? clip?.keyframeId ?? ''
        : galleryRole === 'last' ? clip?.lastFrameId ?? '' : ''

      // 06 · 页签：编辑区一次只展开一段。页签上的小字是当前片段的真实参数。
      const editorTabs = [
        { id: 'script', label: t('tabScript'), title: t('sectionScript'), summary: '' },
        { id: 'params', label: t('tabParams'), title: t('sectionParams'), summary: clip ? [
            `${clip.duration} ${t('seconds')}`,
            hasFrame && effectiveMode !== 'reference' ? t('tabRatioAuto') : clip.ratio,
            clip.resolution,
          ].join(' · ') : '' },
        { id: 'model', label: t('tabModel'), title: t('sectionModel'), summary: clip ? [
            ...String(modelInfo ? modelName(t, modelInfo) : clip.model).split(' ').filter(Boolean),
            estimate === null ? t('priceUnavailable') : `${t('estimateInline')} ${estimateLabel}`,
          ].join(' · ') : '' },
      ]
      const onTabKeyDown = (event) => {
        const order = ['script', 'params', 'model']
        const from = order.indexOf(event.currentTarget.dataset.tab)
        if (from < 0) return
        let next = from
        if (event.key === 'ArrowLeft') next = (from + order.length - 1) % order.length
        else if (event.key === 'ArrowRight') next = (from + 1) % order.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = order.length - 1
        else return
        event.preventDefault()
        const id = order[next]
        setEditorTab(id)
        const sibling = event.currentTarget.parentElement?.querySelector(`[data-tab="${id}"]`)
        if (sibling) sibling.focus()
      }

      // 删除 / 保存 / 生成并排放在片段编辑版头右端：同一个片段的三件事，在同一处。
      const clipHeaderActions = clip
        ? h('div', { className: 't2v-actions t2v-head-actions' },
            isRunning
              ? h('span', { className: 't2v-hint', 'aria-live': 'polite' },
                  `${t('statusRunning')} · ${fmtElapsed(runningJob.elapsedMs ?? 0)}`)
              : null,
            dirty
              ? h('span', { className: 't2v-hint', style: { color: 'var(--t2v-warn)' } }, t('unsaved'))
              : null,
            h('button', {
              type: 'button',
              className: 't2v-iconbtn',
              title: t('removeClip'),
              'aria-label': t('removeClip'),
              onClick: () => void removeClip(),
            }, h(Icon, { name: 'trash', size: 15 })),
            h('button', {
              type: 'button',
              className: 't2v-iconbtn',
              disabled: clipSaveBusy,
              title: clipSaveBusy ? t('savingClip') : `${t('saveClip')} · ${t('saveClipHint')}`,
              'aria-label': clipSaveBusy ? t('savingClip') : t('saveClip'),
              onClick: () => void saveClipNow(),
            }, h(Icon, { name: 'save', size: 15 })),
            h('button', {
              type: 'button',
              className: 't2v-iconbtn t2v-iconbtn-go',
              disabled: !canGenerate,
              title: submitBusy ? t('submitting') : t('generate'),
              'aria-label': submitBusy ? t('submitting') : t('generate'),
              onClick: () => void generate(),
            }, h(Icon, { name: 'spark', size: 15 })),
          )
        : null

      const editor = clip
        ? h('div', { className: 't2v-editor' },
            h('div', { className: 't2v-tabs', role: 'tablist', 'aria-label': t('editorTabsLabel') },
              editorTabs.map((tab) => h('button', {
                key: tab.id,
                id: `t2v-tab-${tab.id}`,
                type: 'button',
                role: 'tab',
                className: 't2v-tab',
                'data-tab': tab.id,
                title: tab.title,
                'aria-selected': editorTab === tab.id ? 'true' : 'false',
                'aria-controls': `t2v-panel-${tab.id}`,
                tabIndex: editorTab === tab.id ? 0 : -1,
                onClick: () => setEditorTab(tab.id),
                onKeyDown: onTabKeyDown,
              },
                h('span', null, tab.label),
                tab.summary ? h('small', null, tab.summary) : null,
              )),
            ),
            characterIssue
              ? h('div', { className: 't2v-bad t2v-cast-warn t2v-cast-topwarn', role: 'alert' }, characterIssue)
              : null,
            h('section', {
              className: 't2v-block', id: 't2v-panel-script', role: 'tabpanel',
              'aria-labelledby': 't2v-tab-script', hidden: editorTab !== 'script',
            },
              h('div', { className: 't2v-field' },
                h('label', null, t('titleLabel')),
                h('input', {
                  className: 't2v-titlefield',
              value: clip.title,
              maxLength: 60,
              placeholder: t('titleFieldPlaceholder'),
              'aria-label': t('titleLabel'),
              autoComplete: 'off',
              onChange: (event) => queueClip({ title: event.target.value.slice(0, 60) }),
              onBlur: () => { void flushClip() },
                }),
              ),
              h('div', { className: 't2v-field' },
                h('label', null, t('promptLabel')),
                h('div', { className: 't2v-script-wrap' },
                  h('textarea', {
                    className: 't2v-textarea',
                    ref: scriptRef,
                    value: clip.script,
                    placeholder: hasFrame ? t('continuePlaceholder') : t('promptPlaceholder'),
                    'aria-label': t('promptLabel'),
                    onChange: (event) => queueClip({ script: Array.from(event.target.value).slice(0, 2000).join('') }),
                    onBlur: () => { void flushClip() },
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                        event.preventDefault()
                        void flushClip().then(() => { void generate() })
                      }
                    },
                  }),
                  h('button', {
                    type: 'button',
                    className: 't2v-expand',
                    'aria-haspopup': 'dialog',
                    title: t('scriptExpandHint'),
                    'aria-label': t('scriptExpandHint'),
                    // 先把焦点交给输入框：关掉大窗时 Dialog 会把焦点还回这里，
                    // 输入框重新成为 :focus-within，右上角的「放大编辑」也跟着回来。
                    onClick: () => { scriptRef.current?.focus(); setScriptOpen(true) },
                  }, h(Icon, { name: 'expand', size: 12 }), t('scriptExpand')),
                ),
              ),
            ),
            h('section', {
              className: 't2v-block', id: 't2v-panel-params', role: 'tabpanel',
              'aria-labelledby': 't2v-tab-params', hidden: editorTab !== 'params',
            },
              h('div', { className: 't2v-cast-clip' },
                h('div', { className: 't2v-cast-clip-head' },
                  h('span', { className: 't2v-cast-clip-title' }, t('castClipTitle')),
                  cast.length > 0
                    ? h('button', {
                        type: 'button', className: 't2v-cast-manage',
                        onClick: openCast, title: t('castManageTitle'),
                      }, h(Icon, { name: 'users', size: 12 }), t('castManage'))
                    : null,
                ),
                cast.length === 0
                  ? h('div', { className: 't2v-cast-clip-empty' },
                      h('span', null, t('castEmpty')),
                      h('button', { type: 'button', className: 't2v-btn t2v-cast-manage', onClick: openCast },
                        h(Icon, { name: 'plus', size: 13 }), t('castAdd')),
                    )
                  : h('div', { className: 't2v-cast-chips', role: 'group', 'aria-label': t('castClipTitle') },
                      cast.map((character) => {
                        const selected = clipCharacterIds.includes(character.id)
                        return h('button', {
                          key: character.id,
                          type: 'button',
                          className: 't2v-cast-chip',
                          'data-on': selected ? '1' : '0',
                          'aria-pressed': selected ? 'true' : 'false',
                          title: character.description || t('castNoDesc'),
                          onClick: () => toggleClipCharacter(character.id),
                        },
                          character.refs?.[0]
                            ? h('img', { src: character.refs[0].url, alt: '' })
                            : h('span', { className: 't2v-cast-initial' }, character.name.slice(0, 1)),
                          h('span', null, character.name),
                          selected ? h(Icon, { name: 'check', size: 11 }) : null,
                        )
                      }),
                    ),
                h('p', { className: 't2v-dialog-hint t2v-cast-clip-hint' },
                  cast.length === 0 ? t('castClipHint') : (clipCharacters.length === 0 ? t('castClipNone') : t('castClipHint'))),
                clipCharacters.length > 0 && effectiveMode === 'reference' && !characterIssue
                  ? h('p', { className: 't2v-cast-summary' },
                      t('castWillSend')
                        .replace('{characters}', String(clipCharacters.length))
                        .replace('{images}', String(clipReferenceCount)))
                  : null,
                needsModeChoice
                  ? h('div', { className: 't2v-cast-mode' },
                      h('div', { className: 't2v-cast-mode-head' },
                        h('span', { className: 't2v-cast-clip-title' }, t('castModeLabel')),
                        h('div', { className: 't2v-seg', role: 'group', 'aria-label': t('castModeLabel') },
                          h('button', {
                            type: 'button',
                            'data-on': effectiveMode === 'reference' ? '1' : '0',
                            'aria-pressed': effectiveMode === 'reference' ? 'true' : 'false',
                            onClick: () => {
                              queueClip({ generationMode: 'reference' })
                              setNotice(t('castModeNotice'))
                            },
                          }, t('castModeReference')),
                          h('button', {
                            type: 'button',
                            'data-on': effectiveMode === 'frames' ? '1' : '0',
                            'aria-pressed': effectiveMode === 'frames' ? 'true' : 'false',
                            onClick: () => {
                              queueClip({ generationMode: 'frames' })
                              setNotice(t('frameModeNotice'))
                            },
                          }, t('castModeFrames')),
                        ),
                      ),
                      h('p', { className: 't2v-dialog-hint' },
                        effectiveMode === 'reference' ? t('castModeReferenceHint') : t('castModeFramesHint')),
                    )
                  : (clipCharacters.length > 0 && !hasFrame
                      ? h('p', { className: 't2v-dialog-hint' }, t('castModeAutoHint'))
                      : null),
              ),
              h('div', { className: 't2v-fields' },
              h('div', { className: 't2v-field' },
                h('label', null, t('durationUnit')),
                h('select', {
                  className: 't2v-select',
                  'aria-label': t('durationLabel'),
                  value: clip.duration,
                  onChange: (event) => queueClip({ duration: Number(event.target.value) }),
                }, durations.map((value) => h('option', { key: value, value }, String(value)))),
              ),
              h('div', { className: 't2v-field' },
                h('label', null, t('ratioLabel')),
                hasFrame && effectiveMode !== 'reference'
                  ? h('div', { className: 't2v-static', title: t('firstFrameAuto') }, t('ratioAuto'))
                  : h('select', {
                      className: 't2v-select',
                      'aria-label': t('ratioLabel'),
                      value: clip.ratio,
                      onChange: (event) => queueClip({ ratio: event.target.value }),
                    }, ratios.map((value) => h('option', { key: value, value }, value))),
              ),
              h('div', { className: 't2v-field' },
                h('label', null, t('resolutionLabel')),
                h('select', {
                  className: 't2v-select',
                  'aria-label': t('resolutionLabel'),
                  value: clip.resolution,
                  onChange: (event) => queueClip({ resolution: event.target.value }),
                }, resolutions.map((value) => h('option', { key: value, value }, value))),
              ),
            ),
            h('div', { className: 't2v-frames' },
              h('div', { className: 't2v-field' },
                h('label', null, t('keyframeLabel')),
                h('div', { className: 't2v-frame-pick' },
                  h('button', {
                    type: 'button',
                    className: 't2v-frame-btn',
                    'data-on': firstFrameItem ? '1' : '0',
                    'aria-haspopup': 'dialog',
                    'aria-label': firstFrameItem
                      ? `${t('firstFrameTag')} · ${firstFrameItem.name} · ${t('keyframeChange')}`
                      : t('pickFirstFrame'),
                    title: firstFrameItem
                      ? `${firstFrameItem.name}${firstFrameItem.width ? ` · ${firstFrameItem.width}×${firstFrameItem.height}` : ''}`
                      : t('pickFirstFrame'),
                    onClick: () => openGallery('first'),
                    ...(firstFrameItem ? framePreviewProps(firstFrameItem) : {}),
                  },
                    firstFrameItem
                      ? h(FrameImage, { src: firstFrameItem.url, alt: '' })
                      : h(Icon, { name: 'plus', size: 13 }),
                    h('span', { className: 't2v-frame-btn-label' },
                      firstFrameItem ? t('keyframeChange') : t('chooseFrame')),
                  ),
                  firstFrameItem
                    ? h('button', {
                        type: 'button',
                        className: 't2v-frame-clear',
                        title: `${t('frameClear')} ${t('firstFrameTag')}`,
                        'aria-label': `${t('frameClear')} ${t('firstFrameTag')}`,
                        onClick: clearFirstFrame,
                      }, t('frameClear'))
                    : null,
                ),
              ),
              h('div', { className: 't2v-field' },
                h('label', null, t('lastFrameLabel')),
                h('div', { className: 't2v-frame-pick' },
                  h('button', {
                    type: 'button',
                    className: 't2v-frame-btn',
                    'data-on': lastFrameItem ? '1' : '0',
                    'aria-haspopup': 'dialog',
                    'aria-label': lastFrameItem
                      ? `${t('lastFrameTag')} · ${lastFrameItem.name} · ${t('keyframeChange')}`
                      : t('pickLastFrame'),
                    title: lastFrameItem
                      ? `${lastFrameItem.name}${lastFrameItem.width ? ` · ${lastFrameItem.width}×${lastFrameItem.height}` : ''}`
                      : t('pickLastFrame'),
                    onClick: () => openGallery('last'),
                    ...(lastFrameItem ? framePreviewProps(lastFrameItem) : {}),
                  },
                    lastFrameItem
                      ? h(FrameImage, { src: lastFrameItem.url, alt: '' })
                      : h(Icon, { name: 'plus', size: 13 }),
                    h('span', { className: 't2v-frame-btn-label' },
                      lastFrameItem ? t('keyframeChange') : t('chooseFrame')),
                  ),
                  lastFrameItem
                    ? h('button', {
                        type: 'button',
                        className: 't2v-frame-clear',
                        title: `${t('frameClear')} ${t('lastFrameTag')}`,
                        'aria-label': `${t('frameClear')} ${t('lastFrameTag')}`,
                        onClick: clearLastFrame,
                      }, t('frameClear'))
                    : null,
                ),
              ),
            ),
            ),
            modelInfo
              ? h('section', {
                  className: 't2v-block', id: 't2v-panel-model', role: 'tabpanel',
                  'aria-labelledby': 't2v-tab-model', hidden: editorTab !== 'model',
                },
                  h('div', { className: 't2v-model-body' },
                    h('div', { className: 't2v-model-row' },
                      h('div', { className: 't2v-seg', role: 'group', 'aria-label': t('providerLabel') },
                        (showGroup ?? []).map((id) => h('button', {
                          key: id,
                          type: 'button',
                          'data-on': id === clip.provider ? '1' : '0',
                          'aria-pressed': id === clip.provider ? 'true' : 'false',
                          onClick: () => switchProvider(id),
                        }, providerName(t, id))),
                      ),
                      h('select', {
                        className: 't2v-select',
                        style: { minWidth: '128px', maxWidth: '200px' },
                        'aria-label': t('modelLabel'),
                        value: clip.model,
                        onChange: (event) => changeModel(event.target.value),
                      }, (providerInfo?.models ?? []).map((item) => h('option', { key: item.id, value: item.id }, modelName(t, item)))),
                    ),
                    estimate === null
                      ? h('div', { className: 't2v-model-calc' }, t('priceUnavailable'))
                      : h('div', { className: 't2v-model-calc' },
                          h('span', null, t('estimateInline')),
                          h('b', null, estimateLabel),
                          estimateCny ? h('span', null, estimateCny) : null,
                          h('span', null,
                            `· ${Number.isFinite(Number(unitPrice)) ? unitMoney(currency, unitPrice) : '—'}${t('perSecond')} × ${clip.duration}${t('seconds')}`),
                        ),
                    h('details', { className: 't2v-price-details' },
                      h('summary', null,
                        h('span', null, `${t('priceTable')} · ${providerName(t, clip.provider)}`),
                        h('span', { className: 't2v-price-asof' }, `${t('priceAsOf')} ${state?.pricing?.asOf ?? ''}`),
                        h('i', { className: 't2v-caret', 'aria-hidden': 'true' }),
                      ),
                      h('div', { className: 't2v-price-body' },
                        h('div', { className: 't2v-price-scroll' },
                          h('table', { className: 't2v-price-table' },
                            h('thead', null, h('tr', null,
                              h('th', { scope: 'col' }, t('priceTableModel')),
                              h('th', { scope: 'col' }, t('priceTableResolution')),
                              h('th', { scope: 'col' }, t('priceTablePrice')),
                            )),
                            h('tbody', null, (providerInfo?.models ?? []).flatMap((model) => model.resolutions.map((resolution) => {
                              const price = model.price?.[resolution]
                              const modelCurrency = model.currency ?? currency
                              const cny = modelCurrency === 'USD' && Number.isFinite(Number(price))
                                ? price * (Number(state?.pricing?.usdToCny) || 7.2)
                                : null
                              return h('tr', {
                                key: `${model.id}:${resolution}`,
                                'data-on': model.id === clip.model && resolution === clip.resolution ? '1' : '0',
                              },
                                h('td', null, modelName(t, model)),
                                h('td', null, resolution),
                                h('td', null,
                                  Number.isFinite(Number(price)) ? unitMoney(modelCurrency, price) : '—',
                                  cny ? h('span', { className: 't2v-price-cny' }, `≈¥${cny.toFixed(4)}${t('perSecond')}`) : null,
                                ),
                              )
                            }))),
                          ),
                        ),
                        h('p', { className: 't2v-price-note' },
                          currency === 'USD' ? t('priceNoteUsd') : t('priceNoteCny')),
                      ),
                    ),
                  ),
              )
              : h('section', {
                  className: 't2v-block', id: 't2v-panel-model', role: 'tabpanel',
                  'aria-labelledby': 't2v-tab-model', hidden: editorTab !== 'model',
                }, h('p', { className: 't2v-tab-empty' }, t('noModelInfo'))),
            !keyConfigured && stateReady
              ? h('div', { className: 't2v-warnbox' },
                  h('b', null, `${t('needKeyTitle')} · ${providerName(t, clip.provider)}`),
                  h('div', null, t('needKeyHint')),
                  h('div', { className: 't2v-warn-actions' },
                    h('button', {
                      type: 'button', className: 't2v-btn',
                      style: { height: '28px', padding: '0 10px', fontSize: '11.5px' },
                      onClick: openKeyDialog,
                    }, t('fillKey')),
                    h('button', {
                      type: 'button', className: 't2v-btn',
                      style: { height: '28px', padding: '0 10px', fontSize: '11.5px' },
                      onClick: () => {
                        const params = providerList.minimax?.current ?? {}
                        queueClip({ provider: 'minimax', ...params })
                      },
                    }, t('switchProvider')),
                  ),
                )
              : null,
            runningJob && runningJob.status === 'failed'
              ? h('div', { className: 't2v-bad', role: 'alert' },
                  `${t('errorPrefix')}${runningJob.error || t('unknownReason')}${runningJob.hint ? `\n${runningJob.hint}` : ''}`)
              : null,
            actionError
              ? h('div', { className: 't2v-bad', role: 'alert' }, `${t('errorPrefix')}${actionError}`)
              : null,
          )
        : null

      const player = clip
        ? h('div', { className: 't2v-player' },
            h('div', { className: 't2v-player-head' },
              h('span', { className: 't2v-player-k' }, playing ? t('playingWork') : t('playerHead')),
              playing
                ? h('span', { className: 't2v-state', 'data-tone': 'run' }, h('i', null),
                    `${playAt + 1}/${playable.length}`)
                // 出片过程中这一格说的是「这版正在出」，不是旧片的状态：
                // 第一次生成没有旧片，再出一版时旧片还在：两种情况都得先看到生成中。
                : isRunning
                  ? h('span', { className: 't2v-state', 'data-tone': 'run' }, h('i', null),
                      runningJob.status === 'downloading'
                        ? t('statusDownloading')
                        : `${t('statusRunning')} · ${fmtElapsed(runningJob.elapsedMs ?? 0)}`)
                  : playerTake
                    ? h('span', { className: 't2v-state', 'data-tone': 'ok' }, h('i', null), t('statusSucceeded'))
                    : null,
              h('span', { className: 't2v-player-time' }, playerClip?.title || ''),
            ),
            h('div', {
              className: 't2v-frame',
              'data-empty': playerTake ? '0' : '1',
              // 画框按当前片段的画面比例走：竖屏素材/9:16 就是竖画框。
              style: { aspectRatio: String(playerAspect), maxWidth: `calc(46vh * ${playerAspect})`, marginInline: 'auto' },
            },
              playerTake
                ? h('video', {
                    key: `${playerClip?.id}:${playerTake.id}`,
                    ref: videoRef,
                    src: playerTake.media,
                    controls: true,
                    playsInline: true,
                    autoPlay: playing,
                    preload: 'metadata',
                    onEnded: onPlayerEnded,
                    onLoadedMetadata: (event) => {
                      const node = event.currentTarget
                      setPlayerDims({ id: playerTake.id, width: node.videoWidth || 0, height: node.videoHeight || 0 })
                    },
                  })
                : isRunning
                  ? h('div', { className: 't2v-frame-empty', 'data-busy': '1' },
                      h('i', { className: 't2v-spin', 'aria-hidden': 'true' }),
                      h('b', null, t('frameBusyTitle')),
                      h('span', null, t('frameBusyHint')),
                    )
                  : h('div', { className: 't2v-frame-empty' },
                      h(Icon, { name: 'film', size: 26 }),
                      h('b', null, t('frameEmptyTitle')),
                      h('span', null, t('frameEmptyHint')),
                    ),
            ),
            h(MetaRow, { t, take: playerTake, dims: playerDims && playerTake && playerDims.id === playerTake.id ? playerDims : null }),
            takeList.length > 0
              ? h('div', { className: 't2v-takes' },
                  h('span', { className: 't2v-takes-label' }, t('takesLabel')),
                  takeList.map((take) => {
                    const chosen = take.id === (clip.take?.id ?? '')
                    const versionLabel = `${t('takeShort')}${takeVersion.get(take.id) ?? '?'}`
                    return h('span', { key: take.id, className: 't2v-take-group', 'data-on': chosen ? '1' : '0' },
                      h('button', {
                        type: 'button',
                        className: 't2v-take',
                        'data-on': chosen ? '1' : '0',
                        'aria-pressed': chosen ? 'true' : 'false',
                        disabled: Boolean(takeBusy),
                        title: `${fmtTime(take.createdAt)}${take.title ? ` · ${take.title}` : ''}`,
                        onClick: () => { void chooseTake(take.id) },
                      },
                        h('i', { 'aria-hidden': 'true' }),
                        `${versionLabel} · ${fmtSeconds(take.duration)}${t('seconds')}`,
                      ),
                      // 删除只跟在选中的那一版后面：删的就是它，不用猜删的是哪条。
                      chosen
                        ? h('button', {
                            type: 'button',
                            className: 't2v-take-drop',
                            title: `${t('deleteTake')} · ${versionLabel}`,
                            'aria-label': `${t('deleteTake')} · ${versionLabel}`,
                            disabled: Boolean(takeBusy),
                            onClick: () => void deleteTake(),
                          }, h(Icon, { name: 'trash', size: 13 }))
                        : null,
                    )
                  }),
                )
              : null,
            playerTake?.path
              ? h('div', { className: 't2v-path' },
                  h('code', { title: playerTake.path }, playerTake.path),
                  h('button', {
                    type: 'button', className: 't2v-btn',
                    onClick: () => void copyPath(playerTake.path),
                  }, t('copyPath')),
                  h('a', {
                    className: 't2v-btn',
                    href: playerTake.media,
                    download: String(playerTake.path).split('/').pop() || 'take.mp4',
                  }, t('download')),
                )
              : null,
          )
        : null

      const strip = h('div', {
        className: 't2v-strip',
        role: 'group',
        'aria-label': t('stripLabel'),
        ref: stripRef,
        'data-drag': reorder.active ? '1' : '0',
        onKeyDown: reorderByKey,
      },
        orderedClips.map((entry, index) => h(ClipCell, {
          key: entry.id,
          t,
          clip: entry,
          cast,
          index,
          active: entry.id === clip?.id,
          dragging: entry.id === reorder.dragId,
          job: jobForClip(entry.id),
          onSelect: () => { if (!reorder.ignoreClick(entry.id)) selectClip(entry.id) },
          onGrab: (event) => reorder.start(event, entry.id),
        })),
        h('button', {
          type: 'button',
          className: 't2v-add-cell',
          onClick: () => setAddOpen(true),
          'aria-haspopup': 'dialog',
        },
          h(Icon, { name: 'plus', size: 18 }),
          t('addClip'),
        ),
      )

      let framePreviewStyle = null
      if (framePreview) {
        const viewWidth = typeof window === 'undefined' ? 1280 : window.innerWidth
        const viewHeight = typeof window === 'undefined' ? 800 : window.innerHeight
        const boxWidth = 260
        const flip = framePreview.right + 10 + boxWidth > viewWidth - 8
        framePreviewStyle = {
          left: `${flip ? Math.max(8, framePreview.left - boxWidth - 10) : framePreview.right + 10}px`,
          top: `${Math.max(8, Math.min(framePreview.top - 8, viewHeight - 380))}px`,
        }
      }

      let castDialog = null
      if (castOpen) {
        const form = castForm
        const editing = Boolean(form?.id)
        const formRefs = form ? castRefsCount(form) : 0
        const visibleExisting = form ? form.existingRefs.filter((ref) => !form.removedRefIds.includes(ref.id)) : []
        const canAddMore = Boolean(form) && formRefs < 3 && !castImageBusy && !castBusy
        const title = form ? (editing ? t('castEditTitle') : t('castNewTitle')) : t('castTitle')
        const subtitle = form ? t('castFormSubtitle') : t('castSubtitle')
        const formBody = form
          ? h('div', { className: 't2v-dialog-body t2v-cast-form' },
              castError ? h('div', { className: 't2v-bad', role: 'alert' }, castError) : null,
              h('div', { className: 't2v-field' },
                h('label', { htmlFor: 't2v-cast-name' }, t('castName')),
                h('input', {
                  id: 't2v-cast-name', className: 't2v-titlefield', value: form.name, maxLength: 30,
                  placeholder: t('castNamePlaceholder'), autoFocus: true, autoComplete: 'off',
                  onChange: (event) => setCastForm((current) => (current ? { ...current, name: event.target.value.slice(0, 30) } : current)),
                }),
              ),
              h('div', { className: 't2v-field' },
                h('label', { htmlFor: 't2v-cast-desc' }, t('castDesc')),
                h('textarea', {
                  id: 't2v-cast-desc', className: 't2v-textarea t2v-cast-textarea', value: form.description, maxLength: 300,
                  placeholder: t('castDescPlaceholder'), rows: 4,
                  onChange: (event) => setCastForm((current) => (current ? { ...current, description: event.target.value.slice(0, 300) } : current)),
                }),
                h('p', { className: 't2v-dialog-hint' }, t('castDescHint')),
              ),
              h('div', { className: 't2v-field' },
                h('div', { className: 't2v-cast-refs-head' },
                  h('label', null, t('castRefs')),
                  h('span', { className: 't2v-cast-refcount' }, `${formRefs}/3`),
                ),
                h('p', { className: 't2v-dialog-hint' }, t('castRefsHint')),
                h('div', { className: 't2v-cast-refgrid' },
                  visibleExisting.map((ref, index) => h('div', { key: ref.id, className: 't2v-cast-ref' },
                    h('img', { src: ref.url, alt: '', loading: 'lazy' }),
                    index === 0 ? h('span', { className: 't2v-cast-primary' }, t('castPrimary')) : null,
                    h('button', {
                      type: 'button', className: 't2v-cast-refx', title: t('castRemoveRef'),
                      'aria-label': `${t('castRemoveRef')} ${ref.name || ''}`.trim(),
                      disabled: castBusy,
                      onClick: () => toggleCastExistingRef(ref.id),
                    }, '×'),
                  )),
                  form.newRefs.map((ref) => h('div', { key: ref.key, className: 't2v-cast-ref' },
                    h('img', { src: ref.dataUrl, alt: '', loading: 'lazy' }),
                    h('button', {
                      type: 'button', className: 't2v-cast-refx', title: t('castRemoveRef'),
                      'aria-label': `${t('castRemove')} ${ref.name || ''}`.trim(),
                      disabled: castBusy,
                      onClick: () => removeNewCastRef(ref.key),
                    }, '×'),
                  )),
                  canAddMore
                    ? h('button', {
                        type: 'button', className: 't2v-cast-addref', disabled: castImageBusy || castBusy,
                        onClick: () => castFileRef.current?.click(),
                      },
                        h(Icon, { name: 'plus', size: 16 }),
                        castImageBusy ? t('castImageBusy') : t('castAddRefs'),
                      )
                    : null,
                ),
                h('input', {
                  ref: castFileRef, type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true,
                  style: { display: 'none' }, onChange: (event) => void addCharacterImages(event),
                }),
              ),
              h('label', { className: 't2v-cast-series' },
                h('input', {
                  type: 'checkbox', checked: Boolean(form.series),
                  onChange: (event) => setCastForm((current) => (current ? { ...current, series: event.target.checked } : current)),
                }),
                h('span', null,
                  h('b', null, t('castSeries')),
                  h('small', null, form.series ? t('castSeriesHint') : t('castSeriesOffHint')),
                ),
              ),
            )
          : h('div', { className: 't2v-dialog-body t2v-cast-body' },
              castError ? h('div', { className: 't2v-bad', role: 'alert' }, castError) : null,
              h('div', { className: 't2v-cast-toolbar' },
                h('p', { className: 't2v-dialog-hint' }, t('castApplyHint')),
                h('div', { className: 't2v-cast-toolbar-actions' },
                  h('button', {
                    type: 'button', className: 't2v-btn',
                    disabled: castBusy || clips.length === 0 || !cast.some((item) => item.series !== false),
                    onClick: () => void applyCharacters(),
                  }, t('castApplyAll')),
                  h('button', {
                    type: 'button', className: 't2v-btn t2v-btn-primary', disabled: castBusy,
                    onClick: startNewCharacter,
                  }, h(Icon, { name: 'plus', size: 14 }), t('castAdd')),
                ),
              ),
              cast.length === 0
                ? h('div', { className: 't2v-cast-empty' },
                    h(Icon, { name: 'users', size: 28 }),
                    h('b', null, t('castEmptyTitle')),
                    h('p', null, t('castEmpty')),
                  )
                : h('div', { className: 't2v-cast-grid' },
                    cast.map((character) => {
                      const used = clips.filter((entry) => (entry.characterIds ?? []).includes(character.id)).length
                      return h('article', { key: character.id, className: 't2v-cast-card' },
                        h('div', { className: 't2v-cast-card-head' },
                          h('div', { className: 't2v-cast-avatar' },
                            character.refs?.[0]
                              ? h('img', { src: character.refs[0].url, alt: '' })
                              : h(Icon, { name: 'users', size: 20 })),
                          h('div', { className: 't2v-cast-card-id' },
                            h('div', { className: 't2v-cast-card-name' },
                              h('b', null, character.name),
                              h('span', {
                                className: 't2v-cast-badge',
                                'data-series': character.series !== false ? '1' : '0',
                              }, character.series !== false ? t('castSeries') : t('castPerClip')),
                            ),
                            h('span', { className: 't2v-cast-used' },
                              t('castUsedIn').replace('{count}', String(used))),
                          ),
                          h('div', { className: 't2v-cast-card-tools' },
                            h('button', {
                              type: 'button', className: 't2v-btn', disabled: castBusy,
                              onClick: () => editCharacter(character),
                            }, t('castEdit')),
                            h('button', {
                              type: 'button', className: 't2v-btn t2v-btn-danger', disabled: castBusy,
                              onClick: () => void deleteCharacter(character),
                            }, t('castDelete')),
                          ),
                        ),
                        character.description
                          ? h('p', { className: 't2v-cast-desc' }, character.description)
                          : h('p', { className: 't2v-cast-desc', 'data-empty': '1' }, t('castNoDesc')),
                        h('div', { className: 't2v-cast-thumbs' },
                          (character.refs ?? []).map((ref, index) => h('span', {
                            key: ref.id, className: 't2v-cast-thumb', title: ref.name,
                          },
                            h('img', { src: ref.url, alt: '', loading: 'lazy' }),
                            index === 0 ? h('small', null, t('castPrimary')) : null,
                          )),
                        ),
                      )
                    }),
                  ),
            )
        castDialog = h(Dialog, {
          title,
          subtitle,
          wide: true,
          closeLabel: t('closeDialog'),
          onClose: closeCast,
        },
          formBody,
          form
            ? h('div', { className: 't2v-dialog-foot' },
                h('button', {
                  type: 'button', className: 't2v-btn', disabled: castBusy || castImageBusy,
                  onClick: () => { setCastForm(null); setCastError('') },
                }, t('castBack')),
                h('div', { className: 't2v-dialog-actions' },
                  h('button', {
                    type: 'button', className: 't2v-btn', disabled: castBusy || castImageBusy,
                    onClick: closeCast,
                  }, t('castCancel')),
                  h('button', {
                    type: 'button', className: 't2v-btn t2v-btn-primary',
                    disabled: castBusy || castImageBusy || !form.name.trim() || formRefs < 1,
                    onClick: () => void saveCharacter(),
                  }, castBusy ? t('castSaving') : (editing ? t('castSave') : t('castCreate'))),
                ),
              )
            : h('div', { className: 't2v-dialog-foot' },
                h('div', { className: 't2v-dialog-actions' },
                  h('button', {
                    type: 'button', className: 't2v-btn', disabled: castBusy,
                    onClick: closeCast,
                  }, t('closeDialog')),
                ),
              ),
        )
      }

      return h('div', {
        className: 't2v-root',
        ref: rootRef,
        'data-modal': keyOpen || scriptOpen || libraryOpen || refOpen || addOpen || galleryRole !== null || castOpen ? '1' : '0',
      },
        h('style', null, CSS),
        h('div', { className: 't2v-shell' },
          h('div', { className: 't2v-brand' },
            h('div', { className: 't2v-brand-id' },
              h('h1', null, t('title')),
              state?.version ? h('span', { className: 't2v-version', title: `${t('versionLabel')} v${state.version}` }, `v${state.version}`) : null,
            ),
            h('div', { className: 't2v-brand-tools' },
              stateReady && !hostOutdated
                ? h('button', {
                    type: 'button',
                    className: 't2v-chip t2v-navbtn',
                    'data-on': view === 'works' ? '1' : '0',
                    'aria-label': `${t('worksTitle')} · ${works.length}`,
                    title: t('worksTitle'),
                    // 已经站在列表页时，再点一下就回工作台，不做无响应的按钮。
                    onClick: view === 'works' ? () => setView('work') : openWorks,
                  },
                    h(Icon, { name: 'grid', size: 14 }),
                    t('worksTitle'),
                    h('span', { className: 't2v-navcount' }, String(works.length)),
                  )
                : null,
              stateReady && !hostOutdated
                ? h('button', {
                    type: 'button',
                    className: 't2v-chip t2v-navbtn',
                    'data-on': galleryRole !== null ? '1' : '0',
                    'aria-label': `${t('galleryTitle')} · ${galleryItems.length}`,
                    title: t('galleryTitle'),
                    'aria-haspopup': 'dialog',
                    onClick: () => openGallery('manage'),
                  },
                    h(Icon, { name: 'image', size: 14 }),
                    t('galleryTitle'),
                    h('span', { className: 't2v-navcount' }, String(galleryItems.length)),
                  )
                : null,
              h('button', {
                type: 'button',
                className: 't2v-chip',
                'data-ok': stateReady ? (keyConfigured ? '1' : '0') : '2',
                title: keyInfo?.ref ? keyInfo.ref : t('keyTitle'),
                onClick: openKeyDialog,
                'aria-haspopup': 'dialog',
              },
                h('i', { className: 't2v-dot' }),
                stateReady ? (keyConfigured ? t('keyConfigured') : t('keyMissing')) : t('loading'),
              ),
            ),
          ),

          loadError
            ? h('div', { className: 't2v-bad', role: 'alert', style: { marginBottom: '14px' } },
                `${t('errorPrefix')}${loadError}`)
            : null,

          hostOutdated
            ? h('div', { className: 't2v-empty', style: { marginTop: '18px' } },
                h(Icon, { name: 'film', size: 30 }),
                h('b', null, t('needRestartTitle')),
                h('span', null, t('needRestartHint')),
              )
            : !stateReady
            ? h('div', { className: 't2v-skel' }, h('i', { className: 't2v-spin' }), t('loading'))
            : view === 'works'
            ? h(WorksBoard, {
                t,
                works,
                activeId: work?.id ?? '',
                limit: Number(state?.work?.limit) || 12,
                busy: createBusy,
                error: actionError,
                onBack: () => setView('work'),
                onOpen: openWork,
                onNew: () => void createWork(),
                onRename: (id, title) => void renameWorkById(id, title),
                onDelete: (item) => void deleteWork(item),
              })
            : work === null
              ? h('div', { className: 't2v-empty' },
                  h(Icon, { name: 'film', size: 30 }),
                  h('b', null, t('worksEmptyTitle')),
                  h('span', null, t('worksEmptyHint')),
                  h('div', { className: 't2v-empty-actions' },
                    h('button', { type: 'button', className: 't2v-btn t2v-btn-primary', onClick: () => void createWork() },
                      t('newWork')),
                  ),
                )
              : h('div', null,
                  h('header', { className: 't2v-work' },
                    h('div', { className: 't2v-work-row' },
                      h('div', { className: 't2v-work-id' },
                        h('input', {
                          className: 't2v-work-title',
                          value: activeWorkTitle,
                          maxLength: 60,
                          placeholder: t('workTitlePlaceholder'),
                          'aria-label': t('workTitlePlaceholder'),
                          onChange: (event) => queueWorkTitle(event.target.value.slice(0, 60)),
                          onBlur: () => { void flushWorkTitle() },
                        }),
                        h('button', {
                          type: 'button',
                          className: 't2v-iconbtn',
                          title: t('workMenu'),
                          'aria-label': t('workMenu'),
                          'aria-haspopup': 'menu',
                          'aria-expanded': menu === 'work' ? 'true' : 'false',
                          onClick: () => toggleMenu('work'),
                        }, h(Icon, { name: 'down', size: 15 })),
                        menu === 'work'
                          ? h('div', { className: 't2v-menu' },
                              h('div', { className: 't2v-menu-label' }, t('switchWork')),
                              workList.map((item) => h('button', {
                                key: item.id,
                                type: 'button',
                                'data-on': item.id === work.id ? '1' : '0',
                                onClick: () => switchWork(item.id),
                              },
                                item.id === work.id ? h(Icon, { name: 'check', size: 14 }) : h(Icon, { name: 'film', size: 14 }),
                                item.title || t('workUntitled'),
                                h('span', { className: 't2v-count' }, String((item.clips ?? []).length)),
                              )),
                              h('hr'),
                              h('button', { type: 'button', onClick: () => void createWork() },
                                h(Icon, { name: 'plus', size: 14 }), t('newWork')),
                              h('button', {
                                type: 'button', 'data-danger': '1',
                                onClick: () => void deleteWork(),
                              }, h(Icon, { name: 'trash', size: 14 }), t('deleteWork')),
                            )
                          : null,
                      ),
                      h('div', { className: 't2v-work-actions' },
                        h('div', { className: 't2v-save', 'aria-live': 'polite' },
                          dirty || titleDirty
                            ? h('span', { className: 't2v-save-state', 'data-tone': 'warn' }, t('unsaved'))
                            : h('span', {
                                className: 't2v-save-state',
                                // 相对时间给眼睛，「已保存 · 12 分钟前」不会被读成保存耗时；绝对时间放 title。
                                title: fmtTime(savedAt || work?.updatedAt),
                              }, `${t('saved')} · ${fmtAgo(t, savedAt || work?.updatedAt)}`),
                          h('button', {
                            type: 'button',
                            className: 't2v-btn t2v-btn-save',
                            'data-dirty': dirty || titleDirty ? '1' : '0',
                            disabled: saveBusy,
                            title: t('saveHint'),
                            onClick: () => void saveAll(),
                          },
                            h(Icon, { name: 'save', size: 14 }),
                            saveBusy ? t('savingWork') : t('saveWork'),
                          ),
                        ),
                        h('button', {
                          type: 'button',
                          className: 't2v-btn',
                          disabled: playable.length === 0,
                          onClick: playing ? stopPlay : startPlay,
                        }, h(Icon, { name: playing ? 'stop' : 'play', size: 14 }), playing ? t('stopPlay') : t('playWork')),
                        h('button', {
                          type: 'button',
                          className: 't2v-btn t2v-btn-primary',
                          disabled: clips.length === 0 || mergeBusy || readyCount < clips.length,
                          title: readyCount < clips.length ? t('exportPending') : t('exportHint'),
                          onClick: () => void exportWork(),
                        }, mergeBusy ? t('exporting') : exportedTake ? t('reExport') : t('exportWork')),
                      ),
                    ),
                    h('div', { className: 't2v-work-meta' },
                      h('button', {
                        type: 'button',
                        className: 't2v-chip t2v-cast-entry',
                        title: t('castManageTitle'),
                        'aria-haspopup': 'dialog',
                        onClick: openCast,
                      },
                        h(Icon, { name: 'users', size: 13 }),
                        `${t('castLabel')} ${cast.length}`,
                      ),
                      h('span', { className: 't2v-sep' }, '·'),
                      h('span', null, h('b', null, String(clips.length)), ` ${t('clipCount')}`),
                      h('span', { className: 't2v-sep' }, '·'),
                      h('span', null, totalSeconds > 0 ? fmtClock(totalSeconds) : '—'),
                      h('span', { className: 't2v-sep' }, '·'),
                      h('span', null, `${t('readyCount')} ${readyCount}/${clips.length}`),
                      exportedTake
                        ? h('span', { className: 't2v-sep' }, '·')
                        : null,
                      exportedTake
                        ? h('span', {
                            style: { color: exportStale && readyCount === clips.length ? 'var(--t2v-warn)' : undefined },
                          },
                            exportStale && readyCount === clips.length
                              ? t('exportStale')
                              : t('exportedAt').replace('{time}', fmtTime(exportedTake.createdAt)))
                        : null,
                      runningBreakdown
                        ? h('button', {
                            type: 'button',
                            className: 't2v-chip',
                            onClick: () => openReference(runningBreakdown.id),
                          },
                            h('i', { className: 't2v-dot', style: { color: 'var(--t2v-run)' } }),
                            `${t('breakdownRunning')} ${runningBreakdown.name}`,
                          )
                        : null,
                    ),
                    clips.length > 0
                      ? h('div', { className: 't2v-work-bar', 'aria-hidden': 'true' },
                          orderedClips.map((entry, index) => h('button', {
                            key: entry.id,
                            type: 'button',
                            tabIndex: -1,
                            'aria-hidden': 'true',
                            style: { flexGrow: String(Math.max(1, Number(entry.take?.duration) || 2)) },
                            'data-take': entry.take ? '1' : '0',
                            'data-on': entry.id === clip?.id ? '1' : '0',
                            'data-run': jobForClip(entry.id)?.status === 'running' || jobForClip(entry.id)?.status === 'downloading' ? '1' : '0',
                            'data-fail': jobForClip(entry.id)?.status === 'failed' ? '1' : '0',
                            onClick: () => selectClip(entry.id),
                          })),
                        )
                      : null,
                  ),

                  clips.length === 0
                    ? h('div', { className: 't2v-empty', style: { marginTop: '18px' } },
                        h(Icon, { name: 'film', size: 30 }),
                        h('b', null, t('workEmptyTitle')),
                        h('span', null, t('workEmptyHint')),
                        h('div', { className: 't2v-empty-actions' },
                          h('button', {
                            type: 'button', className: 't2v-btn t2v-btn-primary',
                            onClick: () => void addClip({}),
                          }, h(Icon, { name: 'plus', size: 14 }), t('addBlank')),
                          h('button', {
                            type: 'button', className: 't2v-btn',
                            onClick: () => openReference(),
                          }, h(Icon, { name: 'spark', size: 14 }), t('addFromReference')),
                          h('button', {
                            type: 'button', className: 't2v-btn',
                            onClick: () => setLibraryOpen(true),
                          }, h(Icon, { name: 'download', size: 14 }), t('addFromLibrary')),
                        ),
                      )
                    : h('div', null,
                        h('section', { className: 't2v-rail', 'aria-label': t('stripLabel') },
                          h('div', { className: 't2v-section-head' },
                            h('h2', { className: 't2v-section-title' }, t('stripLabel')),
                            h('span', { className: 't2v-section-count' },
                              `${clips.length} ${t('clipCount')}`),
                            h('span', { className: 't2v-section-rule', 'aria-hidden': 'true' }),
                          ),
                          h('div', { className: 't2v-reel' },
                            h('div', { className: 't2v-reel-edge', 'aria-hidden': 'true' }),
                            strip,
                            h('div', { className: 't2v-reel-edge', 'aria-hidden': 'true' }),
                          ),
                        ),
                        h('section', { className: 't2v-inspector', 'aria-label': t('inspectorLabel') },
                          h('div', { className: 't2v-inspector-head' },
                            h('h2', { className: 't2v-section-title' }, t('inspectorLabel')),
                            h('span', { className: 't2v-kicker' },
                              `${t('clipN').replace('{index}', String(clipIndex + 1))} / ${clips.length}`),
                            clips.length > 1
                              ? h('span', {
                                  className: 't2v-drag-hint',
                                  title: t('dragHintTitle'),
                                },
                                  h(Icon, { name: 'grip', size: 12 }),
                                  t('dragHint'),
                                  h('span', { className: 't2v-drag-keys' }, '· ', t('dragKeys')))
                              : null,
                            clipHeaderActions,
                          ),
                          h('div', { className: 't2v-inspector-grid' }, editor, player),
                        ),
                      ),
                ),

          view === 'work'
            ? h('div', { className: 't2v-foot' },
                h('span', null, t('footerLimit')),
                h('span', { className: 't2v-foot-meta' },
                  h('code', null, state?.videosDir ?? ''),
                ),
              )
            : null,
          notice ? h('div', { className: 't2v-toast', role: 'status', 'aria-live': 'polite' }, notice) : null,
        ),

        menu ? h('div', { className: 't2v-menu-backdrop', onClick: closeMenu, 'aria-hidden': 'true' }) : null,
        addOpen
          ? h(Dialog, {
              title: t('addClipLabel'),
              closeLabel: t('closeDialog'),
              onClose: () => setAddOpen(false),
            },
              h('div', { className: 't2v-dialog-body' },
                h('div', { className: 't2v-source-list' },
                  h('button', {
                    type: 'button', className: 't2v-source',
                    onClick: () => { setAddOpen(false); void addClip({}) },
                  },
                    h('span', { className: 't2v-source-icon' }, h(Icon, { name: 'film', size: 18 })),
                    h('span', { className: 't2v-source-text' },
                      h('b', null, t('addBlank')),
                      h('span', null, t('addBlankHint')),
                    ),
                    h(Icon, { name: 'right', size: 15 }),
                  ),
                  h('button', {
                    type: 'button', className: 't2v-source',
                    onClick: () => { setAddOpen(false); openReference() },
                  },
                    h('span', { className: 't2v-source-icon' }, h(Icon, { name: 'spark', size: 18 })),
                    h('span', { className: 't2v-source-text' },
                      h('b', null, t('addFromReference')),
                      h('span', null, t('addFromReferenceHint')),
                    ),
                    h(Icon, { name: 'right', size: 15 }),
                  ),
                  h('button', {
                    type: 'button', className: 't2v-source',
                    onClick: () => { setAddOpen(false); setLibraryOpen(true) },
                  },
                    h('span', { className: 't2v-source-icon' }, h(Icon, { name: 'download', size: 18 })),
                    h('span', { className: 't2v-source-text' },
                      h('b', null, t('addFromLibrary')),
                      h('span', null, t('addFromLibraryHint')),
                    ),
                    h(Icon, { name: 'right', size: 15 }),
                  ),
                ),
              ),
            )
          : null,

        libraryOpen
          ? h(Dialog, {
              title: t('libraryTitle'),
              subtitle: t('libraryHint'),
              wide: true,
              closeLabel: t('closeDialog'),
              onClose: () => setLibraryOpen(false),
            },
              h('div', { className: 't2v-dialog-body', style: { gap: 0 } },
                history.length === 0
                  ? h('div', { className: 't2v-lib-empty' }, t('libraryEmpty'))
                  : h('div', { className: 't2v-lib-list' },
                      history.map((item) => {
                        const inWork = usedTakes.has(item.id)
                        const label = item.title || (item.kind === 'merge' ? t('mergeTake') : item.prompt || item.id)
                        return h('div', { key: item.id, className: 't2v-lib-row' },
                          h('div', { className: 't2v-lib-main' },
                            h('div', { className: 't2v-lib-name' },
                              label,
                              item.kind === 'merge' ? h('span', { className: 't2v-badge', 'data-kind': 'merge' }, t('mergeBadge')) : null,
                            ),
                            item.kind === 'merge'
                              ? null
                              : h('p', { className: 't2v-lib-script', title: item.prompt }, item.prompt),
                            h('div', { className: 't2v-lib-meta' },
                              `${fmtSeconds(item.duration)}${t('seconds')} · ${item.ratio || '—'} · ${fmtTime(item.createdAt)}${item.estimate ? ` · ${t('estimateShort')} ${estimateMoney(item.estimate)}` : ''}`),
                          ),
                          h('div', { className: 't2v-lib-side' },
                            h('a', {
                              className: 't2v-btn',
                              href: item.media,
                              download: String(item.path).split('/').pop() || 'take.mp4',
                              style: { textDecoration: 'none', height: '28px', padding: '0 10px', fontSize: '11.5px' },
                            }, t('download')),
                            h('button', {
                              type: 'button', className: 't2v-btn', disabled: inWork,
                              style: { height: '28px', padding: '0 10px', fontSize: '11.5px' },
                              onClick: () => void addTake(item),
                            }, inWork ? t('inWork') : t('addToWork')),
                          ),
                        )
                      }),
                    ),
              ),
            )
          : null,

        refOpen
          ? h(Dialog, {
              title: t('referenceTitle'),
              subtitle: t('referenceHint'),
              wide: true,
              closeLabel: t('closeDialog'),
              onClose: () => setRefOpen(false),
            },
              h('div', { className: 't2v-dialog-body' },
                h('div', { className: 't2v-ref-form' },
                  h('button', {
                    type: 'button', className: 't2v-btn t2v-btn-primary',
                    disabled: breakdownBusy,
                    onClick: openVideoDialog,
                  }, breakdownBusy ? t('importing') : t('importVideo')),
                  h('input', {
                    type: 'file',
                    multiple: true,
                    accept: 'video/*,audio/*,.srt,.vtt,.ass,.ssa',
                    ref: videoInputRef,
                    style: { display: 'none' },
                    onChange: (event) => void uploadVideo(event),
                  }),
                  h('label', { className: 't2v-ref-field' },
                    h('span', null, t('segments')),
                    h('select', {
                      className: 't2v-select',
                      value: breakdownSegments,
                      onChange: (event) => setBreakdownSegments(Number(event.target.value)),
                    }, [2, 3, 4, 5, 6, 8, 10, 12].map((count) => h('option', { key: count, value: count }, String(count)))),
                  ),
                  h('label', { className: 't2v-ref-check', title: breakdownAnalyze ? t('analyzeHint') : t('splitHint') },
                    h('input', {
                      type: 'checkbox',
                      checked: breakdownAnalyze,
                      onChange: (event) => setBreakdownAnalyze(event.target.checked),
                    }),
                    t('analyzeLabel'),
                  ),
                  h('label', { className: 't2v-ref-check', title: t('overviewHint') },
                    h('input', {
                      type: 'checkbox',
                      checked: breakdownOverview,
                      disabled: !breakdownAnalyze,
                      onChange: (event) => setBreakdownOverview(event.target.checked),
                    }),
                    t('overviewLabel'),
                  ),
                  h('label', { className: 't2v-ref-brief' },
                    h('span', null, t('briefLabel')),
                    h('input', {
                      className: 't2v-input',
                      value: breakdownBrief,
                      maxLength: 200,
                      placeholder: t('briefPlaceholder'),
                      onChange: (event) => setBreakdownBrief(event.target.value),
                    }),
                  ),
                ),
                h('p', { className: 't2v-ref-note' },
                  [
                    t('multiFileHint'),
                    state?.breakdown?.maxBytes
                      ? t('maxSize').replace('{size}', String(Math.round(Number(state.breakdown.maxBytes) / 1024 / 1024)))
                      : '',
                  ].filter(Boolean).join(' · ')),
                leftoverBreakdown
                  ? h('button', {
                      type: 'button',
                      className: 't2v-ref-earlier',
                      onClick: () => revealEarlier(leftoverBreakdown),
                    },
                      `${t('earlierImport')} · ${t('unaddedShots').replace('{count}', String(unaddedShots(leftoverBreakdown)))}`,
                      h(Icon, { name: 'right', size: 12 }),
                    )
                  : null,
                uploadLabel
                  ? h('p', { className: 't2v-ref-note' }, uploadLabel)
                  : null,
                missingLines
                  ? h('p', { className: 't2v-ref-note t2v-ref-note-warn' }, t('noTranscriptHint'))
                  : null,
                breakdownError
                  ? h('div', { className: 't2v-bad', role: 'alert', style: { marginTop: 0 } }, `${t('errorPrefix')}${breakdownError}`)
                  : null,
                refBreakdowns.length === 0
                  ? null
                  : h('div', { className: 't2v-ref-history' },
                      h('div', { className: 't2v-ref-list' },
                        refBreakdowns.map((item) => h(ReferenceRecord, {
                        key: item.id,
                        t,
                        item,
                        isShotInWork: (shot) => addedShotKeys.has(`${item.id}:${shot.index}`),
                        open: breakdownOpenId === item.id,
                        retrying: breakdownRetryId === item.id,
                        shotBusy,
                        onToggle: () => setBreakdownOpenId((current) => (current === item.id ? '' : item.id)),
                        onRetry: () => void retryBreakdown(item),
                        onDelete: () => void deleteBreakdown(item),
                        onAddShot: (shot) => void addShot(item, shot),
                        onAddAll: () => void addAllShots(item),
                        })),
                      ),
                    ),
              ),
            )
          : null,

        scriptOpen && clip
          ? h(Dialog, {
              title: t('scriptZoomTitle'),
              subtitle: clip.title || t('clipUntitled'),
              closeLabel: t('closeDialog'),
              wide: true,
              dialogClass: 't2v-dialog-script',
              onClose: closeScriptEditor,
            },
              h('div', { className: 't2v-script-zoom-body' },
                h('textarea', {
                  className: 't2v-textarea t2v-script-zoom',
                  value: clip.script,
                  placeholder: hasFrame ? t('continuePlaceholder') : t('promptPlaceholder'),
                  'aria-label': t('promptLabel'),
                  'data-autofocus': '1',
                  onChange: (event) => queueClip({ script: Array.from(event.target.value).slice(0, 2000).join('') }),
                  onBlur: () => { void flushClip() },
                  onKeyDown: (event) => {
                    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                      event.preventDefault()
                      setScriptOpen(false)
                      void flushClip().then(() => { void generate() })
                    }
                  },
                }),
              ),
              h('div', { className: 't2v-dialog-foot t2v-script-zoom-foot' },
                h('span', { className: 't2v-dialog-hint' }, t('scriptZoomHint')),
                h('div', { className: 't2v-dialog-actions' },
                  h('span', { className: 't2v-script-count' }, `${Array.from(clip.script || '').length} / 2000`),
                  h('button', {
                    type: 'button', className: 't2v-btn t2v-btn-primary',
                    onClick: closeScriptEditor,
                  }, t('scriptZoomDone')),
                ),
              ),
            )
          : null,

        keyOpen
          ? h(Dialog, {
              title: t('keyTitle'),
              subtitle: providerName(t, currentProvider || 'minimax'),
              closeLabel: t('closeDialog'),
              onClose: closeKeyDialog,
            },
              h('div', { className: 't2v-dialog-body' },
                h('div', { className: 't2v-keymeta' },
                  h('b', null, keyConfigured ? t('keyConfigured') : t('keyMissing')),
                  keyInfo?.masked ? h('code', { className: 't2v-keymask' }, maskKey(keyInfo.masked)) : null,
                  keyInfo?.ref ? h('span', null, keyInfo.ref) : null,
                ),
                h('input', {
                  className: 't2v-keyinput',
                  type: 'password',
                  value: keyValue,
                  placeholder: t('keyInputPlaceholder'),
                  'aria-label': t('keyTitle'),
                  autoComplete: 'off',
                  ref: keyInputRef,
                  onChange: (event) => setKeyValue(event.target.value),
                  onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); void saveKey() } },
                }),
                keyError ? h('div', { className: 't2v-bad', style: { marginTop: 0 } }, keyError) : null,
                h('p', { className: 't2v-dialog-hint' }, t('keyHint')),
              ),
              h('div', { className: 't2v-dialog-foot' },
                keyConfigured
                  ? h('button', {
                      type: 'button', className: 't2v-btn t2v-btn-danger', disabled: keyBusy,
                      onClick: () => void clearKey(),
                    }, t('clear'))
                  : null,
                h('div', { className: 't2v-dialog-actions' },
                  h('button', { type: 'button', className: 't2v-btn', onClick: closeKeyDialog }, t('cancel')),
                  h('button', {
                    type: 'button', className: 't2v-btn t2v-btn-primary',
                    disabled: !keyValue.trim() || keyBusy,
                    onClick: () => void saveKey(),
                  }, keyBusy ? t('saving') : t('save')),
                ),
              ),
            )
          : null,
        galleryRole !== null
          ? h(Dialog, {
              title: galleryRole === 'first'
                ? t('pickFirstFrame')
                : galleryRole === 'last' ? t('pickLastFrame') : t('galleryManageTitle'),
              subtitle: galleryRole === 'first'
                ? t('galleryPickFirstHint')
                : galleryRole === 'last' ? t('galleryPickLastHint') : t('galleryManageHint'),
              wide: true,
              closeLabel: t('closeDialog'),
              onClose: closeGallery,
            },
              h('div', { className: 't2v-dialog-body', style: { gap: '10px' } },
                h('div', { className: 't2v-gallery-bar' },
                  h('button', {
                    type: 'button', className: 't2v-btn t2v-btn-primary',
                    disabled: uploadBusy,
                    onClick: openFileDialog,
                  }, h(Icon, { name: 'plus', size: 14 }), uploadBusy ? t('keyframeUploading') : t('galleryUpload')),
                  h('input', {
                    type: 'file',
                    accept: 'image/jpeg,image/png,image/webp',
                    ref: fileInputRef,
                    style: { display: 'none' },
                    onChange: (event) => void uploadKeyframe(event, galleryRole),
                  }),
                  h('span', { className: 't2v-gallery-total' },
                    t('galleryTotal').replace('{count}', String(galleryItems.length))),
                  bulkSelected === null
                    ? galleryItems.length > 0
                      ? h('button', {
                          type: 'button', className: 't2v-btn t2v-btn-danger',
                          style: { marginLeft: 'auto', height: '30px', padding: '0 11px', fontSize: '12px' },
                          onClick: () => setBulkSelected([]),
                        }, t('bulkDeleteKeyframes').replace('{count}', String(galleryItems.length)))
                      : null
                    : h('div', { className: 't2v-kf-bulkbar', style: { marginLeft: 'auto' } },
                        h('span', { className: 't2v-kf-bulkcount', role: 'status' },
                          t('bulkSelectedCount').replace('{count}', String(bulkIds.length))),
                        h('button', {
                          type: 'button', className: 't2v-btn',
                          style: { height: '28px', padding: '0 10px', fontSize: '11.5px' },
                          onClick: toggleAllBulkFrames,
                        }, bulkAllSelected ? t('bulkClearSelection') : t('bulkSelectAll')),
                        h('button', {
                          type: 'button', className: 't2v-btn t2v-btn-danger',
                          style: { height: '28px', padding: '0 10px', fontSize: '11.5px' },
                          disabled: bulkIds.length === 0 || Boolean(keyframeDeleting),
                          onClick: () => void deleteSelectedKeyframes(),
                        }, t('bulkDeleteSelected').replace('{count}', String(bulkIds.length))),
                        h('button', {
                          type: 'button', className: 't2v-btn',
                          style: { height: '28px', padding: '0 10px', fontSize: '11.5px' },
                          disabled: Boolean(keyframeDeleting),
                          onClick: () => setBulkSelected(null),
                        }, t('bulkExitMode')),
                      ),
                ),
                galleryItems.length === 0
                  ? h('div', { className: 't2v-gallery-empty' }, t('galleryEmpty'))
                  : h('div', { className: 't2v-gallery-grid' },
                      galleryItems.map((item) => {
                        const inBulk = bulkSelected !== null
                        const picked = inBulk ? bulkIds.includes(item.id) : galleryCurrentId === item.id
                        const tile = {
                          className: 't2v-gallery-thumb',
                          'data-on': picked ? '1' : '0',
                          title: `${item.name} · ${item.width}×${item.height}`,
                          ...framePreviewProps(item),
                        }
                        const pick = () => {
                          if (inBulk) {
                            toggleBulkFrame(item.id)
                            return
                          }
                          if (galleryRole === 'first') selectKeyframe(item)
                          else if (galleryRole === 'last') selectLastFrame(item)
                          closeGallery()
                        }
                        return h('div', { key: item.id, className: 't2v-gallery-card' },
                          galleryPicking || inBulk
                            ? h('button', {
                                ...tile,
                                type: 'button',
                                'aria-pressed': inBulk ? (picked ? 'true' : 'false') : undefined,
                                'aria-label': inBulk
                                  ? `${t('bulkSelectKeyframe')} ${item.name}`
                                  : `${galleryRole === 'first' ? t('firstFrameTag') : t('lastFrameTag')} ${item.name}`,
                                onClick: pick,
                              }, h(FrameImage, { src: item.url, alt: '' }))
                            : h('div', {
                                ...tile,
                                role: 'img',
                                tabIndex: 0,
                                'aria-label': `${item.name} · ${item.width}×${item.height}`,
                              }, h(FrameImage, { src: item.url, alt: '' })),
                          h('span', { className: 't2v-gallery-name', title: item.name }, item.name),
                          h('span', { className: 't2v-gallery-dims' }, `${item.width}×${item.height}`),
                          inBulk ? null : keyframeDeleteButton(item),
                        )
                      }),
                    ),
              ),
              h('div', { className: 't2v-dialog-foot' },
                h('div', { className: 't2v-dialog-actions' },
                  h('button', { type: 'button', className: 't2v-btn', onClick: closeGallery }, t('closeDialog')),
                ),
              ),
            )
          : null,
        castDialog,
        framePreview
          ? h('div', { className: 't2v-kf-preview', role: 'tooltip', style: framePreviewStyle },
              h('img', { src: framePreview.url, alt: framePreview.name }),
              h('div', { className: 't2v-kf-preview-meta' },
                [framePreview.name, framePreview.width > 0 ? `${framePreview.width}×${framePreview.height}` : '']
                  .filter(Boolean).join(' · ')),
            )
          : null,
      )
    }

    const maskKey = (raw) => {
      const value = String(raw ?? '').replace(/\s+/g, '')
      if (value.length <= 20) return value
      return `${value.slice(0, 8)}…${value.slice(-4)}`
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, 'zh', DICT_ZH))
        ctx.effect(() => ctx.locale.register(NS, 'en', DICT_EN))

        const Panel = () => h(Workbench, { t, lang: ctx.get('locale')?.getSnapshot?.().active ?? 'zh' })

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: 'cutroom', order: 31,
          label: () => t('title'),
        }, PanelIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: 'cutroom',
        }, Panel))
      },
    }
  },
})
