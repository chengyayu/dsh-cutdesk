# 成片工坊（Cutdesk）

[![test](https://github.com/chengyayu/dsh-cutdesk/actions/workflows/test.yml/badge.svg)](https://github.com/chengyayu/dsh-cutdesk/actions/workflows/test.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **English** — A DeepSeek Harness plugin for short-video production: a *work* is an ordered list of *clips*, each with its own title, script, first frame, model settings, and one or more AI takes. Reference videos split into shots with keyframes, shot scripts, and dialogue; two providers, seven models, per-second cost estimates, local ffmpeg export. **Install:** `dsh plugin --profile web add dsh-cutdesk` (npm), or Plugins → Add plugin and paste `https://github.com/chengyayu/dsh-cutdesk` (or a local clone directory). Needs `ffmpeg` and a MiniMax or DashScope API key. Full guide, in Chinese: [docs/GUIDE.md](docs/GUIDE.md).

一句话 → 短视频。**作品**由有序的**片段**组成，每个片段有自己的标题、脚本、首帧和参数，以及一版或多版 AI 成片；侧边栏「成片工坊」打开就是作品工作台，作品可连播、可导出成一条。

- 两家服务商、七个模型：MiniMax（H3 / 极速 / 轻量 / Max）、阿里云百炼·万相（3.0 / 3.0 Prime / 2.7），面板里切换，按秒估价
- 参考视频可以和独立音轨、字幕一起导入，按镜头切成 2–12 段，每段带关键帧、标题、可复用脚本和台词，切点避开对白
- 生成、查询、拼接、拆解都有智能体工具，和面板共用同一套逻辑

![成片工坊面板：上方作品标题与播放/导出，中间片段轨道，下方选中片段的编辑区](docs/preview.svg)

## 安装

**前提**

- DSH 桌面版或 `dsh web`（开发与验证用 0.2.2-rc.5）
- 本机有 `ffmpeg` / `ffprobe`：拆解、拼接、导出成片、抽末帧要用（macOS：`brew install ffmpeg`）
- MiniMax 或阿里云百炼的 API Key
- 插件没有 npm 依赖，也不需要构建

### 方式一：从 npm 安装（推荐）

```bash
dsh plugin --profile web add dsh-cutdesk
```

也可以在侧边栏 **插件 → 添加插件 → 安装第三方插件** 里粘贴包名 `dsh-cutdesk`。

npm 上是预构建包，不走源码构建、不用等构建授权，装得最快；升级就是装新版本。装好后插件行默认启用：侧边栏出现「成片工坊」、新会话的工具里有 `generate_video`，就是装好了。没生效就重启 DSH。

### 方式二：直接装 Git 仓库

1. 侧边栏 **插件** → 右上 **添加插件** → **安装第三方插件**
2. 输入框粘贴仓库地址：

   ```
   https://github.com/chengyayu/dsh-cutdesk
   ```

3. 点安装。插件行默认启用；侧边栏出现「成片工坊」、新会话的工具里有 `generate_video`，就是装好了。没生效就重启 DSH。

从 GitHub 拉取，需要网络能访问 github.com；第一次装大约三分钟，等日志里出现 `Done` 再回来看插件行。

装的是仓库副本，升级时在插件页移除后重装。访问 GitHub 需要代理、或者想改代码，用方式三。

### 方式三：本地目录（要改代码，或想 `git pull` 升级）

```bash
git clone https://github.com/chengyayu/dsh-cutdesk.git ~/dsh-plugins/dsh-cutdesk
```

同样进 **添加插件**，粘贴该目录的**绝对路径**（如 `/Users/you/dsh-plugins/dsh-cutdesk`）。DSH 直接链接这个目录，不复制：改完代码或 `git pull` 之后重启 DSH 即生效。

### 配 Key

面板右上「未配置 Key」点开填入（存进 DSH 凭据库），或写进 `~/.dsh/.env`：

```
MINIMAX_API_KEY=...
DASHSCOPE_API_KEY=...
```

### 卸载

插件页对「成片工坊」停用或移除即可；`~/.dsh/cutdesk/` 里已生成的成片和 `state.json` 不会被删。

0.18 起包名从 `text2video` 改成 `dsh-cutdesk`，数据目录跟着改名：第一次启动会自动把 `~/.dsh/text2video/` 整体搬到 `~/.dsh/cutdesk/`，已有的作品和成片不会丢。

## 快速开始

1. 侧边栏「成片工坊」打开工作台——默认已经有一个作品，不用先新建
2. 片段轨道「添加片段」→ 空白片段，写标题和脚本
3. 定比例、时长、清晰度；展开那行弱化的「模型」可以换服务商和模型，按钮右侧是预估费用
4. 点「生成视频」提交，出片后自动成为这个片段的最新版本；再加片段就重复第 2 步
5. 顶栏「播放作品」按顺序连播，「导出成片」用本地 ffmpeg 拼成一条（不花钱）

## 面板里有什么

| 入口 | 做什么 |
|---|---|
| 「成片工坊」 | 作品工作台：作品头（标题、总时长、播放、导出）、片段轨道、片段编辑区（左写脚本，右看成片与版本） |
| 「添加片段」 | 三条来路：空白片段 / 参考视频拆解 / 成片库 |
| 「参考视频 → 片段」 | 导入视频分段 + 音轨 + 字幕，按镜头切成 2–12 段，逐段或全部加入作品 |
| 「作品列表」「保存作品」 | 卡片管理全部作品；⌘S / Ctrl+S 立刻落盘（平时也会自动保存） |
| 「成片库」 | 每一版成片都在这里，可加进作品，也可下载 |

## 智能体工具

| 工具 | 做什么 |
|---|---|
| `generate_video` | 提交并等待生成，返回本机 mp4 路径与预估费用；可带 `title`，可用 `firstFrameFrom` 从上一版末帧续拍 |
| `video_status` | 查本次进程里还在跑的任务 |
| `concat_videos` | 把历史成片按顺序拼成一条（本地 ffmpeg） |
| `breakdown_video` | 导入本机参考视频，拆成 N 段并返回每段的标题、脚本、关键帧 |
| `breakdown_status` | 查一次拆解的进度与全部分镜 |

## 参考视频拆解

一段现成的视频也能变成片段来源：视频分段、单独音轨、字幕（SRT / VTT / ASS）可以一次导入，按镜头切 2–12 段，每段有关键帧、标题、拍摄脚本和台词；切点避开对白，可选「整体分析」把整条串成镜头表。没有字幕时，可以配本机转写命令，或启用 DSH 自带的本地语音转写（SenseVoice）。不写脚本也行：关掉模型分析就只做切分和抽帧。

细节见 [使用手册 · 参考视频拆解](docs/GUIDE.md#参考视频拆解)。

## 费用

预估 = 单价 × 时长，显示在「生成视频」按钮旁；百炼按美元计价，同时给折算的人民币参考价。价目表在面板「模型 → 价目表」里，定价变动时用配置 `priceOverrides` 覆盖即可。**实际扣费以服务商账单为准。**

## 更多

- [使用手册](docs/GUIDE.md)：面板交互、拆解细节、单价表、全部配置项、数据目录、HTTP 路由、已知限制
- 自测：`node --test test/*.test.mjs`
- 许可：[MIT](LICENSE)
