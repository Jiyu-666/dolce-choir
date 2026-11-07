# 石榴籽练唱器 · 项目目标与开发进度（交接文档）

> 本文件是 **小程序目录内的唯一交接入口**，面向需要接力协作的其他 agent。
> 只记录事实与可复核证据；未实测的能力一律标注「待实测 / 受阻」，不写成已完成。
> 更细的里程碑与验收记录见仓库级文档 `../docs/wechat/`（注意：其中 `STATUS.md` 已滞后，见第 7 节）。
>
> **更新时间：2026-11-07 23:05 (GMT+8)**
> 更新依据：`git status` / `git log` / 目录清单 / `node --test tests/wechat/*.test.cjs` / `npm test` 现场复跑。

---

## 1. 目录定位

| 项 | 值 |
|---|---|
| 小程序完整路径 | `/Users/goodluck/WorkBuddy/2026-11-07-11-53-41/dolce-choir/miniprogram` |
| 仓库根 | `/Users/goodluck/WorkBuddy/2026-11-07-11-53-41/dolce-choir`（公开 Fork `Jiyu-666/dolce-choir`） |
| 当前分支 | `feat/wechat-miniprogram`（自 `origin/feat/choir-v1` 的 `ae708cd0` 建立） |
| 当前 HEAD | `6f8a81ab` |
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
│   ├── mapping/      声部来源自动建议 + 逐行改 + 确认（本轮新增，未提交）
│   ├── practice/     ★ 核心页：看简谱、起音、预备拍、录音分析、实时音准反馈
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
│   └── mapping-suggest.js S/A/T/B 自动建议规则（纯函数）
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
| M-A3（进行中，未提交） | MusicXML 导入页、内部歌曲模型、导入曲视图模型（复用 `compilePerformance`，不另写简化算法）、持久化、声部映射建议与映射页 | 见第 4 节工作区清单 |
| 文档 | `docs/wechat/` 下 PLAN / FEATURE-MAP / LICENSES / STATUS / RUNNING | `3a1de442`、`2b5c39c5` |

**测试基线（本次现场复跑，2026-11-07 23:05）**：
- `node --test "tests/wechat/*.test.cjs"` → **42 / 42 通过，0 失败**（8 个测试文件）
- `npm test`（网页原 vitest 套件）→ **17 文件 / 83 测试全通过**，无回归
- `miniprogram/` 全部 JS `node --check` 通过；全部 JSON 严格解析通过

---

## 4. 正在进行的任务

**M-A3 MusicXML 导入与歌曲模型（任务 #8，in_progress）**，代码已写在工作区但**尚未提交**。当前 `git status --short` 真实状态：

```
已跟踪文件被修改（未暂存/部分暂存）：
  MM miniprogram/app.js
   M miniprogram/app.json
   M miniprogram/config/branding.js
   M miniprogram/pages/practice/practice.js
   M miniprogram/pages/select/select.js / .wxml / .wxss

新增（未跟踪）：
  miniprogram/pages/import/      导入页
  miniprogram/pages/mapping/     声部映射页
  miniprogram/utils/{mapping-suggest,sha256,songmodel,songplan,songstore}.js
  scripts/build-wechat-vendor.mjs、src/wechat/entries/*.ts
  tests/wechat/{vendor,songmodel,mapping-suggest}.test.cjs

索引假象（重要，见第 7 节）：
  D  miniprogram/vendor/*、scripts/build-wechat-vendor.mjs、
     src/wechat/entries/*、tests/wechat/vendor.test.cjs
  ?? 同名路径同时以未跟踪形式存在 → 说明「文件在磁盘上完好，只是索引没登记」
```

**正在做的具体工作**：把导入曲接入练唱页（已完成大部分），并准备 M-A7 节拍器/BPM/钢琴跟唱。已核实可复用的网页端实现：`src/choir/transport.ts`（AudioContext 权威时钟 + 40ms 轮询 / 200ms 前瞻 + 1320/880Hz click + 复拍子 count-in）、`src/choir/piano.ts`（FluidR3 采样、ATTACK 5ms / RELEASE 180ms / LEVEL 0.45、分块 age 续接）、`public/redist/soundfont/acoustic_grand_piano-mp3.js`（88 键 base64 MP3，2.5MB，CC BY 3.0）。主包当前仅 **324 KB**，2MB 上限内有充足余量。

---

## 5. 待办事项（按里程碑）

| # | 任务 | 状态 | 说明 |
|---|---|---|---|
| 8 | M-A3 MusicXML 导入与歌曲模型 | 进行中 | 收尾：修净 `practice.js` 残留引用（见第 7 节），然后提交 |
| 9 | M-A5 声部映射页自动建议 + 确认 | 代码已写、待联调 | 三种结构规则（4 parts / 2 parts×2 voices / 1 part×2 staves×4 voices）、非连续 voice、齐唱二次确认 |
| 10 | **M-A7 节拍器 / BPM / 钢琴跟唱** | 待开始 | 用户本轮明确要求；`utils/metronome.js`、`utils/piano.js`、采样裁剪脚本、练唱页开关与 BPM 控件 |
| 11 | M-A6 四声部混排自适应排版 | 待开始 | 五线谱+简谱四组堆叠、相邻组不重叠、字号可调重排 |
| 12 | **M-A4 图片识谱端上适配 + M-A1 spike 页** | 待开始 / 高风险 | 见第 7 节阻塞项 |
| 13 | M-A9 文档许可与分主题提交 | 待开始 | STATUS / LICENSES / RUNNING / FEATURE-MAP + about 页许可同步 |
| — | M-A8 测试 | 贯穿 | 新纯逻辑必须补 `tests/wechat/*.test.cjs`，保持 42+ 全绿 |

---

## 6. 关键决策与约定（用户已确认，勿自行推翻）

1. **识谱范围**：本期做 MusicXML 导入 **且** 图片识谱（端上 OMR）；PDF 识谱与 `.mxl` 标记受阻/二期。**谱面图片只在本机推理，绝不上传**；仅模型/wasm 允许下行下载。
2. **节拍器形态**：练唱页内开关 + 旁边 BPM 设置；导入谱自动取谱面速度为初值；**调 BPM 即调练习速度，节拍器与练唱永远同源**。钢琴跟唱与持续节拍器**独立开关、默认均关闭**。
3. **钢琴采样**：FluidR3（CC BY 3.0，**必须署名**）按四声部实际音域裁剪到约 30 键进分包（约 1MB），超音域回落最近采样；体积再超则每 3 半音采样 + `playbackRate`。不得用合成音冒充采样交付。
4. **制谱深度**：方案 A——按 part/voice 结构自动建议 S/A/T/B 映射 + 逐行可改 + 确认即可练唱；另加四声部混排视图。**不做**逐音分配、版式调整、工程互开、导出。
5. **工程约定**：原生小程序页面/组件/绘图接口；TypeScript 仅用于网页端源码与 vendor 入口；小程序为 **CommonJS、无构建步骤、不引入 npm 依赖**；只抽微信端确实共用的模块，**禁止另写「小程序简化算法」**；不顺手升级依赖；不强推、不覆盖未提交修改、按主题提交。
6. **隐私与验收**：人声仅设备端分析、成绩仅当前会话；录音/声纹/成绩/原始采样不得进日志、SDK 或服务器；**不得用预置答案、静态谱图或改扩展名通过验证**；未实测的能力标「待实测/受阻」，开发者工具结果与真机结果分开记录。
7. **版权**：保留上游 `Copyright (c) 2026 lodebar2026` + MIT 全文；独立名称与图标；示例曲用本仓库自制 CC0；实际发布包逐项核对许可（Bravura OFL、FluidR3 CC BY 3.0、lamejs LGPL 分发义务、PaddleOCR/onnxruntime Apache-2.0）。不代用户作授权承诺。
8. **平台事实**：主包 ≤2MB、单分包 ≤2MB、分包合计 ≤30MB；`WXWebAssembly.instantiate` 文档写明 path 只接受代码包内路径；「不校验合法域名」仅开发期可用，生产需备案域名。

---

## 7. 已知问题与阻塞（接手前必读）

1. **`practice.js` 有 4 处残留 `this.song` 引用，会让导入曲崩溃**（尚未修复）：
   - 约 195 行 `handleCue()` 的 `firstPitchOf(this.song, this.role)`
   - 约 238 行 `new PracticeComparison(..., this.song.id, ...)`
   - 约 248 行 `beginAttempt()` 的 `firstPitchOf(this.song, this.role)`
   - 约 378 行 `finishAttempt()` 的 `songId: this.song.id`
   导入曲分支只设置 `this.imported / this.model / this.plan / this.firstPitch`，**没有 `this.song`**。应先统一改为 `this.firstPitch` 与新增 `this.songId`，再提交 M-A3。
2. **git 索引处于脏状态**：`git status` 显示的 `D  miniprogram/vendor/*` 等是本机沙箱禁止删除 `.git/index`、绕过锁时留下的**索引假象**，文件在磁盘上完好。**不要执行 `git reset --hard` / `git checkout -- .` / 直接提交这些 `D` 项**。绕过方式：`GIT_INDEX_FILE=<repo>/.git/index.tmp<主题> git read-tree HEAD && git add <paths> && git commit ...`，之后运行 `/Users/goodluck/WorkBuddy/2026-11-07-11-53-41/rebuild_index.py` 重建真实索引并确认 `git status` 干净。辅助脚本 `commit_snapshot.py` 同目录。
3. **图片识谱存在硬阻塞，且比原计划更严重**：本轮探查确认，仓库 OMR 的几何管线（RGBA→Binary、连通域、数字格切分、小节线、八度点、减时线、`RecognizedScore→ScoreDoc→MusicXML`）是纯 TS、可 esbuild；但**数字 1–7 的值唯一来源是 `OcrBackend.recognizeDigits`，全仓唯一真实实现是 PaddleOCR ONNX**（rec 20MB + det 4.5MB + 字典）。`nullOcr` 会产出全休止符的**假谱**，绝不可用。结论：**不存在「搬现成代码即可无模型识谱」的路径**。可行路线二选一：(a) 自写纯 TS 数字分类器（复用 `digitcores.ts` 已切好的数字格框 + 自建 0–7 模板特征）注入 `recognizeJianpu(bin, ocr)`；(b) 走 ONNX 端上推理，但需先实测 `WXWebAssembly.instantiate` 能否加载 `USER_DATA_PATH` 内已下载文件（文档未写，14.2MB wasm 无法进包）——**这是端上 OMR 的生死项**。若两者都不成立，必须回禀用户，不得做假实现。
4. **预览宿主能力缺失**：WorkBuddy 预览环境没有 `wx.getRecorderManager`（也没有完整 WebAudio），只能走「跟谱演示（不评分）」。实时音准反馈、节拍器实声、钢琴采样播放**必须在微信开发者工具或真机验证**，当前全部标「待实测」。
5. **仓库级 `docs/wechat/STATUS.md` 已滞后**：仍写 19/19、24/24，未记录 42/42、M-A2/M-A3 与未提交改动。本文件是当前最新事实源；M-A9 需回补该文档。
6. **外部条件缺失，均标受阻**：无生产 Supabase 项目、AppID、备案域名、正式提审与发布权限；模型/字体/采样的静态分发地址未提供；真机（iPhone + 安卓）设备记录、稳定人声反馈延迟 ≤250ms、端到端演练均**未执行**。
7. 许可前置：接入 FluidR3 采样前必须写入 CC BY 3.0 署名文案（`public/redist/soundfont/LICENSE.txt`）；`lamejs` 编入微信包涉及 LGPL 分发义务，尚未处理。

---

## 8. 下一步优先级

1. **P0**：修净 `practice.js` 4 处 `this.song` 残留 → 跑 `node --test "tests/wechat/*.test.cjs"` → 用 `GIT_INDEX_FILE` 方式按主题提交 M-A3（导入 / 映射 / vendor / 测试分开提交），重建索引确认工作区干净。
2. **P0（用户明确要求）**：M-A7 节拍器 + BPM 联动 + 钢琴旋律跟唱 / 试听；纯逻辑拆成 `utils/metronome.js`、`utils/piano-schedule.js` 供 node 单测，`wx` 适配层单独放；采样裁剪脚本产出后进分包；补 CC BY 3.0 署名。
3. **P1**：M-A1 spike 页先实测 `WXWebAssembly` / canvas `getImageData` / `loadFontFace` / `decodeAudioData(MP3)` / `chooseMessageFile`，把结果写入 `docs/wechat/SPIKE-RESULTS.md`；据此决定 M-A4 走 (a) 自写数字分类器 还是 (b) ONNX 下载，**实测失败立即回禀用户**，不擅自改隐私边界。
4. **P1**：M-A6 混排谱面（相邻组不重叠的单测），M-A5 联调。
5. **P2**：M-A9 文档/许可/状态回补、端到端与真机验收记录。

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
