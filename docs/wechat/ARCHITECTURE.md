# 石榴籽练唱器 · 小程序落地架构

> 本文件回答一件事：**Dolce Choir 这个网页库，怎么在微信小程序里跑起来、跑到什么程度、哪些没跑**。
> 事实源分工：能力边界与验收状态看 `FEATURE-MAP.md` / `STATUS.md`；怎么导入与真机清单看 `RUNNING.md`；
> 逐段交付记录与阻塞看 `../miniprogram/PROJECT-STATUS.md`。本文件只讲**结构与流转**，不重复交付日志。
>
> 最后核对：2026-11-18，`node --test "tests/wechat/*.test.cjs"` 140/140、`node scripts/verify-wechat.mjs` 196/196。

---

## 0. 落地结论（先看这段）

| 问题 | 结论 |
|---|---|
| 能不能编译 | 工程为**原生小程序、CommonJS、零 npm 运行时依赖、无构建步骤**，导入微信开发者工具即可编译。**本机未安装开发者工具，原生编译未执行**，只有静态自检与 Node 侧端到端联调证据 |
| 能不能运行 | 主流程（选曲 → 选声部 → 看谱 → 起音 → 练唱 → 总结）与导入/识谱/混排总谱链路在 Node 模拟宿主下全程跑通；真实 WXML 渲染与音频/录音运行时**待设备验证** |
| 能不能演示 | 能。开发者工具已配 5 个编译模式（首页/选曲/练唱/总谱/探测），练唱页在无录音宿主下自动进「跟谱演示（不评分）」，不会白屏 |
| 保留了多少原库功能 | 数据层（ScoreDoc、声部映射、演奏计划、速度时钟、简谱音级、工程打包）**整段复用**；排版层与 OMR 层按平台能力**重写或收窄**；编辑/导出/分享/账号**未纳入** |
| 最大的缺口 | 谱号、调号、临时记号字形（未接 Bravura）；矢量 PDF 谱面与完整 OMR（扫描版 PDF 已走「页图提取 + 模板识别」受限路径）；PDF/PNG/MP3/MIDI 导出；分享发布与账号 |

一句话：**这是一条能跑通的「团员练唱」纵向切片，不是原库的全功能移植。**

---

## 1. 原库核心能力与适配判定

判定口径：`@ae708cd0` 的 `src/`。「复用」= 原 TS 源码经 esbuild 打进 `miniprogram/vendor/`，小程序端不另写算法；
「重写」= 依赖 DOM/SVG/Web 专有 API，按同一判据另写；「不移植」= 超出首版范围或平台不可行。

| 原库能力 | 关键模块 | 依赖 | 小程序适配 | 落地方式 |
|---|---|---|---|---|
| MusicXML → ScoreDoc | `model/fromxml.ts`、`xmltree.ts` | 纯 TS | 可直接编译 | **复用** `vendor/score.js`（31.4 KB） |
| 声部枚举与 SATB 映射 | `choir/mapping.ts` | 纯 TS | 可直接编译 | **复用** `vendor/performance.js` |
| 演奏计划 / 速度时钟 / 时间线 | `choir/performance.ts`、`score/tempo.ts`、`score/timeline.ts` | 纯 TS | 需 `structuredClone`、`crypto.subtle` | **复用** + `vendor/shims/polyfill.js` 兜底 |
| 合唱工程打包 `.dolcechoir` | `choir/project.ts` | fflate | 纯 JS 可打包 | **复用**（解包时做 revision 指纹校验） |
| 简谱音级 / 唱名换算 | `model/jianpu.ts` | 纯 TS | 可直接编译 | **复用** + `utils/notedisplay.js` 薄封装 |
| 混排排版几何 | `mixed/layout.ts`、`engrave/*` | SVG DOM、Bravura 字体度量 | DOM 与字体盒不可用 | **重写** `utils/scorelayout.js`（只取 `layoutpass.ts` 间距常量与相对字号口径） |
| 谱面绘制 | SVG 渲染树 | SVG / opentype.js | 小程序无 SVG DOM | **重写** `utils/scorerender.js`（canvas 2d 矢量几何） |
| 图片识谱（OMR） | `omr/*` 约 90 个模块 | PaddleOCR ONNX 14–40 MB、canvas | 模型无法进包，`WXWebAssembly` 外部路径未实测 | **收窄重写** `utils/omr.js` 零模型模板分类器（仅正放清晰单行印刷体简谱） |
| PDF 谱子 | 网页端 pdf.js 栅格化 + OMR | pdf.js（DOM/worker/canvas） | 小程序无 PDF 渲染器 | **收窄重写** `utils/pdfimage.js`：仅提取扫描版内嵌位图（JPEG 原样 / Flate 灰度·RGB 重编码 PNG）；矢量谱面、加密、CCITT/JPX、CMYK、Predictor 如实拒绝 |
| 基频检测 | `choir/pitch.ts`（pitchy 4.1.0） | fft.js | 不引 npm | **重写** `utils/pitch.js`（内置紧凑 FFT，判据常数不变） |
| 音准/节奏统计 | `choir/comparison.ts` | 纯 TS | 可直接编译 | **移植** `utils/comparison.js`（±50 音分、覆盖率 <50% 不下结论） |
| 走带 / 节拍器 | `choir/transport.ts` | WebAudio 时钟 | `wx.createWebAudioContext` | **重写** `utils/metronome.js` + `utils/audio.js`（40ms 轮询 / 200ms 前瞻） |
| 钢琴播放 | `choir/piano.ts` + FluidR3 采样 | WebAudio 解码 | 需 `decodeAudioData` / `AudioBufferSourceNode` | **重写** `utils/piano.js` / `piano-schedule.js`，采样裁剪 23 键入包 |
| 麦克风采集 | `getUserMedia` | 浏览器 API | `RecorderManager` PCM 帧 | **重写** `utils/recorder.js` + `utils/pcm.js` |
| 文本谱编辑 / CodeMirror | `src/editor/*` | DOM 编辑器 | 无对应能力 | **不移植** |
| 导出 PDF/PNG/PPTX/MP3/MIDI | `export/*` | jsPDF、fflate、lamejs、DOM | 部分可行但未排期 | **不移植**（lamejs 的 LGPL 义务未触发） |
| 分享发布 / 账号 / 云 | `share-*`、Supabase | 服务端 | 需 AppID、备案、云环境 | **不移植** |

**判据底线**：凡时间线、反复、变速、延音、拍秒换算，一律走 `vendor/performance.js`；
`utils/plan.js` 只服务内置示例曲，**不存在第二套「小程序简化算法」**。

---

## 2. 依赖关系

### 2.1 运行时（打进小程序的）

```
app.js
 └─ vendor/shims/polyfill.js           ← 必须最先执行（structuredClone / TextEncoder / performance / crypto.subtle.digest）
      └─ utils/sha256.js                ← 纯 JS SHA-256，供 polyfill 与工程校验共用

页面层
 ├─ utils/plan.js          ── 内置示例曲：拍↔秒、首音、拍号
 ├─ utils/songplan.js      ── 导入曲：songmodel → vendor compilePerformance → 视图模型
 │    ├─ vendor/performance.js         (89.2 KB，含 projectChoir / TempoClock / packChoirProject)
 │    └─ utils/songmodel.js → vendor/score.js (30.7 KB，MusicXML → ScoreDoc)
 ├─ utils/songstore.js     ── storage / FileSystemManager 双轨持久化
 ├─ utils/audio.js         ── wx.createWebAudioContext：cue / click / 统一时钟 / 采样调度
 │    └─ utils/piano.js → utils/piano-schedule.js → piano/samples.js (742 KiB MP3 base64)
 ├─ utils/recorder.js → utils/pcm.js → utils/pitch.js → utils/comparison.js
 ├─ utils/metronome.js     ── ClickFeed 前瞻调度
 ├─ utils/scoredata.js → utils/scorelayout.js → utils/scorerender.js (canvas 2d)
 ├─ utils/notedisplay.js   ── 练唱页与总谱共用的「音符 → 简谱要素」换算
 └─ utils/pdfimage.js → vendor/inflate.js (4.4 KB，fflate unzlibSync)
                              ── 扫描版 PDF 页图提取 → 识谱校对链路
```

### 2.2 构建期（不进小程序）

| 工具 | 作用 | 产物 |
|---|---|---|
| esbuild（仓库 devDependency） | `src/wechat/entries/*.ts` → CJS | `vendor/score.js`、`vendor/performance.js`、`vendor/manifest.json` |
| `scripts/trim-soundfont.mjs` | FluidR3 88 键 → 23 键 | `piano/samples.js` + `piano/LICENSE.txt` |

产物**提交入库**，开发者工具打开即用；改 `src/` 后必须重跑并一并提交 manifest。

### 2.3 第三方许可

| 资产 | 许可 | 状态 |
|---|---|---|
| Dolce / Dolce Choir | MIT | 仓库根 LICENSE 保留版权行 |
| MPM 算法（pitchy 4.1.0） | 0BSD | 算法重写，注释署名 |
| fflate 0.8.3（编入 vendor/performance 与 vendor/inflate） | MIT | 关于页列名 + `LICENSES.md` 登记 |
| FluidR3 三角钢琴采样 | CC BY 3.0 | **已随包分发**，`piano/LICENSE.txt` + 关于页署名 |
| Bravura 字体 | SIL OFL 1.1 | **未随包分发**（当前矢量几何绘制） |
| PaddleOCR / onnxruntime | Apache-2.0 | 未启用 |
| lamejs | LGPL-3.0 | 未编入（无 MP3 导出） |

---

## 3. 适配范围与边界

**纳入（v1 已实现）**

1. 内置 CC0 示例曲四声部练唱：选声部、看简谱、听起音、预备拍、实时音准、总结。
2. MusicXML（`.musicxml` / `.xml`）导入 → 声部自动建议 → 逐行确认 → 练唱。
3. `.dolcechoir` 网页端工程导入，映射已确认则直接进选曲。
4. 图片识谱（实验性）：拍照/选图 → 端上识别 → 逐格校对 → 生成四声部 MusicXML。
5. 四声部混排总谱视图：字号可调、同拍对齐、canvas 绘制、文本兜底。
6. 节拍器（BPM 与练唱同源）、钢琴旋律跟唱 / 试听（采样不可用显式降级并标注）。
7. 扫描版 PDF 导入（受限）：提取每页内嵌位图（JPEG / Flate 灰度·RGB）→ 进识谱校对链路；矢量谱面、加密 PDF 如实拒绝并给出替代路径。

**不纳入 / 受阻**

| 项 | 原因 | 恢复条件 |
|---|---|---|
| PDF 矢量谱面 / 五线谱识别 / 复杂 OMR | pdf.js 与 OMR 核心依赖 DOM/模型，模型 + wasm 约 40 MB 无法进包；矢量 PDF 无小程序端渲染器 | spike 页实测通过并获准下载模型；扫描版 PDF 已有受限路径（页图提取 + 模板识别） |
| `.mxl` 压缩谱 | 需解压链路，未排期 | 解压库评估 |
| 谱面/音轨导出（PDF/PNG/PPTX/MP3/MIDI） | 平台能力 + 许可义务（lamejs） | 二期 |
| 版式编辑、谱号/调号字形 | Bravura 加载方式未实测 | `wx.loadFontFace` 实测通过 |
| 分享发布、账号、云端曲库 | 无 AppID / 备案 / 云环境 | 生产配置就位 |

---

## 4. 页面结构

10 个页面，全部在 `miniprogram/app.json` 注册，**无 tabBar**（单线流程，用返回栈导航）。

| # | 路由 | 职责 | 关键数据 | 失败时 |
|---|---|---|---|---|
| 1 | `pages/index/index` | 首页 | `branding` | `wx:if="{{branding}}"` 兜底 |
| 2 | `pages/select/select` | 选曲 + 选声部 + 三个入口 | `songs`、`importedSongs`（含 `pending`）、`selected*` | 存储读失败 → 导入列表置空 |
| 3 | `pages/import/import` | 选文件 → 解析 → 跳映射/选曲 | `stageText`、`errorText`、`busy` | 分环节报错，保留页面 |
| 4 | `pages/mapping/mapping` | 声部来源建议 + 逐行改 + 齐唱二次确认 | `rows`、`unisonConfirmed` | 无效映射拒绝保存 |
| 5 | `pages/practice/practice` | **核心页**：简谱、BPM、节拍器、钢琴、录音分析、实时反馈 | `phase`、`scoreRows`、`statusText`、`bpm` | 三级降级，见 §8 |
| 6 | `pages/result/result` | 覆盖率、音准正确率、问题小节、重练 | `lastPractice`（读后即清） | 无记录 → 空态 + 返回 |
| 7 | `pages/scoreview/scoreview` | 四声部混排总谱 | `fallback`、`fontSize`、`systemCount` | 无 canvas → 文本谱面 |
| 8 | `pages/omr/omr` | 拍照/选图 → 识别 → 校对 → 生成谱 | `cells`、`lowCount`、`canConfirm` | 保留原图 + 标明失败环节 |
| 9 | `pages/spike/spike` | 平台能力探测（交付工具页，非用户入口） | 能力矩阵 | 逐项标「待实测」 |
| 10 | `pages/about/about` | 来源、许可、隐私说明 | `branding.about` | 静态 |

**导航关系**：首页 → 选曲 →（练唱 | 映射 → 选曲 | 总谱）；练唱 → 总谱；练唱结束 `redirectTo` 总结；总结 → 重练/返回。
对外只暴露 5 个编译模式（首页/选曲/练唱/总谱/探测），见 `project.config.json` 的 `condition`。

---

## 5. 组件划分

**v1 的自定义组件数为 0**，`usingComponents` 全为空对象。这是刻意选择，不是遗漏：

- 页面之间没有重复的**交互单元**。练唱页的简谱条（`dot/digit/dash`）与总谱兜底视图的单元格结构不同（前者逐音高亮，后者按系统分行），映射页行、识谱校对格各只出现一次；抽成组件只会把样式与事件再包一层。
- 真正需要跨页复用的是**纯逻辑**，已经按模块下沉到 `utils/`（`notedisplay.js` 就是为此从练唱页抽出来的），这比组件复用更彻底、也更容易做 Node 单测。
- 页面里没有长列表/复杂表单，`setData` 的数据量由页面自身控制，不需要组件级隔离。

**提取触发条件**（满足任一再做）：同一交互单元出现第二处真实复用；单页 WXML 超过 200 行且出现两块可独立演化的区域；需要给第三方页面复用的能力。

**模块划分（实际的「组件」单位）**

| 层 | 模块 | 单一职责 |
|---|---|---|
| 数据装配 | `songmodel` / `songplan` / `plan` / `notedisplay` | 输入谱 → 可练唱视图模型 |
| 音乐计算 | `pitch` / `comparison` / `pcm` / `metronome` | 信号 → 判定 / 节拍 |
| 播放 | `audio` / `piano` / `piano-schedule` | 时钟、合成音、采样调度 |
| 渲染 | `scoredata` / `scorelayout` / `scorerender` | 数据 → 版面 → 像素 |
| 平台适配 | `recorder` / `songstore` / `omr` | wx API 薄封装 + 能力探测 |
| 配置 | `branding` | 全部中文文案与品牌 |

---

## 6. 数据流转

### 6.1 两条入口，一个出口

```
A 内置示例曲
data/songs.js ──► utils/plan.js ─────────────┐
                                              ├──► PerformancePlan（同一契约）
B 导入谱                                      │        │
wx.chooseMessageFile                          │        ├──► practice：时间线 / 节拍点 / 评分同源
  └─ ArrayBuffer                              │        ├──► scoreview：四声部数据装配
      ├─ .musicxml/.xml → vendor/score.js ──► ScoreDoc
      └─ .dolcechoir   → vendor/unpackChoirProject ──► ScoreDoc + mapping + revision
                                  │
                            utils/songmodel.js（id / revision / mapping / meta）
                                  │
                            utils/songstore.js  ← storage（≤900 KB）或 USER_DATA_PATH 文件
                                  │
                            vendor/projectChoir（按当前 mapping 重新投影）
                                  │
                            vendor/compilePerformance ──► PerformancePlan
```

**关键不变量**

1. **一份 ScoreDoc**：SATB 派生谱永远由 `projectChoir` 从原谱 + 当前映射现算，**只缓存原谱解析结果**。换映射必须换旋律（WX-01 缺陷 1 的根因就是缓存了派生谱）。
2. **一份计划**：练唱、节拍器、钢琴、评分、总谱共用同一份 `PerformancePlan`；改 BPM 就是整体重建，不存在「界面 90、调度 72」。
3. **frozen plan**：点「开始练唱」即冻结本次计划，练习中设置控件禁用，避免新旧数据混入。
4. **成绩只活在内存**：`app.globalData.lastPractice` 读一次即清，落盘一律不做。

### 6.2 导入曲的映射与校验

`mapping` 不是可选项：未确认的导入曲在选曲页标「待确认声部」，练唱页/总谱页会 `redirectTo` 映射页，**不会静默按最高音当旋律**。
映射保存前校验 `revision` 与谱面一致；`.dolcechoir` 解包按 fail-closed 处理（清单/revision/投影任一不合即拒绝）。

### 6.3 图片识谱链路

```
wx.chooseMedia → canvas 2d getImageData → utils/omr.js（灰度→Otsu→投影切行切格→模板分类）
  → 校对页（点数字循环 0–7 / 上下八度点 / 减时线 / 删格）
  → buildMusicXml（旋律放所选声部，其余整小节休止）
  → songFromMusicXml → putSong → 映射页
```

不补造旋律、不自动定稿：低置信格必须人工确认，生成前给出「还有 N 处待确认」。

---

## 7. 接口封装（wx API 适配层）

原则：页面不直接碰能力接口，全部经 `utils/` 薄封装，封装层同时负责**能力探测**与**错误语义化**。

| wx 能力 | 封装位置 | 探测方式 | 缺失时语义 |
|---|---|---|---|
| `createWebAudioContext` | `utils/audio.js` | try/catch + 方法存在性 | `available=false`，起音/节拍按钮禁用，看谱照常 |
| `getRecorderManager` / `authorize` | `utils/recorder.js` | `hasRecorder()` | 抛 `RECORDER_UNAVAILABLE` → 降级「跟谱演示（不评分）」 |
| `decodeAudioData` / `AudioBufferSourceNode` | `utils/piano.js` | `supported()` | 关闭跟唱并提示；试听降级合成音且标注「非钢琴音色」 |
| `getFileSystemManager` | `utils/songstore.js`、`import` | 大谱才走文件 | 写入失败原样抛出，由页面提示，不静默丢谱 |
| `set/get/removeStorageSync` | `utils/songstore.js` | — | 读失败返回空，写失败抛出 |
| `chooseMessageFile` | `pages/import` | 方法存在性 | 显示「当前环境不支持选择聊天文件」 |
| `chooseMedia` | `pages/omr` | 方法存在性 | 同上，保留页面 |
| `createSelectorQuery().fields({node:true})` | `pages/scoreview` | 回调空值判断 | 切文本谱面 |
| `getWindowInfo` / `getSystemInfoSync` | `scoreview`、`omr` | 双路径回退 | 用 360×720 缺省值 |
| `setNavigationBarTitle` | `practice`、`scoreview` | try/catch | 沿用 `app.json` 标题 |
| `openSetting` | `practice` | 方法存在性 | 仅提示，不崩 |
| `navigateTo` / `redirectTo` | 各页 | — | 目标页全部在 `app.json` 注册（自检项） |

**没有封装的**：`wx.request`、`wx.login`、`wx.cloud.*` —— v1 全程无网络、无账号、无云开发。
`wx.setClipboardData` 仅用于探测页导出结果。

---

## 8. 必要配置

| 文件 | 关键项 | 说明 |
|---|---|---|
| `app.json` | 10 个页面、`window`、`permission.scope.record`、`lazyCodeLoading: requiredComponents` | 录音用途说明与关于页隐私声明必须一致 |
| `project.config.json` | `appid: touristappid`、`miniprogramRoot: ./`、`packOptions.ignore`（`.workbuddy`、`PROJECT-STATUS.md`）、`condition` 5 个编译模式 | **游客模式无法上传提审**，换正式 AppID 只改这一处 |
| 各页 `*.json` | 标题 + 空 `usingComponents` | 页面标题与 `branding` 重复时以运行时 `setNavigationBarTitle` 为准 |
| `sitemap.json` | 全允许 | — |
| `miniprogram/package.json` | `type: commonjs`、`verify` / `test` 脚本 | 仅声明作用域与本地命令，不参与打包 |
| `vendor/manifest.json` | 产物字节 + sha256 + 来源 commit | 重建后必须一并提交 |

**基础库**：代码用到 `wx.createWebAudioContext`，按官方文档该接口自 2.19.0 起提供（**具体版本以官方文档核实**）；
`project.config.json` 未钉死 `libVersion`，由开发者工具选择并记录到 `SPIKE-RESULTS.md`。

---

## 9. 核心交互

### 9.1 练唱页状态机

```
ready ──handleStart──► leadin（起音 0.6s → 停 0.3s → 预备拍 N 拍）
  │                        │ 计划时间到 0
  │                        ▼
  │                     practicing ──结束/时长到──► 有分析数据 → redirectTo 总结
  │                        │                        无数据 → 回 ready（不产空总结）
  │                        └─handleStop──► 同上
  ├─权限拒绝──► denied（引导 openSetting）
  └─无录音接口──► demo（跟谱演示，不采集、不评分、不出总结）
```

时钟权威：`engine.now()`（WebAudio `currentTime`，缺失时降级墙钟）；录音帧按采样序号换算到计划时间线，**不用回调到达时间推拍位**。
节拍器与钢琴各自前瞻喂送（`feedAudio` 40ms 一轮，200ms 视野），互不阻塞。

### 9.2 其他关键交互

| 场景 | 交互约定 |
|---|---|
| BPM 调整 | ±5 / 直接输入，夹在 40–208；改即 `rebuildPlan`，谱面、节拍、评分同时变 |
| 视觉反馈 | 音分表指针 `0–100` 居中 50；颜色只用「准/偏高/偏低」三态，不显示伪精确分数 |
| 总谱滚动 | `scroll-view` 只提供滚动量，canvas 覆盖视口按 `-scrollTop` 平移，仅绘可视区 ±1 屏 |
| 字号 | 20–48 步进 4，**每次从数据全量重排**（不做局部缩放，避免列宽错位） |
| 识谱校对 | 点数字循环 0–7；上/下点与减时线用 ± 按钮；低置信格标红且必须逐处确认 |

---

## 10. 异常处理矩阵

| # | 场景 | 检测点 | 行为 | 用户可见 |
|---|---|---|---|---|
| 1 | 宿主无录音接口 | `hasRecorder()` | 进演示模式，不采集 | 「当前环境不支持录音…」+ 按钮变「跟谱演示（不评分）」 |
| 2 | 录音权限被拒 | `authorize` reject | `phase=denied`，尝试 `openSetting` | 「需要麦克风权限才能练唱…」 |
| 3 | 无 WebAudio | `createWebAudioContext` 失败 | 起音/节拍/试听禁用，看谱可用 | 「当前环境不支持音频播放…」 |
| 4 | MP3 采样解码失败 | `piano.prepare` 抛错 | 关闭跟唱，练唱继续 | 「钢琴采样加载失败，本次已关闭跟唱」 |
| 5 | 谱面解析失败 | vendor 抛错 | 不落库、不跳转，停在导入页 | 「解析失败：<原因>」 |
| 6 | `.mxl` 压缩谱 | 后缀判断 | 明确拒绝 | 「.mxl 是压缩格式…请先解压」 |
| 7 | `.dolcechoir` 校验不过 | 清单/revision/投影校验 | fail-closed 拒绝 | 「合唱工程无法打开」 |
| 8 | 导入曲未确认映射 | `model.mapping` 为空 | 跳映射页 | 选曲页标「待确认声部」 |
| 9 | 该声部全是休止 | `plan.notes.length === 0` | **不补造旋律**，提示换声部 | 练唱页空谱提示 |
| 10 | 存储容量不足 | `putSong` 抛错 | 不静默丢弃 | 导入页错误文案 |
| 11 | 无 canvas 2d | 节点/上下文为空 | 切 WXML 文本谱面 | 「已切换为文本谱面（内容不缺失）」 |
| 12 | 版面重叠 | `checkOverlaps` | 不渲染错位谱 | 「版面校验发现重叠，请调整字号」 |
| 13 | 页面被无参打开 | 默认值 | 内置曲 + S 声部 | 正常渲染，不白屏 |
| 14 | 系统音频中断 | `onInterruptionBegin` | 停录、停播、回 ready | 回到就绪态，可重开 |
| 15 | 退后台 / 跳设置 | `onHide` | 释放引擎与录音，丢弃成绩 | 回来重建引擎 |

**贯穿原则**：能力缺失如实说明并降级，**不静默失败、不伪造成功、不补造音乐**；`branding` 永远在 `onLoad` 第一行落地，任何提前 `redirectTo` 都不能留下空白帧（这个缺陷在首版与 M-A5 各出现过一次）。

---

## 11. 文件清单

### 11.1 本轮（落地收口）新增与修改

| 文件 | 变更 | 原因 |
|---|---|---|
| `docs/wechat/ARCHITECTURE.md` | **新增** | 本文件：落地结构、流转、边界与验证口径 |
| `miniprogram/project.config.json` | 改 | 去掉脚手架残留描述；补 5 个演示编译模式；包体忽略内部交接文档（省约 50 KB） |
| `miniprogram/sitemap.json` | 改 | 站点地图描述仍写「基础模板」 |
| `miniprogram/package.json` | 改 | 补 `verify` / `test` 两个本地命令入口 |
| `miniprogram/config/branding.js` | 改 | 新增 `practice.readyHint` / `practice.leadinLabel` / `result.noRecord` |
| `miniprogram/pages/practice/practice.wxml` | 改 | 「预备」与就绪提示改走品牌文案（原就绪态误用首页文案） |
| `miniprogram/pages/result/result.wxml` | 改 | 空记录文案改走品牌文案 |
| `miniprogram/PROJECT-STATUS.md` | 改 | 第 8 段交付记录 |

本轮**未改**：`vendor/`（无 `src/` 变更，不需要重建）、音频/评分/排版算法、任何页面 JS 逻辑。

### 11.2 工程全量结构（既有）

```
miniprogram/                     1.11 MB 主包（上限 2 MB）
├── app.js / app.json / app.wxss          入口、注册、全局样式
├── project.config.json / sitemap.json    工程与索引配置
├── config/branding.js                    ★ 全部文案与品牌
├── data/songs.js                         内置 CC0 示例曲
├── pages/                                10 页（见 §4）
├── utils/                                20 个模块（见 §5）
├── vendor/                               esbuild 产物 + polyfill + manifest
├── piano/                                samples.js（742 KiB）+ LICENSE.txt
└── PROJECT-STATUS.md                     交接文档（已排除出包体）
```

---

## 12. 基础验证要求

### 12.1 每次改动必跑（本机可自动执行）

```bash
node --test "tests/wechat/*.test.cjs"     # 期望 116/116
node scripts/verify-wechat.mjs            # 期望 190 通过 / 0 失败 / 2 警告，刷新 LOCAL-CHECK.md
npm test                                  # 网页原套件 83/83，确认未破坏上游
```

| 手段 | 覆盖 | 证明什么 | **不能**证明什么 |
|---|---|---|---|
| Node 单测（18 个文件 / 116 项） | MPM 对版、拍秒积分、音准判定、PCM 分块、节拍器前瞻、钢琴包络、版面不重叠、canvas 假 ctx、识谱分类、页面生命周期、工程解包 | 算法与数据契约正确 | 微信运行时行为 |
| 模拟 wx 宿主端到端（`flow-integration`，8 项） | 导入/识谱 → 映射 → 选曲 → 练唱 → 总谱两条全链路 | 页面栈与数据流真的接上了 | WXML 渲染、真实录音/音频 |
| 静态自检（190 项） | JS 语法、JSON 解析、页面文件齐备、WXML 标签配对、事件绑定与方法对应、本地资源与 `require` 路径、跳转目标注册、包体、许可与文案 | 工程结构自洽、不会因缺文件/错别字编译失败 | 微信编译器语义、WXSS 兼容性 |
| `npm test` + `npm run typecheck` | 网页端未被破坏 | 上游可继续用 | 小程序侧无类型检查（CJS 无 TS） |

### 12.2 必须上设备才能算通过（当前全部为空）

见 `RUNNING.md` 与 `SPIKE-RESULTS.md`：微信原生编译、模拟器走查、录音帧格式与真实采样率、
`decodeAudioData` 解码随包 MP3、`AudioBufferSourceNode.playbackRate` 范围、canvas 2d 同层渲染与滚动、
`wx.loadFontFace` 对 SMuFL 码点、iPhone/安卓各一台的端到端演练、稳定人声反馈延迟 ≤250 ms。

**验收口径**：接口存在 / 调用成功 / 功能达标三者分开记录；开发者工具结果与真机结果分开记录。

---

## 13. 运行环境限制

| 限制 | 具体值 / 现状 | 影响 |
|---|---|---|
| 基础库 | 需支持 `wx.createWebAudioContext`（按文档 2.19.0+，以官方为准） | 低版本无音频，自动降级看谱 |
| 主包体积 | 1.11 MB / 2 MB（自检口径，含已排除出包的交接文档；实际打包约 1.06 MB，其中 742 KiB 是钢琴采样） | 采样再扩容需迁分包 |
| AppID | `touristappid` 游客模式 | **不能上传、不能提审**；部分接口受限 |
| 网络与云 | 全程零网络、零云开发、零登录 | 分享发布、账号、云曲库均不可用 |
| 录音格式 | 按 PCM 16 kHz 单声道请求，实际帧格式待实测 | 若被证实为压缩音频，`recorder.js` 需改，音高链路需重验 |
| 音频后台 | 退后台即释放引擎，回来重建 | 不支持后台续播 |
| 字体 | 未加载 Bravura，矢量为绘制 | 谱号/调号/临时记号不显示，不是正式制谱输出 |
| 识谱 | 仅正放、清晰、单行、印刷体简谱 | 拍照倾斜、五线谱、多声部、歌词不支持 |
| 平台差异 | iOS/Android 录音与音频调度未实测 | 反馈延迟、音色、掉拍均无结论 |
| 隐私合规 | `scope.record` 用途声明已写；无隐私接口外的收集 | 提审前需按后台要求补隐私协议与备案 |

---

## 14. 三分钟演示路径

1. 微信开发者工具 → 导入 `miniprogram/` 目录（AppID 可先用测试号）。
2. 编译模式选 **03 练唱（内置示例曲·女高音）** → 看到简谱、BPM 90、两个默认关闭的开关。
3. 点「听起音」→ 点「开始练唱」→ 预备拍 → 实时音准反馈；允许麦克风时是真评分，不允许/无录音接口时自动进「跟谱演示（不评分）」。
4. 编译模式 **04 四声部混排总谱** → 看 S/A/T/B 四组、调字号整体重排。
5. 编译模式 **02 选曲与声部** → 「导入谱子」选一份 `.musicxml` → 声部确认 → 回到选曲 → 练唱。
6. 需要平台结论时打开 **05 平台能力探测**，复制结果回填 `SPIKE-RESULTS.md`。

---

## 15. 已知缺口（按影响排序）

1. **无设备实测**：编译、音频、录音、canvas、字体五类结论全部为空，不能对外称「已验证」。
2. **谱号/调号缺失**：总谱可读但不是可交付乐谱。
3. **完整 OMR 受阻**：端上只有模板分类器，PDF/五线谱/倾斜拍照不支持。
4. **导出与分享缺位**：维护者仍需回网页制谱、导出、发布。
5. **AppID / 备案 / 隐私协议**未就位，提审链路未打通。
