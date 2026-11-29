# Red Choir

**中文** | [English](README.en.md)

> 面向合唱团日常排练的四声部（SATB）乐谱整理、简谱＋五线谱混排、分声部钢琴伴奏导出与手机 / 微信小程序练唱工具。本地离线处理谱面与人声，不上传录音。

![Red Choir 四声部混排谱面示例：《送别》](docs/screenshot-choir.png)

<sub>由 Red Choir 实时渲染的四声部混排谱面示例（《送别》公版词曲，CC0 四声部编配）：同一份 `ScoreDoc` 驱动 S / A / T / B 四组简谱＋五线谱上下同拍对齐与歌词对位。</sub>

## 面向合唱团的核心能力

**1. 排练制谱与四声部确认（桌面 / 网页端）**
- **多格式导入与本地识谱**：支持 MusicXML、123 简谱、ABC、JP-Word（`.jpwabc`）、番茄/诗歌本文本谱、Muse（`.jcx`），以及离线识别五线谱 PDF / 扫描件与简谱图片，支持原图对照逐音校对。
- **显式 SATB 声部映射**：枚举源谱 `part / staff / voice` 并显式绑定女高（S）、女低（A）、男高（T）、男低（B）；遇到未知反复结构、同位多速度冲突或未解决的分部歧义时明确拦截并提示修正，不静默猜旋律。
- **统一演奏计划（`PerformancePlan`）**：播放、四声部音频导出与练唱判唱共用同一套反复展开与分段拍秒时钟（`TempoClock`），确保变速、附点与反复拍点一致。

**2. 混排谱面与分声部音轨导出**
- **四声部简谱＋五线谱混排**：支持独立调节五线谱尺寸（mm）、简谱字号（pt）及层间/组间距，按真实墨迹包围盒防重叠分页，导出打印友好的 **PDF / PNG**。
- **四声部独立钢琴音频**：使用本地钢琴采样离线渲染并打包四条纯单声部 **MP3 + MIDI**（ZIP 附带许可署名），方便团员下载跟练。
- **工程与练习包**：支持保存可继续编辑的合唱工程（`.dolcechoir`）与不可变团员练习包（`.dolcepractice`），并内置基于 Supabase 的可撤回匿名分享链接服务。

**3. 手机网页与微信小程序练唱**
- **轻量化分声部跟唱**：选定声部后提供起音 → 预备拍走带、钢琴旋律与节拍器独立开关、BPM 调速与小节循环；关闭音准反馈时亦可纯跟谱练唱。
- **本机实时音准参考（试用）**：麦克风音频全程在设备端完成基频检测与音分对比，区分覆盖率与正确率，不保存、不上传录音或练习成绩。
- **微信小程序工程**：位于 `miniprogram/`，复用同一套 TypeScript 乐谱与演奏计划核心，详细范围与进度见 [微信小程序开发入口](docs/wechat/README.md)。

## 四声部合唱谱例（123 格式）

123 是本工具内置的纯文本简谱格式（ABC 方言），支持直接手写或从 MusicXML / 识谱结果互转。以下公版《送别》四声部片段可直接粘贴到 Red Choir 编辑器中实时排成简谱、五线谱或四声部混排并试听：

```text
X:1
T:送别（四声部合唱节选）
T:Farewell (SATB Excerpt)
C:词：李叔同 · 曲：J. P. Ordway（公有领域）
C:四声部编配：Red Choir（CC0）
K:1=D
M:4/4
Q:1/4=76
%%score [1 2 3 4]
V:1 name="女高" subname="S" clef=treble
5 (3_ 5_) 1' - | 6 1' 5 - | 5 (1_ 2_) 3 (2_ 1_) | 2 - - - | $
w:长亭_外，古道边，芳草_碧连_天。
V:2 name="女低" subname="A" clef=treble
3 1 3 - | 4 4 3 - | 3 1 1 6, | 7, - - - | $
w:长亭外，古道边，芳草碧连天。
V:3 name="男高" subname="T" clef=treble-8
1' 5 1' - | 1' 6 1' - | 1' 5 5 4 | 5 - - - | $
w:长亭外，古道边，芳草碧连天。
V:4 name="男低" subname="B" clef=bass
1, 1, 1, - | 4,, 4,, 1, - | 1, 3, 1, 2, | 5,, - - - | $
w:长亭外，古道边，芳草碧连天。
V:1
5 (3_ 5_) 1'. 7_ | 6 1' 5 - | 5 (2_ 3_) 4. 7,_ | 1 - - - |]
w:晚风_拂柳笛声残，夕阳_山外山。
V:2
3 1 3. 3_ | 4 4 3 - | 3 6, 2. 5,_ | 5, - - - |]
w:晚风拂柳笛声残，夕阳山外山。
V:3
1' 5 1'. 5_ | 1' 6 1' - | 1' 4 5. 4_ | 3 - - - |]
w:晚风拂柳笛声残，夕阳山外山。
V:4
1, 1, 1,. 3,_ | 4,, 4,, 1, - | 1, 2, 5,,. 5,,_ | 1, - - - |]
w:晚风拂柳笛声残，夕阳山外山。
```

完整语法规范见 [docs/格式/123格式.md](docs/格式/123格式.md)。

## 核心功能模块

| 模块 | 路径 | 职责 |
| --- | --- | --- |
| 合唱网页端与练唱 | `src/choir/`、`public/choir/` | SATB 声部映射、统一演奏计划、钢琴 MP3/MIDI 导出、手机练唱与音准对比 |
| 微信小程序 | `miniprogram/`、`src/wechat/` | 原生小程序页面与适配层，通过 `scripts/build-wechat-vendor.mjs` 复用共享 TS 核心 |
| 乐谱模型与演奏时钟 | `src/model/`、`src/score/` | `ScoreDoc` 统一模型、MusicXML 读写、反复展开与分段拍秒时钟 `TempoClock` |
| 识谱引擎（OMR） | `src/staffomr/`、`src/outlineomr/`、`src/rasteromr/`、`src/omr/`、`src/omrkit/` | 五线谱矢量/转曲/位图 PDF 识别与简谱图像识别 |
| 排版与混排渲染 | `src/mixed/`、`src/layout/`、`src/pdflayout/`、`src/jianpu/`、`src/engrave/` | 五线谱、简谱与四声部混排布局、SVG 渲染及 PDF/PNG/PPTX 导出 |
| 编辑器与多格式解析 | `src/editor/`、`src/abcfamily/`、`src/fanqie/`、`src/jpword/`、`src/jly/`、`src/convert/` | 123 / ABC / JP-Word / 文本谱 / jianpu-ly 源码编辑与互转 |
| 分享后端 | `supabase/` | 合唱练习包匿名链接分发、权限校验与撤回服务（Edge Function + 迁移） |
| 桌面外壳与原生辅助 | `src-tauri/`、`native/`、`tools/` | Tauri 2 桌面应用封装与本地度量/OCR 辅助工具 |
| 测试与校验 | `tests/choir/`、`tests/wechat/`、`tests/browser/`、`tests/integration/`、`scripts/` | 音乐语义单测、小程序模拟宿主测试与静态自检、浏览器及分享集成测试 |

## 快速开始

需要 Node.js 22+：

```bash
# 安装依赖
npm ci

# 启动网页端开发服务（含独立手机练习路由 #/practice/demo）
npm run dev

# 类型检查、网页端单测与构建
npm run typecheck
npm test
npm run build

# 微信小程序测试与静态自检（微信开发者工具直接导入 miniprogram/ 目录）
npm test --prefix miniprogram
npm run verify --prefix miniprogram
```

若改动了共享 TypeScript 核心或内置示例谱，重新构建小程序 vendor 包：

```bash
node scripts/build-wechat-vendor.mjs
```

更多本地运行、Supabase 分享配置与开发约定见：
- 合唱网页端：[运行与部署](docs/choir/RUNNING.md) · [数据契约](docs/choir/CONTRACTS.md) · [当前进度](docs/choir/STATUS.md) · [真机待验收清单](docs/choir/DEVICE-ACCEPTANCE.md)
- 微信小程序：[总入口](docs/wechat/README.md) · [首版计划](docs/wechat/PLAN.md) · [架构说明](docs/wechat/ARCHITECTURE.md) · [当前进度](docs/wechat/STATUS.md) · [运行与校验](docs/wechat/RUNNING.md)
- 底层引擎与架构：[docs/架构.md](docs/架构.md) · [docs/模块/](docs/模块/)

## 当前状态与边界

- **网页端合唱工具**：SATB 映射、混排 PDF/PNG、四声部钢琴 MP3/MIDI、360px 手机练习界面与本地 Supabase 分享全链路已通过自动化测试；正式云端分享配置、实体手机音频/后台行为及人声准确率仍待真机验收（见 [STATUS.md](docs/choir/STATUS.md)）。
- **微信小程序**：已打通共享演奏计划、MusicXML / `.dolcechoir` / 扫描简谱 PDF 导入、四声部预览与练唱链路；五线谱矢量 PDF 识别校对、高保真谱面导出及微信真机实测正在推进中（见 [docs/wechat/STATUS.md](docs/wechat/STATUS.md)）。

## 开源致谢与许可

本项目以 **MIT License** 开源（完整文本见 [LICENSE](LICENSE)），基于开源项目 **[悦谱 Dolce](https://github.com/lodebar2026/dolce)**（MIT License，Copyright (c) 2026 lodebar2026）二次开发，特此致谢原作者及以下上游开源项目与资源：

- **[Dolce](https://github.com/lodebar2026/dolce)**（MIT）—— 乐谱模型、123 / 多格式解析、离线 OMR 与五线谱/简谱排版引擎底座
- **[Bravura / SMuFL](https://github.com/steinbergmedia/bravura)**（Steinberg，SIL OFL 1.1）—— 音乐字体与字形元数据（不适用 MIT，详见 [LICENSE](LICENSE)）
- **FluidR3 GM 钢琴采样**（Frank Wen / midi-js-soundfonts，CC BY 3.0）—— 离线钢琴伴奏与试听采样
- **[Pitchy](https://github.com/ianprime0509/pitchy)**（0BSD）—— MPM 基频检测算法
- **[lamejs](https://github.com/zhuker/lamejs)**（LGPL-3.0）—— 网页端本地 MP3 编码 Worker
- **[fflate](https://github.com/101arrowz/fflate)**（MIT）、**[PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR)**（Apache-2.0）、**[onnxruntime-web](https://github.com/microsoft/onnxruntime)**、**[pdf.js](https://mozilla.github.io/pdf.js/)**、**[CodeMirror 6](https://codemirror.net/)**、**[Tauri 2](https://tauri.app/)**、**[Vite](https://vite.dev/)**、**[TypeScript](https://www.typescriptlang.org/)**

详细第三方依赖与小程序分发许可清单见 [docs/choir/DEPENDENCIES.md](docs/choir/DEPENDENCIES.md) 与 [docs/wechat/LICENSES.md](docs/wechat/LICENSES.md)。
