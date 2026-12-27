# Cutroom

[![test](https://github.com/chengyayu/dsh-cutroom/actions/workflows/test.yml/badge.svg)](https://github.com/chengyayu/dsh-cutroom/actions/workflows/test.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Website](https://img.shields.io/badge/website-Cutroom-green.svg)](https://chengyayu.github.io/dsh-cutroom/)

[中文](README.md) | **English**

One line in, a short video out. A **work** is an ordered list of **clips**; each clip has its own title, script, first frame (and optional last frame) and parameters, plus one or more AI takes. A work can also keep a **work-wide cast** so the same character keeps the same face across clips. The sidebar panel opens straight into the workbench — works play back in sequence and export as a single file.

**[Open the Cutroom page](https://chengyayu.github.io/dsh-cutroom/)** · [Install now](#option-1-install-from-npm-recommended) · [Discussions and help](https://github.com/chengyayu/dsh-cutroom/discussions)

- Two providers, seven models: MiniMax (H3 / Highspeed / Lite / Max) and Alibaba Cloud Bailian · Wanxiang (3.0 / 3.0 Prime / 2.7), switched in the panel and priced per second
- **Work-wide cast**: a character card holds 1–3 reference photos and an appearance note. “In every clip” adds the character to all clips automatically, any clip can opt out, and each generation sends the photos to MiniMax H3 or Wanxiang 3.0 with the character note attached to the prompt
- First frame + last frame pin the opening and ending shots (MiniMax H3 family); portrait images / 9:16 get a portrait preview frame and clip thumbnail, while works-list covers always sit in a 16:9 frame (portrait sources are shown whole in the middle, with a blurred copy of the same image filling the sides)
- A reference video imports together with a separate audio track and subtitles, splits into 2–12 shots, and each shot carries a keyframe, a title, a reusable shot script and its dialogue; cuts avoid speech
- Agent tools for generating, checking, concatenating and breaking down — sharing one set of logic with the panel

![The Cutroom panel: the work title with play and export on top, the clip strip in the middle, and the selected clip below with Script / Frame / Model tabs on the left and takes on the right](docs/preview.webp)

## Install

**Requirements**

- A current DSH Desktop release or `dsh web`
- `ffmpeg` / `ffprobe` on the machine — breakdown, concatenation, export and last-frame extraction all use them (macOS: `brew install ffmpeg`)
- A MiniMax or Alibaba Cloud Bailian API key
- The plugin has no npm dependencies and no build step

### Option 1: install from npm (recommended)

```bash
dsh plugin --profile desktop add dsh-cutroom
```

For a Web profile, replace `desktop` with `web`. You can also paste `dsh-cutroom` into **Plugins → Add plugin → Install third-party plugin** in the sidebar.

npm serves a prebuilt package, so there is no source build and no build-approval wait; upgrading means installing the new version. The plugin row is enabled by default — the 「成片间」 entry appears in the sidebar and `generate_video` shows up among a new session's tools. Restart DSH if it does not take effect.

### Option 2: install the Git repository

1. Sidebar **Plugins** → **Add plugin** (top right) → **Install third-party plugin**
2. Paste the repository URL:

   ```
   https://github.com/chengyayu/dsh-cutroom
   ```

3. Install. The plugin row is enabled by default — the 「成片间」 entry appears in the sidebar and `generate_video` shows up among a new session's tools. Restart DSH if it does not take effect.

Fetching from GitHub needs access to github.com; the first install takes about three minutes, so wait for `Done` in the log before checking the plugin row.

This installs a copy of the repository, so upgrading means removing it in the plugins page and reinstalling. If you need a proxy for GitHub, or want to change the code, use Option 3.

### Option 3: local directory (to change code, or upgrade with `git pull`)

```bash
git clone https://github.com/chengyayu/dsh-cutroom.git ~/dsh-plugins/dsh-cutroom
```

Then open **Add plugin** again and paste the directory's **absolute path** (for example `/Users/you/dsh-plugins/dsh-cutroom`). DSH links this directory instead of copying it, so code changes or `git pull` take effect after a DSH restart.

### Upgrading from the old package (dsh-cutdesk → dsh-cutroom)

If you installed the previous `dsh-cutdesk`: remove it on the plugins page, then install `dsh-cutroom` using one of the options above. On first start, `~/.dsh/cutdesk/` moves to `~/.dsh/cutroom/`, and even older `~/.dsh/text2video/` data migrates in order — works and takes stay intact. The old package will only keep a deprecation notice and receive no new features.

### Configure keys

Click 「未配置 Key」 in the panel's top right and fill it in (stored in the DSH credential store), or write into `~/.dsh/.env`:

```
MINIMAX_API_KEY=...
DASHSCOPE_API_KEY=...
```

### Uninstall

Disable or remove 「成片间」 on the plugins page; finished videos and `state.json` under `~/.dsh/cutroom/` are kept.

Since 0.20 the project is named **Cutroom**: the npm package changed from `dsh-cutdesk` to `dsh-cutroom`, and the data directory from `~/.dsh/cutdesk/` to `~/.dsh/cutroom/`. The first start migrates the previous directory automatically; even older `~/.dsh/text2video/` data migrates in order, so existing works and takes are not lost.

## Quick start

1. Open the workbench from 「成片间」 in the sidebar — one work already exists, no need to create one
2. On the clip strip, 「添加片段」 → blank clip, then write a title and a script on the 「正文」 (Script) tab; focus the script field and 「放大编辑」 (Expand) appears in its top-right corner to open a large editor
3. Switch to the 「画面」 (Frame) tab to set ratio, duration and resolution; the 「模型」 (Model) tab switches provider and model
4. Click the generate icon at the right end of the 「片段编辑」 (Clip editor) header (hover says 「生成视频」; the delete / save icons sit next to it, and the estimated cost lives in the 「模型」 (Model) tab summary). The finished take becomes this clip's latest version; repeat step 2 for further clips
5. 「播放作品」 plays the clips in order; 「导出成片」 joins them with local ffmpeg (no cost)

To keep one character consistent across clips, open **Cast** in the work header and add a character card with 1–3 reference photos and an appearance note. “In every clip” adds it to all clips and to new clips; each clip can toggle who appears in it and choose character references or first/last frames under its Frame tab.

## What the panel gives you

| Entry | What it does |
|---|---|
| 「成片间」 | The workbench: work header (title, total duration, play, export), the clip strip, and the clip editor (three tabs on the left — Script / Frame / Model — with takes and versions on the right) |
| Cast in the work header | The work-wide cast: add, edit and delete characters with 1–3 reference photos; “In every clip” and “Apply to all clips”; cast avatars appear on clip cards |
| 「添加片段」 | Three sources: blank clip / breakdown of a reference video / the take library |
| 「参考视频 → 片段」 | Imports video parts + audio track + subtitles, splits into 2–12 shots, adds them one by one or all at once |
| 「作品列表」 · 「保存作品」 | Card view of every work; ⌘S / Ctrl+S saves immediately (it also autosaves) |
| 「图库」 · Library | The one place to manage first/last-frame images: upload, delete one, or delete in bulk from the dialog. The workbench keeps only the frame picker |
| 「成片库」 | Every version of every take, ready to add to a work or download |

## Agent tools

| Tool | What it does |
|---|---|
| `generate_video` | Submits and waits, returning the local mp4 path and the estimated cost; accepts `title`, can continue from a previous take's last frame with `firstFrameFrom`, and can use the work's cast with `workId` + `characterIds` |
| `video_status` | Checks the jobs still running in this process |
| `concat_videos` | Joins finished takes in order with local ffmpeg |
| `breakdown_video` | Imports a local reference video, splits it into N shots and returns each shot's title, script and keyframe |
| `breakdown_status` | Checks one breakdown's progress and every shot |

## Reference-video breakdown

An existing video can become a source of clips: video parts, a separate audio track and subtitles (SRT / VTT / ASS) import together and split into 2–12 shots, each with a keyframe, a title, a shot script and its dialogue. Cuts avoid speech, and an optional whole-video analysis turns it into one shot list. Without subtitles you can wire up a local transcription command, or enable DSH's built-in local speech recognition (SenseVoice). The model can be skipped entirely: turn analysis off and the plugin only splits and extracts keyframes.

Details live in the [guide](docs/GUIDE.md), which is in Chinese.

## Cast: keep a character consistent across clips

The cast lives on the **work**: each character has a name, an appearance note and 1–3 reference photos. At generation time the plugin sends the photos as `reference_image` and prepends the appearance note to the prompt; your script stays unchanged and older takes are never modified.

- **In every clip**: an enabled character is added to every current clip and inherited by new clips. Turning it off in one clip does not affect others.
- **Per clip**: a character card can stay per-clip; toggle it under **Frame → In this clip**.
- **First/last frames vs. references**: providers cannot mix reference images with first/last frames in one task. When a clip has both, the panel shows **Generation mode: Character reference / First/last frame** and defaults to character references; switching to frames keeps the selected frames and simply sends no references for that clip.
- **Model support**: MiniMax H3 / H3-Highspeed / H3-Lite / H3-Max and Wanxiang 3.0 / 3.0 Prime; `wan2.7-t2v` does not accept character references. A clip can send up to 9 reference photos on MiniMax and 10 on Wanxiang.
- **Photo tips**: a clear front face plus a half- or full-body shot of the same person; avoid collages. Outfits are influenced by the reference photos too.

Full details and edge cases: [GUIDE · Cast](docs/GUIDE.md#全片角色) (Chinese).

## Cost

Estimate = unit price × duration, shown in the 「模型」 (Model) tab summary (e.g. `模型 H3 · 轻量 · 预计 ¥3.90`); Bailian prices in USD with a converted CNY reference alongside. The price table sits under 「模型 → 价目表」 in the panel, and the `priceOverrides` setting overrides it when prices change. **Actual billing is whatever the provider charges.**

## More

- [Guide](docs/GUIDE.md) (Chinese): panel interaction, breakdown details, price table, every config option, data directory, HTTP routes, known limitations
- Self-test: `node --test test/*.test.mjs`
- License: [MIT](LICENSE)
