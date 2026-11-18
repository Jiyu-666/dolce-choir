# 网页功能 → 微信移植对照表

盘点基准：`feat/choir-v1` @ ae708cd0（代码等同于已验证 36e3b32c）。「首版」指石榴籽练唱器本次交付范围。

## 一、合唱主流程

| 网页功能 | 微信入口 | 可复用模块 | 平台适配 | 验收用例 | 首版 |
|---|---|---|---|---|---|
| 四声部工程设置/声部映射 (T02/T03) | 维护者「制谱」流程（后续） | src/choir/mapping.ts、session.ts | 无 DOM，需 canvas/UI 重写；文件来自 wx.chooseMessageFile | 4part/2×2voice/1part2staff4voice 用例 | 否 |
| 演奏计划 PerformancePlan (T04) | 练唱页计时核心 | src/choir/performance.ts、tempos.ts、transport.ts 概念 | 用 JS 时钟 + WebAudio currentTime；无 AudioContext 离线渲染 | 90→72 BPM 全长 12s | 部分（简化内嵌计划） |
| 混排总谱排版 (T05) | 维护者版式页（后续） | src/choir/layout.ts、engrave/jianpu | 无 DOM/SVG 测量，需 canvas 量字体；Bravura 字体加载方式待验证 | 32 小节分页/缩放 | 否（首版简谱数字行） |
| MP3/MIDI 导出 (T06) | 维护者导出（后续） | src/choir/audioexport.ts、piano.ts、vendor lamejs | Worker 可用；WebAudio 解码、文件写出走 FileSystemManager；lamejs LGPL 义务见 LICENSES | 4MP3+4MIDI ZIP 第三方可开 | 否 |
| 练唱走带 (T07) | 练唱页 | transport.ts 状态机概念 | wx.createWebAudioContext 调度；后台暂停 | 预备拍/暂停恢复/循环 | 部分（起音+跟唱，无循环/预备拍配置） |
| 麦克风采集 (T08) | 练唱页录音 | pitch.ts 常数与帧状态机 | RecorderManager.onFrameRecorded PCM；实际格式/采样率待 M01a 实测登记 | 合成信号过同链验证 | 是 |
| 音准节奏统计 (T09) | 练唱反馈/总结 | comparison.ts 音分/状态/覆盖率 | 纯逻辑直接移植 | 唱准/偏高/低八度/静音/稀疏覆盖 | 是（音准覆盖；节奏起音统计列后续） |
| 移动端练唱页 (T10) | 小程序页面 | practice/standalone 交互概念 | 原生 WXML/WXSS | 360px 首屏可见首行音符 | 是 |
| 分享发布/撤销 (T11) | 分享卡片/小程序码（后续） | share-* 契约 | 启动参数 query/scene 非 URL fragment；服务端同契约 | 创建/匿名读/撤销/越权 | 否 |
| 部署 (T12) | 微信开发者工具上传/提审（后续） | — | AppID/类目/备案/隐私接口待配置 | 提审通过 | 否 |

## 二、网页其余用户功能盘点

| 网页功能 | 微信计划 | 首版 |
|---|---|---|
| MusicXML 导入 | 维护者导入（wx.chooseMessageFile） | 否 |
| 图片/PDF 识谱与校对 (OMR) | 待 M01 验证 WASM/模型加载后定方案 | 否 |
| 123/jpwabc/ABC 文本谱编辑 | 不移植（维护者制谱以 MusicXML/识谱为主） | 否 |
| 草稿保存/重开 (.dolcechoir) | 维护者工程页 | 否 |
| 试听（钢琴播放） | 练唱起音/跟琴 | 部分（起音） |
| 总谱/单声部显示缩放 | 练唱看谱 | 部分（单声部简谱） |
| PDF/PNG 谱面导出 | 维护者导出 | 否 |
| 旧 .dolce 读取 | 维护者导入兼容 | 否 |

## 三、首版删减说明（保留历史记录）

以下用户功能在小程序首版不提供，维护者仍需网页完成：识谱（图片/PDF）、制谱与声部映射、版式调整、谱面导出、四份 MP3/MIDI 导出、练习发布与撤销、工程保存重开。影响：维护者日常发布仍依赖网页 + Supabase；团员在小程序内只能使用内置示例曲。恢复路径：按 PLAN.md 里程碑 M02–M06 推进。**该段描述的是首版，第二轮迭代后的实际状态见第四节。**

## 四、2026-11-07 第二轮迭代后的实际状态（以此节为准）

| 网页功能 | 微信入口 | 可复用模块 | 平台适配 | 验收证据 / 用例 | 当前状态 |
|---|---|---|---|---|---|
| MusicXML 导入 | 选曲页「导入谱子」→ `pages/import/` | vendor `score.js`（`fromxml.ts` / `xmltree.ts`） | `wx.chooseMessageFile` 明文 XML；纯 TS 无 DOM，esbuild 编译为 CJS | `tests/wechat/songmodel.test.cjs`、`vendor.test.cjs`，satb.musicxml 夹具 | **已实现**，待开发者工具/真机验证 |
| 四声部声部映射确认 | `pages/mapping/` | vendor `performance.js`（`enumerateLanes` / `projectChoir`）+ `utils/mapping-suggest.js` | 三种结构自动建议、逐行可改、齐唱二次确认；`onLoad` 先落地渲染数据 | `tests/wechat/mapping-suggest.test.cjs`、`flow-integration.test.cjs`（8 项端到端联调，含齐唱二次确认与识谱全休止声部） | **已实现并完成端到端联调**（第 5 段修复了映射页 `branding` 未落地导致的整页白屏） |
| 演奏计划 PerformancePlan | 练唱页 | vendor `performance.js`（`compilePerformance` / `TempoClock` / `timeline`） | 不另写简化算法；导入曲全部走 vendor，内置示例曲仍用 `utils/plan.js` | `vendor.test.cjs` 对版 web 端数值；12 秒变速用例 | **已实现**（已修正首版「简化内嵌计划」问题） |
| 节拍器与 BPM | 练唱页「持续节拍器」+ 速度控件 | `src/choir/transport.ts` 语义 → `utils/metronome.js` | 40ms/200ms 前瞻、音频时钟权威、复拍子 count-in、开始即冻结计划 | `metronome.test.cjs`、`practice-page.test.cjs` | **已实现**，真机音频待实测 |
| 钢琴旋律跟唱 / 试听 | 练唱页「钢琴跟唱」+「试听这条旋律」 | `src/choir/piano.ts` → `utils/piano-schedule.js` / `piano.js` | FluidR3 裁剪 23 键进主包、`decodeAudioData` + `AudioBufferSourceNode` | `piano-schedule.test.cjs` | **已实现**，MP3 解码真机待实测 |
| 图片识谱与校对 | 选曲页「拍照 / 选图识谱」→ `pages/omr/` | `utils/omr.js`（**本轮新写**的端上零模型模板分类器） | canvas 2d `getImageData` → 二值化/投影切格/形状分类 → 校对页 → 四声部 MusicXML | `omr.test.cjs`、`omr-page.test.cjs`；65/65 单测 | **已实现（实验性，范围受限）**：仅正放清晰单行印刷体简谱；图片只在本机处理 |
| 四声部混排总谱（T05 的视图部分） | 选曲页「看四声部混排谱面」、练唱页「四声部总谱」→ `pages/scoreview/` | `utils/scorelayout.js`（比例取自 `src/mixed/layoutpass.ts` / `src/engrave/jianpustyle.ts`）、`utils/scoredata.js`、`utils/scorerender.js`、共用 `utils/notedisplay.js` | 每组 = 五线谱行 + 简谱行，S/A/T/B 四组堆叠、同拍共列；canvas 2d 矢量绘制，无 canvas 时切 WXML 文本兜底；字号改变全量重排；长谱只画可视区 ±1 屏 | `scorelayout.test.cjs`（极端加线/八度点/减时线相邻组不重叠、字号重排、可视区裁剪、导入曲四声部）、`scorerender.test.cjs`、`scoreview-page.test.cjs`、`select-page.test.cjs`；91/91 | **已实现（视图）**，真机 canvas 与字体待实测；**谱号/调号/Bravura 字形、版式编辑、PDF/PNG 导出仍未做** |
| PDF 谱子导入（受限） | 选曲页「导入谱子」选 `.pdf` → 提取页图 → `pages/omr/` 识别校对 | `utils/pdfimage.js`（**2026-11-16 第 9 段新写**：字节级解析 PDF 对象流，不依赖 xref；JPEG 原样提取，Flate 灰度/RGB/1 位灰重编码 PNG；SMask/字体对象排除） | **仅扫描/拍照版 PDF（每页内嵌位图）**；矢量谱面、加密、CCITT/JPX、CMYK/Indexed、Predictor 如实拒绝；护栏 50MB/20MB/前 30 页 | `tests/wechat/pdfimage.test.cjs`（17 项：JPEG/间接 Length/endstream 回退/灰度 8 位与 1 位/RGB/ICCBased/加密/矢量/CMYK/Predictor/魔数缺失/SMask 排除/伪 obj）、`pdf-import.test.cjs`（7 项页面流） | **已实现（受限）**，识别边界同图片识谱；真机 canvas 解码写出的 jpg/png 未实测 |
| 五线谱识别 / 复杂 OMR / 矢量 PDF | — | 网页端 OMR 约 90 个 TS 模块 + PaddleOCR ONNX | 模型+wasm 约 40MB 无法进包；`WXWebAssembly` 外部路径可行性未实测；矢量 PDF 无小程序端渲染器 | — | **受阻**，二期 |
| 谱面导出 / MP3·MIDI / 工程互开 / 分享发布撤销 / 账号绑定 | — | — | — | — | **未纳入本轮**，维持首版删减结论 |

**仍影响用户的地方**：维护者现在可以在小程序内**查看**四声部混排总谱（含导入曲与识谱曲），但**版式调整、谱面与音轨导出、日常发布与撤销**仍需回网页。团员可练内置示例曲、MusicXML 导入曲与本轮识谱导入曲。

**第 5 段补充证据**：本地静态自检 186/186（`docs/wechat/LOCAL-CHECK.md`）与模拟 wx 宿主的端到端联调 8/8（`tests/wechat/flow-integration.test.cjs`）已由 Agent 自行执行，并据此修复了映射页整页白屏与练唱页跳转空白帧。表中各行的 `NN/NN` 是**该工作段交付当时**的测试基线；当前统一基线为 `node --test "tests/wechat/*.test.cjs"` **99/99** + 静态自检 **186/186**。这些是 Node 侧静态 / 单测证据，**不替代**微信原生编译、模拟器与真机验收；设备侧结果仍为空，任何未实测的能力均不得记为「完成交付」。
