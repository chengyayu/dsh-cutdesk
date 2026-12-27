# 成片工坊推广素材

公开介绍页：<https://chengyayu.github.io/dsh-cutdesk/>

仓库：<https://github.com/chengyayu/dsh-cutdesk> · npm：<https://www.npmjs.com/package/dsh-cutdesk> · 安装：`dsh plugin --profile web add dsh-cutdesk`

## 一句话

**成片工坊是 DeepSeek Harness 里的 AI 视频工作台：把视频做成可编排镜头，生成多版、拖动排序，再本机导出。**

## 中文短帖

我做了一个开源的 DeepSeek Harness 插件「成片工坊（Cutdesk）」：它把视频生成拆成一个个可编辑镜头，可以写脚本、设首尾帧、生成多版、拖动排序，再连播或本机导出。也能把参考视频和字幕拆成 2–12 段分镜。支持 MiniMax 和阿里云百炼·万相；导出用本机 ffmpeg。

安装：`dsh plugin --profile desktop add dsh-cutdesk`（Web profile 改成 `--profile web`）

介绍与截图：<https://chengyayu.github.io/dsh-cutdesk/> · 源码：<https://github.com/chengyayu/dsh-cutdesk>

需要 DSH、MiniMax 或百炼 Key；拆解和导出需要本机 ffmpeg。MIT 开源。

## English short post

I built Cutdesk, an open-source video workbench plugin for DeepSeek Harness. It turns a video into editable shots: write prompts, pin first/last frames, generate alternate takes, reorder the sequence, play it through and export locally. It can also break a reference video with subtitles into 2–12 shots. Supports MiniMax and Alibaba Cloud Bailian Wanxiang; local export uses ffmpeg.

Install: `dsh plugin --profile desktop add dsh-cutdesk` (replace `desktop` with `web` for a Web profile)

Overview: <https://chengyayu.github.io/dsh-cutdesk/> · Source: <https://github.com/chengyayu/dsh-cutdesk>

Requires DSH and a MiniMax or Bailian API key. Local ffmpeg is needed for breakdown and export. MIT licensed.

## 给 DSH 维护团队的市场收录询问（草稿）

你好，我维护着一个开源 DSH 插件 **dsh-cutdesk / 成片工坊**：<https://github.com/chengyayu/dsh-cutdesk>。它在 DSH 面板中提供由可编辑片段组成的 AI 视频工作台，并注册 `generate_video`、`breakdown_video`、`concat_videos` 等 Agent 工具；支持 MiniMax 与阿里云百炼·万相，内容与成片存放在本机。npm 包为 <https://www.npmjs.com/package/dsh-cutdesk>，当前版本与兼容信息见仓库 README。

请问 DSH 默认插件市场是否接受第三方插件？如果接受，条目应提交到哪个仓库/格式，需要哪些兼容、安全或审核材料？我可以按正式流程补齐。

## 发帖前核对

- 先确认目标社区允许项目介绍，并贴合版规；每个社区使用自己的语气，不复制粘贴刷屏。
- 别承诺模型输出质量或实际费用；费用以 MiniMax / 百炼账单为准。
- 需要 `ffmpeg` / `ffprobe` 的拆解和本机导出功能要在安装说明里讲清楚。
- 不要在公开贴文里要求用户粘贴 API Key；Key 应只填进 DSH 凭据库或本机 `.env`。
