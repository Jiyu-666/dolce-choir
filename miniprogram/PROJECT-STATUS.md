# 石榴籽练唱器 · 项目目标与开发进度（交接文档）

> 本文件是 **小程序目录内的唯一交接入口**，面向需要接力协作的其他 agent。
> 只记录事实与可复核证据；未实测的能力一律标注「待实测 / 受阻」，不写成已完成。
> 更细的里程碑与验收记录见仓库级文档 `../docs/wechat/`（注意：其中 `STATUS.md` 已滞后，见第 7 节）。
>
> **更新时间：2026-11-07 00:15 (GMT+8)**（第 4 段交付后更新）
> 更新依据：`git status` / `git log` / 目录清单 / `node --test tests/wechat/*.test.cjs` / `npm test` / 全量 JS `node --check` 与 JSON 解析现场复跑。

---

## 0. 分段交付记录（按时间倒序，接手者先看这里）

### 第 4 段 · 2026-11-07 00:15 · M-A6 四声部混排自适应排版

- **输出提交**：`0726a529`（代码、单测、仓库级文档）+ 紧随其后的交接文档提交；基线输入 `106cf8f3`。
- **本段完成内容**：用户决策 4 的「四声部混排视图」已落地为可运行页面，内置曲 / MusicXML 导入曲 / 识谱导入曲均可查看。
  - `utils/scorelayout.js`（纯函数、node 可测）：全音阶级换算（以 E4 为第一线）→ 加线数 → 组级留白（上加线 + 符干上凸 + 高八度点 / 下加线 + 低八度点 + 减时线 + 附点）→ 四组 S/A/T/B 纵向堆叠；`alignColumns` 让同拍音符共用横坐标；`layoutScore` 按 `src/mixed/layoutpass.ts` 的 `AUTO_MIN_SLOT/END_PAD/NOTE_PAD`（tenths）折算列宽并拆系统，**每个系统按该系统实际音符重新算一遍间距**；`visibleRange` 按绝对 top/height 给出可视区 ±1 屏。比例口径取自 `layoutpass.ts` / `jianpustyle.ts`，未另造一套。
  - **校验是真正可失败的**：`checkOverlaps` 独立重算墨迹区间（相邻组净距、组内五线谱/简谱层次），单测里故意把上一组墨迹越过下一组顶部，必须报 `group-overlap`；不是上一版那种恒为空的自证式判断。
  - `utils/scorerender.js`：canvas 2d 矢量绘制（五线谱 5 线、符头/符干、上下加线、小节线、简谱数字与升降号前缀、八度点、减时线、延音横线、附点、声部标签与高亮）；`renderVisible` 只绘可视区，返回绘制/跳过系统数。纯 ctx 调用、不引用 wx，Node 假 ctx 可完整验证。
  - `utils/scoredata.js`：四声部数据装配，内置曲走 `plan.js`、导入曲走 vendor `compilePerformance`（经 `songplan.js`），**四声部用同一 speed**；`buildFallbackSystems` 供 canvas 不可用时输出文本谱面。把练唱页的 `noteDisplay` 抽成共用 `utils/notedisplay.js`，避免两处各写一份简谱换算（练唱页已改为 require，回归用例通过）。
  - `pages/scoreview/`：字号 20–48 步进 4，**每次改动从数据全量重排**（不局部缩放）；`scroll-view` 提供滚动位置，canvas 固定覆盖视口按 `translate(-scrollTop)` 绘制；缺 `canvas 2d` / 节点不可用 / 绘制异常一律切 WXML 文本谱面并写明环节，**不会白屏**；导入曲未确认声部时明确拒绝并显示提示。
  - 入口：选曲页「看四声部混排谱面」（未确认映射先跳映射页）、练唱页「四声部总谱」（带 `role` 高亮当前声部）；`app.json` 注册页面；全部文案进 `config/branding.js`。
  - 显示约定（需知悉）：每个声部按自身音域中位音级自动对齐谱表中线，**仅决定画在哪条线，不改音高、不改时间线、不替代谱号**；谱号/调号/临时记号字形与 Bravura/SMuFL 字体**尚未接入**，用矢量几何 + 系统字体代替。
- **当前整体状态**：`node --test "tests/wechat/*.test.cjs"` **91/91 通过**（本段新增 26 项：版面 12、渲染 5、谱面页 5、练唱/选曲入口 4）；`npm test` 网页原套件 **83/83** 无回归；`miniprogram/` 全部 JS `node --check`、全部 JSON 严格解析通过；主包约 **1.2 MB**（< 2 MB）。**canvas 2d 同层渲染、真机滚动重绘、字体加载全部未实测**，只有 Node 纯逻辑与假 ctx 证据。
- **关键变更 / 需你知悉的决策**：
  - **未接入 Bravura**：`wx.loadFontFace` 本地路径 / `measureText` 对 SMuFL 码点的可行性属于 M-A1 未实测项。本段不把未验证能力写成已完成，改用矢量几何绘制，`LICENSES.md` 与关于页同步改为「未随包分发」。`RUNNING.md` 已列接入前的实测清单。
  - **不复用 `src/mixed/layout.ts` 的完整几何**：该模块依赖 `pagetree/font`、`smufl`、`DOM 测量`与 SVG 绑定，无法直接 esbuild 进小程序；本段只取 `layoutpass.ts` 的间距常量与「相对字号」口径，几何另写在 `scorelayout.js` 并注明来源。这是与原实施计划「vendor/layout-core」不同的实现路径，接手者若要升级为网页端同版几何，需先解决字体度量依赖。
  - 长谱用「canvas 覆盖视口 + scroll-view 占位高度 + 只画 ±1 屏」而非整页大 canvas，避免超大纹理；若真机发现同层渲染/滚动被 canvas 拦截，需按 `RUNNING.md` 清单改方案。
- **遗留待办**：#9 M-A5 映射页联调（代码与单测已有，未端到端联调）；M-A1 spike 页仍未在任何设备执行；M-A7 真机音频清单未回填；M-A9 真机与端到端验收记录待补；版式编辑、谱号/调号字形、PDF/PNG 谱面导出、MP3/MIDI 导出、工程互开、分享发布撤销、账号绑定、生产 AppID/备案/提审均未做。
- **已知问题 / 风险**：① 真机 `canvas type="2d"` 与 `scroll-view` 叠放时的 `pointer-events: none` 是否生效未实测；② 矢量绘制不含谱号/调号，四声部音高关系可读但不等于正式制谱；③ 每个声部自动中线对齐是显示约定，跨调号/移调乐器谱不适用；④ 极端字号 48 在窄屏会拆成更多系统，滚动性能未测；⑤ 第 7 节其余音频、OMR、外部条件阻塞未变。
- **下一步计划**：第 5 段 —— M-A5 声部映射页端到端联调 + M-A9 文档/许可/提交收尾；并请你在微信开发者工具跑 `pages/spike/`，把结果回填 `docs/wechat/SPIKE-RESULTS.md`，据此决定 Bravura 字体与端上 ONNX 路线是否重启。

### 第 3 段 · 2026-11-07 23:50 · 上传谱子识别（端上实验性）+ M-A1 平台探测模板

- **本段完成内容**：用户要求的第三项「识别上传谱子」已有一条**真实可运行、不上传图片、不依赖模型**的闭环。
  - `utils/omr.js`（纯逻辑、node 可测）：RGBA → 灰度 → Otsu 二值化 → 横向投影切谱行 → 纵向投影切数字格 → 面积平均归一化 → 自写 0–7 位图模板形状分类（含八度点、减时线几何判据、置信度与低置信标记）。模板经「同一渲染链路」生成标准签名，避免手写留白与真实切格错位。
  - `pages/omr/`：选图/拍照 → canvas 2d `getImageData` 解码 → 本机识别 → **原图对照 + 逐格校对**（点数字循环 0–7、上/下八度点、减时线、删格）→ 生成四声部 MusicXML（旋律放所选声部，其余三声部整小节休止，**不补造旋律**）→ 存为工程 → 跳声部映射页 → 可练唱。任何阶段失败保留原图并写明失败环节。
  - `pages/spike/`：M-A1 平台能力探测页，逐项分别记录「接口存在 / 调用成功 / 功能达标」；WebAudio 解码静音 WAV、canvas 像素读取为**真实调用**，其余（录音帧、WXWebAssembly 外部路径、字体、分包、下载）如实标「待实测」；结果可一键复制回填 `docs/wechat/SPIKE-RESULTS.md`。
  - 选曲页新增「拍照 / 选图识谱」入口；`docs/wechat/FEATURE-MAP.md` 新增第四节（以此为准）、`STATUS.md` 新增第二轮任务记录表、`SPIKE-RESULTS.md` 模板建立。
- **当前整体状态**：`node --test "tests/wechat/*.test.cjs"` **65/65 通过**（新增 9 项：Otsu、模板分类、放大位图识别、位移鲁棒、空白图如实告警、MusicXML 四声部/XML 转义、识谱页 3 项生命周期）；全部 JS `node --check`、全部 JSON 严格解析通过。**图片识谱仍全部为 Node 纯逻辑验证，canvas 2d 真机解码与拍照效果未实测**。
- **关键变更 / 需你知悉的决策**：
  - 原计划「端上 ONNX（PaddleOCR 模型 + wasm 下载）」在本轮**未采用**。原因：探查确认网页 OMR 的数字值唯一来源是 PaddleOCR ONNX（40MB 无法进包），且 `WXWebAssembly.instantiate` 能否加载 `USER_DATA_PATH` 外部文件文档未写、本环境无法实测；`nullOcr` 会产出全休止符假谱，绝不可用。因此改为自写零模型分类器，**适用范围明确收窄**为「正放、清晰、单行、印刷体简谱」，复杂谱面仍需网页端完整 OMR（二期）。
  - 这是一条与实施计划不同的实现路径，**若你希望坚持 ONNX 方案，需要先在微信开发者工具跑 spike 页并把结果回填，再决定切换**；本轮没有假造模型加载成功。
  - 识谱结果**必须人工校对**才能生成谱面；低置信格标红，不做自动定稿。
- **遗留待办**：#9 M-A5 映射页联调、#11 M-A6 四声部混排谱面、#13 仓库级 STATUS/FEATURE-MAP 已部分回补但仍需真机验收记录；实体设备、端到端演练、PDF 识谱、五线谱、导出、发布撤销全部未做。
- **已知问题 / 风险**：① 模板分类器对非训练字体、抗锯齿、倾斜/透视、手写体准确率未验证，**不可当作通用 OMR**；② canvas 2d 节点/`createImage`/`getImageData` 在预览宿主不可用，识谱页会明确报错并保留原图，不会白屏；③ `WXWebAssembly` 生死项、音乐字体、分包、下载域名全部「待实测」，结果模板已建但**未在任何设备执行**；④ 第 7 节其余音频/外部条件阻塞未变。
- **下一步计划**：第 4 段 —— M-A6 四声部混排自适应排版（`utils/scorelayout.js` 纯函数间距算法 + canvas renderer + 字号可调重排 + 相邻组不重叠单测）；随后 M-A5 联调与 M-A9 真机/文档收尾。**建议同时由你在开发者工具跑一次 spike 页**，结果决定 ONNX 路线是否重启。

### 第 2 段 · 2026-11-07 23:42 · M-A7 节拍器 / BPM / 钢琴旋律跟唱

- **本段完成内容**：用户明确要求的两项音频能力已落地为真实实现。
  - **节拍器**：`utils/metronome.js` 移植网页端 `transport.ts` 语义（音频时钟权威、40ms 轮询 / 200ms 前瞻、1320/880Hz 强弱拍、6/8 等复拍子按三大拍预备、暂停从当前位置续排不重放）；练唱页「持续节拍器」开关，默认关。
  - **BPM 联动**：练唱页速度控件（±5 / 直接输入，40–208）；`buildPlan(song, role, speed)` 与 `buildImportedPlan(model, role, speed)` 都按倍率重建时间线，**练唱、节拍点、评分时间线同源**；导入曲自动取谱面速度，谱面无速度时按 90 BPM 并显式提示。开始练唱即冻结本次计划，设置不可再改。
  - **钢琴旋律**：`scripts/trim-soundfont.mjs` 从上游 FluidR3 88 键（2.5 MB）裁成 **23 键 / 742 KiB**（E2–C6，步长 2 半音，中间音高用 `playbackRate` 补足）；`utils/piano-schedule.js` 忠实移植 `piano.ts` 的 5ms 起音 / 180ms 释音 / 0.45 电平与跨 20 秒分块 `age` 续接；`utils/piano.js` 负责 `decodeAudioData` + `AudioBufferSourceNode` 精确调度；`audio.js` 补解码 / 调度 / 取消接口。练唱页「钢琴跟唱」开关（默认关，与节拍器独立）与「试听这条旋律」按钮。
  - 采样不可用时明确报错并关闭跟唱；试听降级为合成音时**显式标注「非钢琴音色」**，不冒充采样。
- **当前整体状态**：`node --test "tests/wechat/*.test.cjs"` **56/56 通过**（新增 13 项：节拍器 5、钢琴调度 5、练唱页控件 1、导入曲生命周期 1 在第 1 段、其余为既有）；全部 JS `node --check`、全部 JSON 严格解析通过；主包约 **1.1 MB**（< 2MB）。**所有音频能力仍只经 Node 纯逻辑验证，未在微信开发者工具或真机实测**，见第 7 节。
- **关键变更**：
  - 新增 `miniprogram/piano/samples.js` + `LICENSE.txt`（CC BY 3.0 署名原文随包），`docs/wechat/LICENSES.md` 把 FluidR3 从「待 M04」改为「已纳入并已履行署名」；关于页同步补许可条目。
  - `utils/plan.js` 增加 `speed` 参数并补齐 `durationBeats / beatsPerMeasure / beatType / measures[].startBeat / bpmDefault / firstPitch`；`utils/songplan.js` 补齐 `clicks`、把 vendor 名义 BPM 乘上 `plan.speed` 统一为「有效 BPM」约定。
  - `audio.js` 新增 `decodeMp3Base64 / scheduleBuffer / stopSource / canDecodeSamples / context`；click 频率改为与网页端一致的 1320/880Hz。
  - **实现选择变更（需知悉）**：裁剪采样放在**主包**而非计划中的分包。原因：主包 JS 无法可靠 `require` 分包 JS；而 742 KiB 采样使主包仅 1.1 MB，仍在 2 MB 内且完全离线。产品边界不变，理由已写入 `docs/wechat/RUNNING.md`。
- **遗留待办**：#9 M-A5 映射页联调、#11 M-A6 混排谱面、#12 M-A4 图片识谱 / M-A1 spike、#13 M-A9 仓库级 STATUS 与 FEATURE-MAP 回补；实体设备与端到端演练全部未执行；MP3/MIDI 导出、分享发布仍不在本轮范围。
- **已知问题 / 风险**：① `decodeAudioData` 能否解码随包 MP3、`playbackRate` 范围、真机掉拍**未实测**，清单已补入 `RUNNING.md`；② 采样时长通常短于超长音符，`noteWindow` 会按采样长度截断（与网页端实时播放同行为），长音不会循环；③ 预览宿主无 WebAudio，钢琴与节拍器在预览中不可用，只能看 UI；④ 第 7 节图片识谱硬阻塞、外部生产条件缺失均未变。
- **下一步计划**：第 3 段 —— M-A1 平台 spike 页 + M-A4 图片识谱。先在开发者工具实测 `WXWebAssembly` / canvas `getImageData` / `loadFontFace` / `decodeAudioData`，再按实测结果决定识谱走「自写纯 TS 数字分类器」还是「端上 ONNX 下载」；实测失败立即回禀用户，不做假实现。

### 第 1 段 · 2026-11-07 23:28 · M-A3 收尾与遗留工作入库

- **本段完成内容**：修净 `pages/practice/practice.js` 中 4 处残留 `this.song` 引用（导入曲分支无此字段，会在起音、评分构造、预备起音、总结页四处崩溃）；新增导入曲生命周期回归用例；把此前中断遗留的全部未提交工作按主题提交，并重建真实 git 索引。
- **当前整体状态**：分支 `feat/wechat-miniprogram`，HEAD `fc511cda`，**工作区完全干净**（`git status --short` 为空）。`node --test "tests/wechat/*.test.cjs"` **43/43 通过**；`npm test` 网页原套件 83/83 通过（上一段复跑，本段未改网页代码）；`git fsck` 仅有早期 plumbing 留下的 dangling 对象，无损坏。**MusicXML 导入 → 声部映射确认 → 选曲 → 练唱 的代码链路已完整可测**，但尚未在微信开发者工具/真机跑过。
- **关键变更（三个提交）**：
  - `6a2ea6f9` M-A3 逻辑层：歌曲模型 / 导入曲视图 / 声部建议 / 持久化 / SHA-256 / vendor 补充导出 + 3 个测试文件
  - `8ade9d2c` M-A3 页面层：导入页、映射页、选曲入口、练唱页接入导入曲 + 回归测试
  - `fc511cda` 本交接文档入库
  - 修复细节：`this.firstPitch`、`this.songId` 统一取代 `this.song`；`firstPitchOf` 仍只用于内置示例曲。
- **遗留待办**：第 5 节表中 #10（节拍器/BPM/钢琴跟唱）为下一 P0；#9/#11/#12/#13 未动。
- **已知问题 / 风险**：① 索引脏状态已修复，但本机沙箱仍禁止删除 `.git/index`，后续提交仍需 `GIT_INDEX_FILE` 流程（第 7 节第 2 条保留为操作规范）；② 图片识谱硬阻塞未变；③ 预览宿主无录音/WebAudio，实时音准与音频类功能仍全部「待实测」；④ M-A3 全链路仅 Node 单测覆盖，未做开发者工具编译与真机验证。
- **下一步计划**：进入第 2 段 —— M-A7 节拍器 + BPM 联动 + 钢琴旋律跟唱/试听（用户本轮明确要求），纯逻辑与 wx 适配层分离并补单测。

---

## 1. 目录定位

| 项 | 值 |
|---|---|
| 小程序完整路径 | `/Users/goodluck/WorkBuddy/2026-11-07-11-53-41/dolce-choir/miniprogram` |
| 仓库根 | `/Users/goodluck/WorkBuddy/2026-11-07-11-53-41/dolce-choir`（公开 Fork `Jiyu-666/dolce-choir`） |
| 当前分支 | `feat/wechat-miniprogram`（自 `origin/feat/choir-v1` 的 `ae708cd0` 建立） |
| 当前 HEAD | 第 4 段两个提交：代码与仓库级文档 `0726a529`，其后为交接文档提交（用 `git log --oneline -2` 查看） |
| 微信开发者工具导入目录 | 上述 `miniprogram/` 目录（`project.config.json` 在同目录内） |
| 预览应用卡 | `/Users/goodluck/WorkBuddy/2026-11-07-11-53-41/.wbapp_CacRkEGjcTSsMMCqW7OGj2.genie`（**未发布**） |

### 在项目中的位置

```
dolce-choir/                     仓库根（网页版 + 小程序 + 文档 + 测试共存）
├── src/                         网页版 TypeScript 源码（事实源，勿在小程序端另写简化算法）
│   └── wechat/entries/          小程序 vendor 的 esbuild 入口（score.ts / performance.ts）
├── public/redist/               可再分发资产：Bravura 字体、FluidR3 钢琴采样、PaddleOCR 模型
├── miniprogram/                 ★ 本小程序工程（原生小程序，无构建步骤、无 npm 依赖）
├── scripts/build-wechat-vendor.mjs   网页端纯 TS → 小程序 CJS bundle 的构建脚本
├── tests/wechat/                小程序纯逻辑单测（node --test，.cjs）
├── docs/wechat/                 仓库级移植文档（PLAN / FEATURE-MAP / LICENSES / STATUS / RUNNING）
└── docs/choir/, AGENTS.md, CLAUDE.md   上游与合唱扩展的契约、验收、协作约定
```

### miniprogram/ 主要目录结构

```
miniprogram/
├── app.js / app.json / app.wxss        应用入口、页面注册、全局样式（app.js 首行注入 polyfill）
├── project.config.json / sitemap.json   开发者工具工程配置
├── package.json                        声明 CommonJS 作用域（小程序运行时 + Node 单测共用）
├── config/branding.js                  ★ 名称、标题、全部展示文案集中在此，改名只改这里
├── data/songs.js                       内置 CC0 自制示例曲《四声部练习曲》（90→72 BPM，12 秒）
├── pages/
│   ├── index/        首页（曲名、开始练唱、关于入口）
│   ├── select/       选曲 / 选声部 S·A·T·B（含导入曲列表与导入入口）
│   ├── import/       MusicXML 导入（chooseMessageFile → 解析 → 跳映射页）
│   ├── mapping/      声部来源自动建议 + 逐行改 + 确认
│   ├── practice/     ★ 核心页：看简谱、起音、预备拍、录音分析、实时音准反馈
│   ├── scoreview/    ★ 四声部混排总谱（五线谱行 + 简谱行 × 4，canvas 2d / 文本兜底）
│   ├── omr/          拍照 / 选图识谱 + 逐格校对
│   ├── spike/        平台能力探测页
│   ├── result/       练习总结（覆盖率、音准正确率、问题小节、重练）
│   └── about/        来源说明与开源许可
├── utils/                              纯逻辑 / wx 适配层（均需保持 node 可测）
│   ├── plan.js            内置示例曲的拍↔秒分段积分（仅适用于内置曲）
│   ├── pitch.js           MPM 基频检测（与 pitchy 4.1.0 对版）
│   ├── comparison.js      音准/节奏统计与实时判定
│   ├── pcm.js             录音帧分块
│   ├── audio.js           WebAudio 引擎（起音、click、统一时钟）
│   ├── recorder.js        RecorderManager 适配 + 能力探测
│   ├── sha256.js          纯 JS SHA-256（无 crypto.subtle）
│   ├── songmodel.js       导入曲内部模型（ScoreDoc + revision + mapping + meta）
│   ├── songplan.js        导入曲 → 练唱视图模型（调用 vendor compilePerformance）
│   ├── songstore.js       storage / 文件系统双轨持久化
│   ├── mapping-suggest.js S/A/T/B 自动建议规则（纯函数）
│   ├── notedisplay.js     音符 → 简谱显示要素（练唱页与混排谱面共用）
│   ├── scoredata.js       四声部谱面数据装配 + 文本兜底视图模型
│   ├── scorelayout.js     四声部混排版面（加线留白、同拍列、系统拆分、±1 屏裁剪）
│   ├── scorerender.js     canvas 2d 矢量渲染（纯 ctx 调用，node 假 ctx 可测）
│   ├── omr.js             端上零模型简谱模板分类器
│   ├── metronome.js       节拍器前瞻调度 / BPM 倍率
│   ├── piano-schedule.js  钢琴包络与跨分块调度
│   └── piano.js           MP3 采样解码与 wx 适配层
├── vendor/                             esbuild 产物，**提交入库，开发者工具打开即用**
│   ├── score.js           MusicXML → ScoreDoc（30.7 KiB）
│   ├── performance.js     compilePerformance / projectChoir / TempoClock 等（46.3 KiB）
│   ├── manifest.json      产物字节数 + sha256 + 来源 commit
│   └── shims/polyfill.js  structuredClone / TextEncoder / TextDecoder / performance.now
└── .workbuddy/            本地运行时数据（已在 .gitignore 忽略，勿入库）
```

修改 `src/` 下 vendor 入口依赖的模块后，必须重跑 `node scripts/build-wechat-vendor.mjs` 并一并提交 `vendor/` 产物。

---

## 2. 当前项目目标与范围

**总目标**：把网页版 Dolce Choir 的合唱练唱能力完整移植为可运行、可测试、可交接的微信原生小程序；名称暂定「石榴籽练唱器」，名称/标题/文案集中可配置，便于改名与后续扩展。网页版继续供合唱团使用，不得破坏。

**本轮（用户 2026-11-07 追加）明确要求补齐三项**：
1. **节拍器**（练唱页内开关 + BPM 设置，与练唱速度同源）；
2. **钢琴旋律跟唱 / 试听**（与节拍器独立开关，默认均关闭）；
3. **上传谱子并识别**（MusicXML 导入 + 图片识谱）。

**最终交付边界**：维护者能不回电脑网页完成识谱、制谱、导出与发布；团员从分享进入即可选声部、看谱、听起音、清唱、看实时音准反馈与总结。当前**远未达成**，禁止报告「完整交付」。

**已确认不在本轮范围 / 标记受阻**：PDF 识谱（内存过高）、`.mxl` 压缩格式、MP3/MIDI 导出、工程互开、分享发布与撤销、生产 Supabase / AppID / 备案 / 正式提审与发布。

---

## 3. 已完成功能与改动（可复核）

| 里程碑 | 内容 | 证据 / 提交 |
|---|---|---|
| 起点核实 | 已验证提交 `36e3b32c` 存在；`ae708cd0` 仅文档增补、无代码差异，未回退他人工作 | `git log/diff/cat-file`；`docs/wechat/STATUS.md` |
| 首版小程序 | 首页 / 选曲选声部 / 练唱（简谱、起音、预备拍、实时音准）/ 总结 / 关于，5 页 + 可配置文案 | `3a1de442` |
| 修复预览白屏 | `wx.getRecorderManager` 缺失导致 `onLoad` 早抛、`branding` 未落地、整页 `wx:if` 不渲染；改为懒创建 + 能力探测 + 「跟谱演示（不评分）」降级；`onShow` 重建音频引擎 | `e3ae5597`、`2bee9e40`；`tests/wechat/practice-page.test.cjs` |
| M-A2 vendor 管线 | esbuild 把网页端纯 TS 编译为 CJS；`score.js` + `performance.js` + polyfill；对版测试数值与 `tests/choir/performance.test.ts` 一致 | `6621f3ba`、`6f8a81ab`；`tests/wechat/vendor.test.cjs` |
| M-A3 MusicXML 导入 | 导入页、内部歌曲模型、导入曲视图模型（复用 `compilePerformance`，不另写简化算法）、持久化、声部映射建议与映射页、练唱页接入；含导入曲崩溃点修复与生命周期回归 | `6a2ea6f9`、`8ade9d2c`；43/43 |
| M-A7 节拍器 / BPM / 钢琴旋律 | 40ms/200ms 前瞻调度、复拍子预备、速度倍率同源重建、FluidR3 裁剪采样精确调度、两独立开关与试听、CC BY 3.0 署名 | 第 2 段提交；56/56 |
| M-A4 图片识谱（实验性）+ M-A1 探测模板 | 端上零模型模板分类器、原图对照与逐格校对、四声部 MusicXML 生成、平台能力探测页与结果模板 | 第 3 段提交；65/65 |
| **M-A6 四声部混排自适应排版** | `scorelayout.js` / `scoredata.js` / `scorerender.js` / `notedisplay.js`、`pages/scoreview/`、选曲页与练唱页双入口、极端加线不重叠单测、字号全量重排、±1 屏裁剪、canvas 缺失文本兜底 | 第 4 段提交；91/91 |
| 交接文档 | `miniprogram/PROJECT-STATUS.md`（本文件，逐段更新） | `fc511cda` + 每段更新 |
| 文档 | `docs/wechat/` 下 PLAN / FEATURE-MAP / LICENSES / STATUS / RUNNING / SPIKE-RESULTS | `3a1de442`、`2b5c39c5`；第 2/3/4 段持续更新 |

**测试基线（本次现场复跑，2026-11-07 00:15）**：
- `node --test "tests/wechat/*.test.cjs"` → **91 / 91 通过，0 失败**（16 个测试文件）
- `npm test`（网页原 vitest 套件）→ **17 文件 / 83 测试全通过**，无回归
- `miniprogram/` 全部 JS `node --check` 通过；全部 JSON 严格解析通过

---

## 4. 正在进行的任务

**第 4 段已完成并入库**；第 5 段尚未开始：M-A5 声部映射页端到端联调、M-A9 真机 / 端到端验收记录回填与文档收尾。

M-A6 交付摘要：每组 = 五线谱行 + 简谱行、四组堆叠、同拍共列；自适应纵向间距经极端加线/八度点/减时线 fixture 校验相邻组不重叠；字号 20–48 改动后全量重排；长谱只画可视区 ±1 屏；canvas 不可用切文本谱面。比例取自 `layoutpass.ts` / `jianpustyle.ts`；**Bravura 字体与谱号/调号字形未接入**（原因见第 0 节第 4 段与 `RUNNING.md`）。

**当前工作区**：第 4 段按主题提交并重建索引后应干净。主包约 **1.2 MB**。

**需要你介入的事项**：请在微信开发者工具打开 `pages/spike/` 跑一次能力探测并把结果回填 `docs/wechat/SPIKE-RESULTS.md`。特别是 `WXWebAssembly.instantiate` 能否加载 `USER_DATA_PATH` 内 .wasm —— 它决定端上 ONNX 完整识谱能否重启；本轮因无法实测，改用零模型实验性分类器，未假造结果。

---

## 5. 待办事项（按里程碑）

| # | 任务 | 状态 | 说明 |
|---|---|---|---|
| 8 | M-A3 MusicXML 导入与歌曲模型 | **已完成**（`6a2ea6f9`、`8ade9d2c`） | 代码链路完整、43/43 单测；开发者工具编译与真机仍待验证 |
| 9 | M-A5 声部映射页自动建议 + 确认 | 代码已写、待联调 | 三种结构规则（4 parts / 2 parts×2 voices / 1 part×2 staves×4 voices）、非连续 voice、齐唱二次确认 |
| 10 | M-A7 节拍器 / BPM / 钢琴跟唱 | **已完成（第 2 段）** | 56/56 单测；开发者工具/真机音频实测仍待补 |
| 11 | M-A6 四声部混排自适应排版 | **已完成（第 4 段）** | 91/91 单测；真机 canvas / 字体、谱号调号字形与版式编辑仍待补 |
| 12 | M-A4 图片识谱（实验性）+ M-A1 spike 模板 | **已完成（第 3 段，范围受限）** | 零模型分类器仅支持清晰正放单行印刷体简谱；spike 页已交付但**未在任何设备执行**；完整 OMR / 端上 ONNX 仍受阻 |
| 13 | M-A9 文档许可与分主题提交 | 大部分完成 | LICENSES / RUNNING / FEATURE-MAP / STATUS / SPIKE-RESULTS 均已更新；真机与端到端验收记录待回填 |
| — | M-A8 测试 | 贯穿 | 新纯逻辑必须补 `tests/wechat/*.test.cjs`，当前 91/91 全绿 |

---

## 6. 关键决策与约定（用户已确认，勿自行推翻）

1. **识谱范围**：本期做 MusicXML 导入 **且** 图片识谱（端上 OMR）；PDF 识谱与 `.mxl` 标记受阻/二期。**谱面图片只在本机推理，绝不上传**；仅模型/wasm 允许下行下载。
   - 第 3 段实现选择变更：因 ONNX 模型无法进包且 `WXWebAssembly` 外部路径可行性无法在本环境实测，图片识谱改为**自写端上零模型模板分类器**（`utils/omr.js`），适用范围收窄为「正放、清晰、单行、印刷体简谱」，结果必须人工校对。完整 OMR 核心与端上 ONNX 保留为二期；**是否坚持原 ONNX 路线需用户在 spike 实测后拍板**。
2. **节拍器形态**：练唱页内开关 + 旁边 BPM 设置；导入谱自动取谱面速度为初值；**调 BPM 即调练习速度，节拍器与练唱永远同源**。钢琴跟唱与持续节拍器**独立开关、默认均关闭**。
3. **钢琴采样**：FluidR3（CC BY 3.0，**必须署名**）按四声部实际音域裁剪、超音域回落最近采样 + `playbackRate`；不得用合成音冒充采样交付。
   - 第 2 段实现选择变更：实际裁成 **23 键 / 742 KiB 放主包**（原计划「约 30 键进分包」）。原因是主包 JS 无法可靠 `require` 分包 JS，而主包合计仅 1.1 MB 已在 2 MB 内、且离线可用。产品边界不变，理由写入 `RUNNING.md`。若后续采样扩容接近上限再迁分包并补平台实测。
4. **制谱深度**：方案 A——按 part/voice 结构自动建议 S/A/T/B 映射 + 逐行可改 + 确认即可练唱；另加四声部混排视图。**不做**逐音分配、版式调整、工程互开、导出。
5. **工程约定**：原生小程序页面/组件/绘图接口；TypeScript 仅用于网页端源码与 vendor 入口；小程序为 **CommonJS、无构建步骤、不引入 npm 依赖**；只抽微信端确实共用的模块，**禁止另写「小程序简化算法」**；不顺手升级依赖；不强推、不覆盖未提交修改、按主题提交。
6. **隐私与验收**：人声仅设备端分析、成绩仅当前会话；录音/声纹/成绩/原始采样不得进日志、SDK 或服务器；**不得用预置答案、静态谱图或改扩展名通过验证**；未实测的能力标「待实测/受阻」，开发者工具结果与真机结果分开记录。
7. **版权**：保留上游 `Copyright (c) 2026 lodebar2026` + MIT 全文；独立名称与图标；示例曲用本仓库自制 CC0；实际发布包逐项核对许可（Bravura OFL、FluidR3 CC BY 3.0、lamejs LGPL 分发义务、PaddleOCR/onnxruntime Apache-2.0）。不代用户作授权承诺。
8. **平台事实**：主包 ≤2MB、单分包 ≤2MB、分包合计 ≤30MB；`WXWebAssembly.instantiate` 文档写明 path 只接受代码包内路径；「不校验合法域名」仅开发期可用，生产需备案域名。

---

## 7. 已知问题与阻塞（接手前必读）

1. ~~`practice.js` 4 处残留 `this.song` 导致导入曲崩溃~~ **已修复（第 1 段，`8ade9d2c`）**：统一改用 `this.firstPitch` / `this.songId`，`firstPitchOf` 仅保留给内置示例曲；已加导入曲生命周期回归用例覆盖起音、预备拍、结束全链路。
2. ~~git 索引脏状态~~ **已修复（第 1 段）**：工作区已干净。但本机沙箱**仍禁止删除 `.git/index`**，后续提交仍必须走以下流程，否则会重现 `D`/`??` 假象：
   `export GIT_INDEX_FILE=<repo>/.git/index.<主题> && git read-tree HEAD && git add <paths> && git commit ...`，然后运行 `/Users/goodluck/WorkBuddy/2026-11-07-11-53-41/rebuild_index.py` 并确认 `git status --short` 为空。**不要执行 `git reset --hard` / `git checkout -- .`**。辅助脚本 `commit_snapshot.py` 同目录。`git fsck` 中的 dangling 对象来自早期 plumbing，无害。
3. **完整 OMR 仍受阻，但已有一条受控的真实替代路径**：仓库 OMR 几何管线是纯 TS、可 esbuild，但**数字 1–7 的值唯一来源是 PaddleOCR ONNX**（rec 20MB + det 4.5MB + 字典），`nullOcr` 产出全休止符假谱，绝不可用。第 3 段已交付自写零模型模板分类器（`utils/omr.js`）+ 校对页，覆盖清晰正放单行印刷体简谱；**它不是通用 OMR**，不处理五线谱/倾斜拍照/多声部/歌词。完整 OMR 核心（约 90 个 TS 模块）与端上 ONNX 仍为二期，取决于 `WXWebAssembly.instantiate` 能否加载 `USER_DATA_PATH` 内 .wasm（14.2MB wasm 无法进包，文档仅写包内路径）——**这是端上 ONNX 的生死项，未实测**。若需原路线，先跑 `pages/spike/` 回填 `SPIKE-RESULTS.md` 再由用户拍板，不得做假实现。
4. **预览宿主能力缺失**：WorkBuddy 预览环境没有 `wx.getRecorderManager`（也没有完整 WebAudio），只能走「跟谱演示（不评分）」。实时音准反馈、节拍器实声、钢琴采样播放**必须在微信开发者工具或真机验证**，当前全部标「待实测」。第 2 段新增的 M-A7 真机清单见 `RUNNING.md`。
5. **M-A7 音频未实测（第 2 段新增风险）**：`decodeAudioData` 能否解码随包 MP3、`AudioBufferSourceNode.playbackRate` 范围、40ms/200ms 前瞻在真机是否掉拍、退后台后引擎重建，均无实测结论；超长音符会被采样长度截断（与网页端实时播放同行为，不循环）。采样解码失败时界面如实报错，不静默改用合成音冒充采样（试听降级除外，且会显式标注）。
6. **仓库级 `docs/wechat/STATUS.md`**：已在第 3 段新增「第二轮迭代任务记录」表取代旧记录（旧表保留为历史）。本文件仍是最新事实源；真机与端到端验收结果仍待回填。
7. **外部条件缺失，均标受阻**：无生产 Supabase 项目、AppID、备案域名、正式提审与发布权限；模型/字体静态分发地址未提供；真机（iPhone + 安卓）设备记录、稳定人声反馈延迟 ≤250ms、端到端演练均**未执行**。
8. 许可：FluidR3 的 CC BY 3.0 署名已在第 2 段履行（`miniprogram/piano/LICENSE.txt` + 关于页 + `LICENSES.md`）；`lamejs` 编入微信包涉及 LGPL 分发义务，因 MP3 导出未纳入本轮，尚未触发。**Bravura 未随包分发**（第 4 段改用矢量绘制），`LICENSES.md` 与关于页已如实标注。
9. **M-A6 混排谱面未实测（第 4 段新增风险）**：`canvas type="2d"` 与 `scroll-view` 同层叠加时 `pointer-events: none` 是否生效、`pixelRatio` 缩放后的线条清晰度、长谱滚动重绘是否闪烁/掉帧，均只有 Node 假 ctx 证据，无设备结论；清单见 `RUNNING.md`。谱号/调号/Bravura 字形缺位意味着**这不是正式制谱输出**，不可当作可导出的总谱。

---

## 8. 下一步优先级

1. ~~**P0**：修净 `practice.js` 残留并提交 M-A3~~ **已完成（第 1 段）**。
2. ~~**P0**：M-A7 节拍器 + BPM 联动 + 钢琴旋律跟唱 / 试听~~ **已完成（第 2 段）**，真机音频实测仍需回填。
3. ~~**P0**：图片识谱与 spike 模板~~ **已完成（第 3 段，范围受限）**；spike 页已交付但需你在开发者工具/真机执行并回填结果，据此决定是否重启 ONNX 路线。
4. ~~**P1**：M-A6 混排谱面~~ **已完成（第 4 段）**，91/91 单测；真机 canvas / 字体实测与谱号调号字形补仍待做（清单见 `RUNNING.md`）。
5. **P1（第 5 段）**：M-A5 声部映射页端到端联调 + M-A9 真机与端到端验收记录回填、剩余文档状态同步。
6. **P2**：请你在微信开发者工具跑 `pages/spike/` 回填 `SPIKE-RESULTS.md`，据此决定 Bravura 字体接入与端上 ONNX 完整识谱是否重启；导出 / 分享发布 / 账号绑定仍不在本轮范围。

---

## 9. 给其他 agent 的交接事项

- **先读本文件，再读 `../AGENTS.md`、`../CLAUDE.md`、`../docs/choir/CONTRACTS.md`**（数据契约 `ScoreDoc` / `ChoirMapping` / `PerformancePlan` / `PracticePackageV1`），以及 `../docs/wechat/FEATURE-MAP.md`。
- **不要重写 `vendor/` 产物**：它是 `scripts/build-wechat-vendor.mjs` 的输出，改源码后重跑脚本，产物与 manifest 一起提交。
- **不要另写「小程序简化算法」**：时间线、反复、变速、延音、拍秒换算一律走 `vendor/performance.js`；`utils/plan.js` 仅服务内置示例曲。
- **不要动网页版**：`src/`（除 `src/wechat/entries/`）、`public/`、`tests/choir/` 是上游与合唱扩展，改动需保证 `npm test` 83/83 仍绿。
- **文案一律改 `config/branding.js`**；改名还需同步 `app.json` 的 `navigationBarTitleText` 一处。
- **提交前必须复跑**：`node --test "tests/wechat/*.test.cjs"`、`npm test`、`miniprogram/` 全部 JS `node --check` 与 JSON 解析。
- **不确定的能力不要写成「已完成」**：接口存在 / 调用成功 / 功能达标三者分别记录；开发者工具与真机结果分开标注。
- **遇到平台限制**：先给最小复现，再报用户决策；不得改用网页套壳、上传人声/谱图、引入收费服务或取消功能而不经确认。
- 本文件请在每次实质性推进后更新「更新时间 + 已完成 / 进行中 / 待办 / 阻塞」四块，保持可追溯。
