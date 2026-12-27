# dsh-cutdesk（成片工坊）推广入口研究

研究日期：2026-12-27

目标：找出能让合适用户发现并安装 dsh-cutdesk 的真实入口与操作路径。研究只使用 DSH、npm、GitHub 官方材料和当前仓库内容；没有发布、提交、联系任何人。

## 结论摘要

1. **先把已有的 npm 与 GitHub 入口做完整**：当前 `package.json` 已有 `dsh-plugin`、`video`、`short-video` 等关键词、仓库链接和描述；README 已提供 npm CLI、插件面板与 GitHub 仓库安装方式。确保 npm 版本与 README/截图同步，并用更贴近 DSH 插件用户的搜索词完善关键词，是可由包维护者直接操作的低成本渠道。
2. **GitHub 仓库元数据是直接可控的发现入口**：添加精准 topics、配置社交预览、保持 README 首屏包含功能、安装命令与兼容前提。topics 可参与 GitHub topic 搜索；社交预览改善分享链接展示。
3. **DSH 内置插件市场是最贴近目标用户的入口，但没有查到官方公开的第三方插件提交表单或收录指南**。官方代码/文档证明 DSH 支持插件市场与市场索引机制；要进入 DSH 官方默认市场，应先由插件作者向 DSH 官方维护团队询问收录流程，或提出有证据的仓库 PR/Discussion。不要把“支持自定义/可配置市场索引”误写成“官方市场开放自助提交”。
4. **GitHub Marketplace 不适合此项目现状**：官方 Marketplace 面向 GitHub App / OAuth App 等集成应用，要求其产品和集成满足 listing 条件；dsh-cutdesk 是 DSH 插件/npm 包，不能仅凭是开源 GitHub 仓库就提交成 Marketplace listing。
5. 官方文档没有提供面向普通 DSH 插件的官方推广帖渠道或允许代发的机制。面向社区的发帖属于维护者自行发布；在 DSH 官方社区发帖前，应确认社区规则和版块适用性。研究期间没有发帖。

## 当前项目的可推广基础

仓库当前信息（本地项目文件）：

- `package.json` 的包名为 `dsh-cutdesk`，描述涵盖作品/片段工作流、参考视频拆分、多个视频服务商与工具；仓库地址是 `https://github.com/chengyayu/dsh-cutdesk`。
- 已有 keywords：`dsh-plugin`、`deepseek-harness`、`cutdesk`、`video`、`ai-video`、`video-generation`、`video-workflow`、`short-video`、`storyboard`、`text-to-video`、`minimax`、`dashscope`、`ffmpeg`、`ai-agent`。
- README 提供 Desktop / Web profile CLI 命令，也可在 DSH 插件面板安装第三方插件或从 GitHub 安装；列出 DSH、ffmpeg 与 API Key 前提。
- README 有中文和英文入口、测试状态 badge、MIT license 与界面预览，并链接独立介绍页和 GitHub Discussions。npm 首页与 package metadata 已指向 GitHub Pages 介绍页。

这些内容已满足基础安装信息的关键部分。当前仓库补齐了 `deepseek-harness`、`ai-video`、`video-generation` 等关键词，并将 homepage 指向双语介绍页；GitHub 仓库也增加了 `ai-video`、`video-workflow`、`video-editing` topics。npm 文档将 `keywords`、`description` 等信息定义为 package metadata，并介绍包搜索路径；这支持“完善元数据利于被搜索与判断”的建议，但官方没有承诺排名提升幅度。

## 渠道与提交方式

| 优先级 | 渠道 | 能确认的入口与步骤 | 所需授权/条件 | 本项目建议 |
|---|---|---|---|---|
| P0 | npm 包搜索与安装 | 发布维护者在包 `package.json` 中维护 `name`、`description`、`keywords`、`repository`、`homepage`、README 等 metadata；发布新包版本后，用户可通过 npm 搜索和 DSH 插件安装命令发现/安装。入口：[npm package.json 文档](https://docs.npmjs.com/cli/configuring-npm/package-json/)、[npm 搜索包说明](https://docs.npmjs.com/searching-for-and-choosing-packages-to-download/)、[npm publish](https://docs.npmjs.com/cli/publish/)。 | npm 包维护者/组织发布权限；更新 metadata 需要新版本发布或维护者在 npm 允许的范围内更新包信息。 | 当前已有 npm 包名、关键词和可直接安装命令。建议补充准确的 DSH 同义搜索词，核对 npm 页面与 README 的安装/兼容信息。发布任何更改需包发布授权；本研究未发布。 |
| P0 | GitHub repo 搜索与分享 | 仓库 owner 可在仓库设置添加 topics。GitHub 官方确认 topics 可搜索、浏览和筛选；README、简介和社交预览共同支撑分享后的理解。官方资料：[topics 设置](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/classifying-your-repository-with-topics)、[topic 搜索](https://docs.github.com/en/search-github/searching-on-github/searching-topics)、[社交预览](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/customizing-your-repositorys-social-media-preview)、[README](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes)。 | 有仓库 admin 权限，或通过有权限的维护者提交 README/元数据变更。 | 建议 topics 包括 `deepseek-harness`、`dsh-plugin`、`ai-video`、`video-generation`、`storyboard` 等实际匹配内容的词；检索 GitHub 现有 topic 的拼写和相关度，避免把泛词堆成噪声。配置一张清楚展示工作台与核心流程的社交预览图。 |
| P1 | DSH 内置插件市场 | DSH 官方有用户插件市场指南及插件市场/索引实现：[用户指南](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md)、[市场 bundle](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/experimental/plugin-market-bundle/README.md)、[plugin market 包说明](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/boot/plugin-market/README.md)、[market index util](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/util/plugin-market-index/README.md)。但在这些官方来源中未找到公开的第三方插件上架表单、固定提交仓库或收录 SLA。 | 若目标是 DSH 默认/官方市场，需 DSH 市场维护团队接受收录，或维护者认可并合入相关仓库变更；具体流程、审核条件和是否存在统一官方索引尚待确认。 | 这是对 DSH 用户最直接的发现路径，应优先向官方维护者确认：是否接受第三方条目、提交仓库/格式、需要哪些安全/兼容性材料。只提供插件市场索引格式或自托管市场可能便于用户添加，但不会自动让所有 DSH 用户看到插件。 |
| P1 | DSH 官方 GitHub Discussions / 官方仓库入口 | DSH 官方仓库提供 Discussions，可用于围绕产品/项目交流；插件作者可在适合的分类发布介绍或询问市场收录流程。官方入口：[DSH Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions)、[GitHub Discussions 说明](https://docs.github.com/en/discussions/collaborating-with-your-community-using-discussions/about-discussions)。也可先看 DSH issue/PR 模板和讨论分类。 | 用户需有官方仓库可发起 Discussion 的权限（仓库可能关闭或限制发帖）；遵守社区规则。向维护者提出收录/改文档 PR 需要通过项目贡献流程。 | 先确认类别允许项目展示，再发布简短、可验证的用途与安装说明；避免重复发帖。官方仓库不是产品推广目录，是否允许推广未由文档明确保证。研究中没有提交。 |
| P2 | GitHub Release | GitHub 官方支持仓库维护者创建 releases 并关联 tag/说明：[管理 Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)、[Releases 概述](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)。 | 仓库维护者权限；发布内容必须对应实际版本。 | 每个对用户有意义的版本提供简短中文/英文变更、兼容 DSH 版本、安装/升级说明，并链接 npm 包。Release 通知关注者并留下版本历史，但它不是面向陌生用户的官方目录。 |
| 不建议 | GitHub Marketplace | GitHub 的 Marketplace listing 文档针对 GitHub Marketplace 应用：[上架概览](https://docs.github.com/en/apps/github-marketplace/listing-an-app-on-github-marketplace)、[listing 要求](https://docs.github.com/en/apps/github-marketplace/creating-apps-for-github-marketplace/requirements-for-listing-an-app)。 | 需要符合 GitHub App/OAuth App 等应用类型和官方上架要求，并由应用 owner 提交审核。 | dsh-cutdesk 当前是 DSH 插件/npm 包，不是 GitHub 集成应用。没有证据表明普通 DSH 插件可直接在此列出；不应投入申请，除非产品形态以后改变并满足要求。 |
| 需自行评估 | 社区/社交媒体发帖 | 官方一手资料能确认 GitHub Discussions、GitHub Releases 等产品功能，但没有找到 DSH 官方维护者授权的推广代发/发布日历。 | 账号所有者授权；目标社区规则允许；作者自己准备内容并承担维护回复。联系维护者需要明确授权。 | 可以由项目维护者自行在相关社区发布有实用内容的 demo/教程，链接回 README。此渠道的覆盖人群、规则与效果未由官方来源确认，不把它计作可保证入口。 |

## 优先行动建议

### 1. 先完善可直接控制的发现信息

- 核对 npm 页面当前展示的包名、版本、description、keywords、README、仓库链接和安装方式。
- 在下一次正常发布中考虑增加精准关键词：`deepseek-harness`、`deepseek-harness-plugin`、`ai-video`、`video-generation` 等。keyword 应与功能吻合；npm 官方资料描述 metadata 与搜索机制，但没有“某 keyword 必然提高排序”的保证。
- 在 GitHub 仓库设置增加精准 topics，并配置社交预览。仓库 README 已有安装路径，可以让首屏更快说明适用对象、依赖和一条复制即用的命令。
- 中文、英文 README 都保持一致的版本前提与安装命令；发布说明可直接链接两种语言文档。

### 2. 把 DSH 官方市场收录流程问清

通过官方仓库的适当渠道询问是否收录第三方 DSH 插件，以及当前的索引位置、条目格式、审核标准和所需信息。询问应带上插件仓库/npm 链接、功能简介、依赖/API Key 说明、兼容性和测试证据。只有官方明确给出流程后，才按该流程提交。此研究没有发现公开自助表单，因此该入口属于“需要维护者确认”，不是已确认可直接提交的目录。

### 3. 用版本与教程持续引导安装

按实际发布节奏维护 GitHub Releases；可制作短教程说明 DSH 安装、配置 API Key、ffmpeg 前提与首个作品流程。教程/演示可由维护者在适当社区自行发布，但发布前需遵循目标社区规则；不要把未经确认的外部目录当作官方收录。

## 授权清单

- **不需要额外第三方授权**：编辑仓库自己的 README/package metadata/topics/社交预览、维护者创建 Release（前提是操作者已具备相应仓库权限）。npm 新版本发布需要 npm 包发布权限。
- **需要 DSH 维护者参与或明确许可**：进入 DSH 默认/官方插件市场、在官方文档/目录中增加推荐入口、修改 DSH 官方仓库内容。具体 PR/Discussion 方式仍应以该仓库当下贡献指南和权限设置为准。
- **需要渠道自身规则许可**：向 DSH 社区或其他社交平台发推广帖；作者本人负责发帖与回复。
- **不适用当前产品**：GitHub Marketplace 上架，除非项目另行变成满足 GitHub App/OAuth App 条件的应用。

## 未证实事项与边界

- 没有确认 DSH 官方默认市场当前是否已经收录 `dsh-cutdesk`；本研究未读取一个经过验证的在线市场目录快照。
- 没有找到 DSH 官方针对第三方插件发布到默认市场的公开提交流程、审核标准或承诺时间；官方市场实现/索引存在，不等于第三方可以自行改默认市场。
- npm `latest` 已由维护者核验；本轮 metadata 变更准备随 `0.19.7` 发布。线上 JSON 包信息可访问；本报告不记录下载量或搜索排名，也不推断关键词带来的流量增长。
- GitHub topics 有助于 GitHub 内发现，但不能保证外部搜索引擎排名或安装转化。
- Discussion 是否开放、哪类帖子适合展示插件，需要发帖前查看仓库实时设置与社区规则。
- 未查到官方指定的 DSH 插件推广社交账号、推荐计划或代发入口；不代表不存在未公开的邀请/流程。

## 一手来源索引

### DSH 官方

- [DSH 插件市场用户指南](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md)
- [DSH plugin-market-bundle README](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/experimental/plugin-market-bundle/README.md)
- [DSH plugin-market 包 README](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/boot/plugin-market/README.md)
- [DSH plugin-market-index 工具 README](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/util/plugin-market-index/README.md)
- [DSH 官方 GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions)

### npm 官方

- [package.json 字段](https://docs.npmjs.com/cli/configuring-npm/package-json/)
- [如何搜索和选择 npm 包](https://docs.npmjs.com/searching-for-and-choosing-packages-to-download/)
- [npm publish 命令](https://docs.npmjs.com/cli/publish/)

### GitHub 官方

- [仓库 topics 设置](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/classifying-your-repository-with-topics)
- [topic 搜索](https://docs.github.com/en/search-github/searching-on-github/searching-topics)
- [仓库社交预览](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/customizing-your-repositorys-social-media-preview)
- [README 展示](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes)
- [GitHub Discussions](https://docs.github.com/en/discussions/collaborating-with-your-community-using-discussions/about-discussions)
- [GitHub Releases 管理](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)
- [GitHub Marketplace 上架说明](https://docs.github.com/en/apps/github-marketplace/listing-an-app-on-github-marketplace)
- [GitHub Marketplace listing 要求](https://docs.github.com/en/apps/github-marketplace/creating-apps-for-github-marketplace/requirements-for-listing-an-app)
