# 成片间推广素材

公开介绍页：<https://chengyayu.github.io/dsh-cutroom/>

仓库：<https://github.com/chengyayu/dsh-cutroom> · npm：<https://www.npmjs.com/package/dsh-cutroom> · 安装：`dsh plugin --profile web add dsh-cutroom`

## 一句话

**成片间是 DeepSeek Harness 里的 AI 视频工作台：把视频做成可编排镜头，生成多版、拖动排序，再本机导出。**

## 中文短帖

我做了一个开源的 DeepSeek Harness 插件「成片间（Cutroom）」：它把视频生成拆成一个个可编辑镜头，可以写脚本、设首尾帧、生成多版、拖动排序，再连播或本机导出。也能把参考视频和字幕拆成 2–12 段分镜。支持 MiniMax 和阿里云百炼·万相；导出用本机 ffmpeg。

安装：`dsh plugin --profile desktop add dsh-cutroom`（Web profile 改成 `--profile web`）

介绍与截图：<https://chengyayu.github.io/dsh-cutroom/> · 源码：<https://github.com/chengyayu/dsh-cutroom>

需要 DSH、MiniMax 或百炼 Key；拆解和导出需要本机 ffmpeg。MIT 开源。

## English short post

I built Cutroom, an open-source video workbench plugin for DeepSeek Harness. It turns a video into editable shots: write prompts, pin first/last frames, generate alternate takes, reorder the sequence, play it through and export locally. It can also break a reference video with subtitles into 2–12 shots. Supports MiniMax and Alibaba Cloud Bailian Wanxiang; local export uses ffmpeg.

Install: `dsh plugin --profile desktop add dsh-cutroom` (replace `desktop` with `web` for a Web profile)

Overview: <https://chengyayu.github.io/dsh-cutroom/> · Source: <https://github.com/chengyayu/dsh-cutroom>

Requires DSH and a MiniMax or Bailian API key. Local ffmpeg is needed for breakdown and export. MIT licensed.

## X 推广帖

配图：`site/assets/social-card.png`（1200×630 分享卡）。发推时把图片附在首帖，并给它加上替代文本：

> Cutroom (成片间), an open-source AI video workbench for DeepSeek Harness, shown as a dark green poster plus a screenshot of the workbench with its shot strip and editor tabs.

### 英文单帖（278 / 280）

```text
AI video shouldn't be one-shot roulette.

Cutroom is an open-source video workbench for DeepSeek Harness: break a video into shots, write each shot, pin first/last frames (MiniMax), generate alternate takes, reorder, export locally.

https://chengyayu.github.io/dsh-cutroom/
#AIvideo #OpenSource
```

### 英文串推（1/6–6/6）

```text
1/6
AI video shouldn't be one-shot roulette.

Meet Cutroom: an open-source video workbench for DeepSeek Harness.

Break a video into shots, write each prompt, pin first/last frames (MiniMax), generate alternate takes, reorder, export locally.

https://chengyayu.github.io/dsh-cutroom/
```

```text
2/6
One clip ≠ one shot.

In Cutroom, a work is an ordered strip of shots. Change one shot's prompt or keyframe, regenerate only that shot, and keep every alternate take. Old versions are never overwritten.
```

```text
3/6
Start from what you already have.

Import a reference video with optional audio and subtitles. Cutroom splits it into 2–12 shots, keeps dialogue from subtitles or local transcription, and has a vision model write a title + reusable prompt for each shot.
```

```text
4/6
Direct the frame, not just the prompt.

With MiniMax, pin a first and last frame for start→end control, or continue from the last frame of a finished take. MiniMax and Alibaba Cloud's Wanxiang both generate takes; each attaches back to the shot that made it.
```

```text
5/6
When the sequence feels right, play it through, concatenate, and export an MP4 locally with ffmpeg. Your works and takes stay on your own disk.

Cutroom also registers generate_video, breakdown_video, video_status and concat_videos for your DeepSeek Harness agent.
```

```text
6/6
Install:
dsh plugin --profile desktop add dsh-cutroom

Open source (MIT):
https://github.com/chengyayu/dsh-cutroom

Requires DSH, a MiniMax or Wanxiang API key, and ffmpeg for breakdown/export.
#AIvideo #DeepSeekHarness
```

### 中文单帖（277 / 280）+ 补充回复（182 / 280）

```text
做 AI 视频，不该像抽盲盒。

我做了一个开源插件「成片间 / Cutroom」，给 DeepSeek Harness 当视频工作台：把参考视频拆成可编辑镜头，写脚本、锁首尾帧、生成多版、拖动排序，最后在本机导出成片。

MiniMax / 阿里云百炼·万相都能用。

https://chengyayu.github.io/dsh-cutroom/
#AI视频 #DeepSeekHarness #开源
```

回复自己的首帖：

```text
安装：dsh plugin --profile desktop add dsh-cutroom（Web profile 换成 --profile web）

开源 MIT：https://github.com/chengyayu/dsh-cutroom

需要 DSH、MiniMax 或百炼 API Key；拆解和导出需要本机 ffmpeg。
```

### X 发帖备注

- 首尾帧控制只支持 MiniMax，文案里单独标注，避免让人误以为百炼也支持。
- 参考片台词来自导入字幕、`transcribeCommand` 或本机语音转写；没有字幕也没转写时只有「有声音」，所以写「字幕或本机转写」，不要写成「自动识别任何视频」。
- 串推里的 `dsh plugin --profile desktop add dsh-cutroom` 是桌面版命令；Web 版在安装说明里写 `--profile web`。

## 给 DSH 维护团队的市场收录询问（草稿）

你好，我维护着一个开源 DSH 插件 **dsh-cutroom / 成片间**：<https://github.com/chengyayu/dsh-cutroom>。它在 DSH 面板中提供由可编辑片段组成的 AI 视频工作台，并注册 `generate_video`、`breakdown_video`、`concat_videos` 等 Agent 工具；支持 MiniMax 与阿里云百炼·万相，内容与成片存放在本机。npm 包为 <https://www.npmjs.com/package/dsh-cutroom>，当前版本与兼容信息见仓库 README。

请问 DSH 默认插件市场是否接受第三方插件？如果接受，条目应提交到哪个仓库/格式，需要哪些兼容、安全或审核材料？我可以按正式流程补齐。

## 发帖前核对

- 先确认目标社区允许项目介绍，并贴合版规；每个社区使用自己的语气，不复制粘贴刷屏。
- 别承诺模型输出质量或实际费用；费用以 MiniMax / 百炼账单为准。
- 需要 `ffmpeg` / `ffprobe` 的拆解和本机导出功能要在安装说明里讲清楚。
- 不要在公开贴文里要求用户粘贴 API Key；Key 应只填进 DSH 凭据库或本机 `.env`。
