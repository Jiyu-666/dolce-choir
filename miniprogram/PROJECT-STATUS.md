# 石榴籽练唱器 · 项目目标与开发进度（交接文档）

> 本文件是 **小程序目录内的唯一交接入口**，面向需要接力协作的其他 agent。
> 只记录事实与可复核证据；未实测的能力一律标注「待实测 / 受阻」，不写成已完成。
> 更细的里程碑与验收记录见仓库级文档 `../docs/wechat/`（注意：其中 `STATUS.md` 已滞后，见第 7 节）。
>
> **更新时间：2026-11-16 22:30 (GMT+8)**（第 9 段 PDF 导入交付后更新）
> 更新依据：`git status` / `git log` / `node --test tests/wechat/*.test.cjs` / `node scripts/verify-wechat.mjs` / `npm test` / `npm run typecheck` 现场复跑。

---

## 0. 分段交付记录（按时间倒序，接手者先看这里）

### 第 9 段 · 2026-11-16 22:30 · 扫描版 PDF 导入（用户定向需求）

- **输入提交**：`0df710a8`；**输出提交**：本段提交。
- **需求来源**：用户要求「导入谱子需要支持 PDF 文件」。
- **完成内容**：
  - `utils/pdfimage.js`（新增，纯逻辑、node 可测）：按字节扫描 PDF 对象流提取内嵌页图，**不依赖 xref 表**（截断/线性化 PDF 也能解析）。支持 DCTDecode（JPEG 原样字节）与 FlateDecode 的 8 位灰度 / 8 位 RGB / 1 位灰度（解压后重编码为 PNG，stored zlib 自写、无需压缩器）；SMask/Mask 透明通道与 /ImageMask 模板位图自动排除；/ImageB 等字体对象不误判。加密 PDF、矢量谱面 PDF、CCITT/JPX/JBIG2、Indexed/CMYK、Predictor、16 位深一律**如实报错或跳过并给出原因**，不造数据。
  - vendor 新增 `inflate` 入口（`src/wechat/entries/inflate.ts` → `vendor/inflate.js` 4.4 KiB，fflate 的 `unzlibSync`；fflate 的 `inflateSync` 是裸 DEFLATE，PDF FlateDecode 是 zlib 包装，首版实现曾在此踩坑并当日修正）。score/performance 产物哈希不变。
  - 导入页接受 `.pdf`：读字节 → 提取页图 → 单页直接跳识谱页，多页列出「第 N 页图 · W×H · JPEG/PNG」供点选；护栏 50MB 文件 / 20MB 单图 / 列出前 30 页。识谱页 `onLoad` 接受 `imagePath`/`title` 参数、`onReady` 首帧渲染后自动开始解码（canvas 2d 节点就绪）。
  - **识谱链路边界不变**：PDF 只是新的图片来源，识别仍走端上零模型模板分类器（正放清晰单行印刷体简谱）+ 人工逐格校对 + 四声部 MusicXML + 映射确认，不补造旋律。
  - **许可补账**：fflate（MIT，Copyright (c) 2026 Arjun Barrett）自第 7 段起编入 `vendor/performance.js` 但未署名，本段补入 `LICENSES.md` 与关于页。
- **当前整体状态**：`node --test "tests/wechat/*.test.cjs"` **140/140**（新增 24：pdfimage 17 + pdf-import 7）；`node scripts/verify-wechat.mjs` **196 项通过、0 失败、2 警告**，主包 **约 1.14 MB**；`npm test` **83/83**；`npm run typecheck` 通过。工作树提交后干净。
- **需知悉的决策**：
  - **PDF 走识谱而非直接出谱**：PDF 是渲染产物，任何「导入 PDF」本质都是重新识别；矢量谱面（打谱软件导出）在小程序端无渲染器可解析，如实拒绝并提示改用扫描版或网页端导出 MusicXML。
  - **不引入 pdf.js**：压缩后超 1MB 且依赖 DOM/worker/canvas，需要把识谱链路整体迁分包；「提取内嵌位图」只服务识谱、够用且可全量单测。
  - 页图列表编号为**文件内图片出现顺序**，绝大多数扫描 PDF 即页序，但不保证等于真实页序（未解析页面树）。
- **未验证事项**：`writeFileSync` 写出的 jpg/png 能否被真机 canvas `createImage` 解码、大 PDF（几十 MB）在真机的内存表现、微信聊天文件里 PDF 的 `file.size` 字段口径，均属 WX-02 设备实测范围；Node 侧证据不覆盖。

### 第 8 段 · 2026-11-16 22:40 · 落地收口：工程配置、演示入口、文案收口与架构文档

- **输入提交**：`4fc5a2b4`；**输出提交**：本段提交。
- **需求来源**：用户要求「基于当前库落地为可运行、可编译、可演示的小程序，并明确页面结构、组件划分、数据流转、接口封装、配置、交互、异常处理、文件清单、验证要求与运行环境限制」。
- **完成内容**：
  - **新增 `../docs/wechat/ARCHITECTURE.md`**：原库 17 项能力的适配判定（复用 / 重写 / 收窄 / 不移植）、依赖图、10 页职责表、组件划分决策（v1 自定义组件为 0，附提取触发条件）、两条数据流与四条不变量、wx API 封装与能力探测表、配置清单、练唱状态机、15 行异常处理矩阵、文件清单、验证要求（能证明 / 不能证明）、运行环境限制、三分钟演示路径。
  - `project.config.json`：清掉脚手架残留描述；新增 5 个演示编译模式（首页 / 选曲 / 练唱·内置曲 S 声部 / 混排总谱 / 能力探测）；`packOptions.ignore` 排除 `PROJECT-STATUS.md`。**未改 `appid`（仍为 `touristappid`）**。
  - `sitemap.json`：描述由「基础模板」改为本应用。
  - `package.json`：补 `verify` / `test` 两个本地命令（分别转调仓库根的自检脚本与用例）。
  - 文案收口：`branding.js` 新增 `practice.readyHint` / `practice.leadinLabel` / `result.noRecord`；练唱页就绪态原先误用首页文案「内置示例曲，无需注册，打开即练」，现改为练习引导；「预备」与总结页空记录文案改走品牌配置。
- **当前整体状态**：`node --test "tests/wechat/*.test.cjs"` **116/116**；`node scripts/verify-wechat.mjs` **190 项通过、0 失败、2 警告**（touristappid、IDE CLI），主包 1.11 MB（打包忽略交接文档后约 1.06 MB）；`npm test` 网页原套件 83/83；`npm run typecheck` 通过。工作树提交后干净。
- **需知悉的决策**：
  - **不新增自定义组件**。页面之间没有可复用的交互单元，跨页复用的是纯逻辑（已下沉 `utils/`，如 `notedisplay.js`），抽组件只会多包一层；提取触发条件写进 ARCHITECTURE §5。若后续出现第二处真实复用再拆，不为「有组件」而拆。
  - **不钉死 `libVersion`**：`wx.createWebAudioContext` 的版本要求以官方文档核实为准，实际基础库版本由 `SPIKE-RESULTS.md` 记录。
  - 本轮未动 `vendor/`、音频/评分/排版算法与任何页面 JS 逻辑，因此无需重跑 vendor 构建。
- **未验证事项**：同第 6、7 段——**微信开发者工具原生编译与真机未测**（本机无开发者工具 CLI）；新增的 `condition` 编译模式仅按开发者工具文档格式书写，未在 IDE 中实际打开验证。

### 第 7 段 · 2026-11-16 22:05 · 导入网页端 .dolcechoir 合唱工程（用户定向需求）

- **输入提交**：`f5ca9f32`；**输出提交**：`d89ff4d8`。
- **需求来源**：维护者选定的小程序核心流程「导入简谱/五线谱 → 选声部 → 钢琴旋律 + 节拍器 + 实时跑调评价」中，导入侧从网页端识别/导出产物衔接：**只做 `.dolcechoir`**（`.mxl` 维持拒绝，PDF/PNG 属渲染产物不做机器导入——再读等于重新识别，是端上 OMR 受阻路径）。
- **完成内容**：
  - vendor 入口导出 `packChoirProject` / `unpackChoirProject` 并重建（fflate 纯 JS 随包，`performance.js` 47.3→89.2 KiB）；**polyfill 补 `crypto.subtle.digest`（仅 SHA-256，复用 `utils/sha256.js`，非 SHA-256 如实拒绝）**——小程序运行时无 Web Crypto，解包的 revision 指纹校验依赖它。
  - 导入页接受 `.dolcechoir`：字节读取 → vendor 解包（清单/revision/映射投影 fail-closed 校验与网页端同一实现）→ 绑定仍走 `confirmMapping` 同一校验。**映射已确认 → 直接进选曲（pending=false，练唱/总谱立即可用，模型 `source:'dolcechoir'`）；未确认工程 → 仍走声部映射页；损坏文件如实报错、不落库、不跳转。**
- **当前整体状态**：`node --test "tests/wechat/*.test.cjs"` **116/116**（新增 8：choirproject 5 + flow-integration 3）；`npm test` **83/83**；typecheck 通过；静态自检 **190 项通过、0 失败、2 警告**（同基线），主包 **约 1.11 MB**。
- **需知悉的决策**：工程内 `practiceDefaults`（role/speed/loop/选段等练习默认值）**本段未接入**练唱页——小程序尚未支持循环与选段，接入时机随 WX-06；`editorSource`/`original.dolce` 仅保留在解包结果中未使用。
- **未验证事项**：同第 6 段——微信原生编译与真机未测；`chooseMessageFile` 选 `.dolcechoir` 附件、`readFileSync` 无 encoding 返回 ArrayBuffer 均为文档口径，真机行为待 WX-02 覆盖。

### 第 6 段 · 2026-11-16 21:15 · WX-01 导入曲目的音乐正确性（两个缺陷修复）

- **输入提交**：`83d0910c`（WX-01 工单基线）；**输出提交**：`75a11c19`（缺陷 1）+ `c17e3695`（缺陷 2），两次主题提交。
- **缺陷 1 · 同一份 XML 改分配后声部仍播旧旋律**：`songplan.js` 的 `derivedDocOf` 缓存以 revision 为键连派生谱一起缓存，换映射后命中旧派生谱。修复为**只缓存原谱解析结果**，派生谱每次按当前映射重新 `projectChoir`。修复前后实测（satb 夹具互换 S/A）：女高 72→**69**、女低 69→**72**（修复前换分配后女高仍 72）；已生成有效派生谱后再传 revision 对不上的无效映射，修复前**不抛错**（旧缓存放行），修复后抛「声部映射无效：revision」。
- **缺陷 2 · 导入谱速度显示与实际演奏不一致**：`songmodel.js` 的 `initialBpm` 手写遍历只认 `d.tempo.bpm`（读不到 `<sound tempo>`，也不做附点换算、不区分曲中标记）。修复为复用网页端 `tempoEventsOfDoc`（vendor 入口新增导出并重建产物），只认第 1 小节第 0 拍，曲中标记不算谱首，无谱首标记才 90 假定，同位置冲突速度直接抛错不挑值。实测：谱首 sound 60 显示 **60/非假定/4 拍 4 秒**（修复前 90/假定），120 后 **2 秒**，附点四分 =80 换算 **♩=120**，曲中标记开头仍 **90 假定**、第 4 拍起 60；`buildImportedPlan` 的 `bpmDefault/bpmAssumed` 改从计划本身取（不信任 meta），练唱页 BPM 控件与调度同源，旧版错误 meta 重开即被校正并回写自愈（选曲页副标题随之恢复）。
- **当前整体状态**：`node --test "tests/wechat/*.test.cjs"` **108/108**（新增 9 项：换分配/无效映射 3、速度 6）；`npm test` **83/83**；`npm run typecheck` 通过；静态自检 **186 项通过、0 失败、2 警告**（与基线相同的 touristappid / IDE CLI），主包 **约 1.06 MB**；工作树提交后干净。
- **需知悉的决策**：vendor `performance.js` 因新增导出从 46.3 KiB 增至 47.3 KiB（manifest 已随提交更新，构建来源 commit `75a11c19`）；冲突速度的抛错语义与网页端一致（导入页按解析失败展示）。
- **未验证事项**：微信开发者工具原生编译与真机行为未测（与本段前相同，属 WX-02 范围）；本段全部证据为 Node 纯逻辑与模拟 wx 宿主。

### 第 5 段 · 2026-11-08 00:35 · M-A5 端到端联调 + 本地静态自检 + M-A9 文档收尾

- **输出提交**：`a2ed1a84`（代码 / 测试 / 脚本 / 仓库级文档）+ 紧随其后的交接文档提交；基线输入 `84173224`。
- **本段完成内容**：按用户「调用小程序开发之类的 skill 自己做」的要求，**不再把验证推给用户**，由 Agent 自行走完可自动验证的闭环：加载小程序开发 Skill → 确认已有工程（增量修改、未 scaffold、未引入云服务）→ 按 Skill 口径检测本机开发者工具 CLI → 跑静态自检与端到端联调 → 刷新 WorkBuddy 小程序预览应用卡。
  - `scripts/verify-wechat.mjs`（新增）：本地静态自检器，覆盖 JS 语法、JSON 解析、`app.json` 页面文件、WXML 标签配对、**WXML 事件绑定与页面方法对应**、WXML/JS 本地资源与 `require` 路径、**页面跳转目标是否已注册**、主包体积、许可文件与品牌文案一致性；自动生成 `docs/wechat/LOCAL-CHECK.md`。**186 项通过、0 失败、2 警告**（touristappid、未检测到 IDE CLI）。
  - `tests/wechat/flow-integration.test.cjs`（新增，8 项）：模拟一套 wx 宿主（storage / 文件系统 / 导航记录），逐个真实 `onLoad` 页面，串起「MusicXML 导入」与「识谱产物」两条完整链路到映射 → 选曲 → 练唱 → 四声部混排总谱；另覆盖 `.mxl` 拒绝、未确认声部跳转、齐唱二次确认、BPM 倍率同源、重复导入索引、所有业务页无参数打开不白屏。
  - **联调抓到并修复的真实缺陷（本段最重要的产出）**：
    1. `pages/mapping/mapping.js` 的 `onLoad` **先**调 `applyRows()`（内部读 `this.data.branding.select`）、**后** `setData({branding})`，`data.branding` 初始为 `null` → 抛 `Cannot read properties of null (reading 'select')` → **所有 MusicXML / 识谱导入曲在声部确认页整页白屏，M-A3 导入链实际不可用**。修复：首行先落地 `branding`，`applyRows` / `refreshState` / `handleConfirm` 的 branding 读取一并加空值兜底。
    2. `pages/practice/practice.js` 未确认声部的导入曲在 `redirectTo` 之前不落地 `branding`，跳转前留空白帧（与首版白屏同类）。修复：`onLoad` 首行先 `setData({ branding })`。
    3. 识谱产物里非旋律声部全是休止时，练唱页面对空谱面没有任何解释。修复：`config/branding.js` 新增 `practice.emptyRole`，练唱页在 `plan.notes` 为空时追加可见提示；**不补造旋律**。
  - 文档：`SPIKE-RESULTS.md` 新增「本地静态与端到端联调」节（与设备实测明确分表）、`LOCAL-CHECK.md` 自动生成、`RUNNING.md` / `STATUS.md` / `FEATURE-MAP.md` 同步；`docs/wechat/STATUS.md` 新增 M-A5 任务行。
- **当前整体状态**：`node --test "tests/wechat/*.test.cjs"` **99/99**（17 个测试文件，本段 +8）；静态自检 **186/186**；`npm test` 网页原套件 **83/83**（详见下条）；全部 JS / JSON / WXML 校验通过；主包 **约 1.06 MB**；工作区提交后逐文件哈希核对干净。预览应用卡已刷新，**未发布**。
- **关键变更 / 需你知悉的决策**：
  - **静态自检与端到端联调不是微信平台实测**。本机按 Skill 默认位置 `/Applications/.../cli` 与 `~/Applications/.../cli` 均**未检测到**微信开发者工具；`project.config.json` 仍是 `touristappid`。因此 WXML/WXSS 原生编译、模拟器、真机调试、录音/音频/canvas/字体/WASM 运行时能力**全部仍未执行**，设备结果表保持「未执行」。没有把 Node 结论冒充平台结论。
  - 网页端首次全量 `npm test` 出现 `tests/choir/tempo.test.ts` 一项 5s 默认超时；单独重跑该文件 9/9 通过，以 `--testTimeout=30000` 跑完整套件 83/83 通过。判定为并发编译耗时导致的偶发超时，**未修改上游测试或 vitest 配置**（本段完全没动 `src/` / `tests/choir/`）。
  - 本段只改页面渲染顺序与文案 / 校验脚本 / 测试 / 文档，**未动 vendor、时间线、评分与音频算法**，不引入 npm 依赖或云服务。
- **遗留待办**：`pages/spike/` 设备实测与 `SPIKE-RESULTS.md` 结果表回填（决定 Bravura 字体与端上 ONNX 是否重启）；M-A7 真机音频清单、M-A6 真机 canvas 清单；iPhone + 安卓真机、稳定人声反馈延迟 ≤250ms、完整端到端演练；版式编辑、谱号/调号字形、PDF/PNG 与 MP3/MIDI 导出、工程互开、分享发布撤销、账号绑定、生产 AppID/备案/提审。
- **已知问题 / 风险**：① 本段修复的是 Node 模拟宿主下可复现的白屏，真机 WXML 渲染与页面栈跳转仍需设备确认；② 静态自检是启发式检查（标签/正则），不等于微信编译器语义；③ 第 7 节其余音频、OMR、外部条件阻塞未变；④ 预览卡为应用注册与预览，不是发布，分享/试用/上传/提审需从预览面板另行操作。
- **下一步计划**：在有微信开发者工具与实体设备的环境跑 `pages/spike/`，回填 `SPIKE-RESULTS.md` 设备结果表，据此决定 Bravura / ONNX 路线；再做真机端到端演练与剩余导出/发布类二期功能。接手者无需重跑已完成的工作段。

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

## 1. 目录定位（2026-11-08 共享目录迁移）

| 项 | 值 |
|---|---|
| 小程序完整路径 | `/Users/goodluck/project/dolce-choir/miniprogram` |
| 仓库根 | `/Users/goodluck/project/dolce-choir`（公开 Fork `Jiyu-666/dolce-choir`） |
| 当前分支 | `feat/wechat-zcode` |
| 当前 HEAD | 共享目录迁移前为 `fa53d575`，使用 `git rev-parse HEAD` 取得当前提交。 |
| 微信开发者工具导入目录 | 上述 `miniprogram/` 目录（`project.config.json` 在同目录内） |
| 预览应用卡 | `/Users/goodluck/project/dolce-choir/.wbapp_CacRkEGjcTSsMMCqW7OGj2.genie`（第 5 段已刷新，**未发布**） |

### 在项目中的位置

```
dolce-choir/                     仓库根（网页版 + 小程序 + 文档 + 测试共存）
├── src/                         网页版 TypeScript 源码（事实源，勿在小程序端另写简化算法）
│   └── wechat/entries/          小程序 vendor 的 esbuild 入口（score.ts / performance.ts）
├── public/redist/               可再分发资产：Bravura 字体、FluidR3 钢琴采样、PaddleOCR 模型
├── miniprogram/                 ★ 本小程序工程（原生小程序，无构建步骤、无 npm 依赖）
├── scripts/build-wechat-vendor.mjs   网页端纯 TS → 小程序 CJS bundle 的构建脚本
├── scripts/verify-wechat.mjs        本地静态自检（生成 docs/wechat/LOCAL-CHECK.md）
├── tests/wechat/                小程序纯逻辑单测、页面生命周期与端到端联调（node --test，.cjs）
│   └── flow-integration.test.cjs    M-A5 全链路联调（模拟 wx 宿主）
├── docs/wechat/                 仓库级移植文档（PLAN / FEATURE-MAP / LICENSES / STATUS / RUNNING / SPIKE-RESULTS / LOCAL-CHECK）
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
| **M-A5 端到端联调 + 静态自检** | `tests/wechat/flow-integration.test.cjs`（8 项全链路）、`scripts/verify-wechat.mjs`（186 项静态检查）、`docs/wechat/LOCAL-CHECK.md`；**修复映射页整页白屏、练唱页跳转空白帧、纯休止声部无提示** | 第 5 段提交；99/99 |
| 交接文档 | `miniprogram/PROJECT-STATUS.md`（本文件，逐段更新） | `fc511cda` + 每段更新 |
| 文档 | `docs/wechat/` 下 PLAN / FEATURE-MAP / LICENSES / STATUS / RUNNING / SPIKE-RESULTS / LOCAL-CHECK | `3a1de442`、`2b5c39c5`；第 2/3/4/5 段持续更新 |

**测试基线（本次现场复跑，2026-11-08 00:35）**：
- `node --test "tests/wechat/*.test.cjs"` → **99 / 99 通过，0 失败**（17 个测试文件，第 5 段 +8）
- `node scripts/verify-wechat.mjs` → **186 项静态检查通过、0 失败、2 警告**；报告 `docs/wechat/LOCAL-CHECK.md`
- `npm test`（网页原 vitest 套件）→ **17 文件 / 83 测试全通过**（`--testTimeout=30000`）；首次默认 5s 曾有一项编译期超时，单独复跑 9/9 通过，未改上游
- `miniprogram/` 全部 JS `node --check`、全部 JSON 严格解析、全部 WXML 标签配对通过；主包 **约 1.06 MB**

---

## 4. 正在进行的任务

**第 1–5 段均已完成并入库，当前没有进行中的编码工作段。** 第 5 段已把 M-A5 端到端联调、本地静态自检与 M-A9 文档收尾做完；真机 / 端到端验收记录因缺设备仍为空，属于剩余待办，不写作「进行中」。

M-A5 交付摘要：模拟 wx 宿主跑通「导入 / 识谱 → 映射 → 选曲 → 练唱 → 混排总谱」两条链，并修复了此前只在真实链路里暴露的**映射页整页白屏**；静态自检 186 项覆盖页面注册、事件绑定、跳转目标、语法与包体。M-A6 摘要见第 0 节第 4 段（Bravura 字体与谱号/调号字形仍未接入）。

**当前工作区**：第 5 段按主题提交并重建索引后干净，逐文件哈希核对 0 差异。主包 **约 1.06 MB**；预览应用卡已刷新（**未发布**）。

**仍需具备设备的环境才能执行（本环境已完成所有可自动验证部分，未把验证转嫁给用户）**：微信开发者工具原生编译与 `pages/spike/` 能力探测、iPhone + 安卓真机音频/canvas/字体/WASM 实测、稳定人声反馈延迟 ≤250ms、完整端到端演练。`SPIKE-RESULTS.md` 设备结果表保持「未执行」；`WXWebAssembly.instantiate` 能否加载 `USER_DATA_PATH` 内 .wasm 仍是端上 ONNX 完整识谱的生死项，未假造结论。

---

## 5. 待办事项（按里程碑）

| # | 任务 | 状态 | 说明 |
|---|---|---|---|
| 8 | M-A3 MusicXML 导入与歌曲模型 | **已完成**（`6a2ea6f9`、`8ade9d2c`） | 代码链路完整、43/43 单测；开发者工具编译与真机仍待验证 |
| 9 | M-A5 声部映射页自动建议 + 确认 | **已完成（第 5 段，端到端联调通过）** | 三种结构规则、非连续 voice、齐唱二次确认；8 项全链路联调 8/8，并修复映射页整页白屏 |
| 10 | M-A7 节拍器 / BPM / 钢琴跟唱 | **已完成（第 2 段）** | 56/56 单测；开发者工具/真机音频实测仍待补 |
| 11 | M-A6 四声部混排自适应排版 | **已完成（第 4 段）** | 91/91 单测；真机 canvas / 字体、谱号调号字形与版式编辑仍待补 |
| 12 | M-A4 图片识谱（实验性）+ M-A1 spike 模板 | **已完成（第 3 段，范围受限）** | 零模型分类器仅支持清晰正放单行印刷体简谱；spike 页已交付但**未在任何设备执行**；完整 OMR / 端上 ONNX 仍受阻 |
| 13 | M-A9 文档许可与分主题提交 | **文档侧已完成（第 5 段）** | LICENSES / RUNNING / FEATURE-MAP / STATUS / SPIKE-RESULTS / LOCAL-CHECK 均已更新；**真机与端到端验收记录仍待回填**（需设备） |
| — | M-A8 测试 | 贯穿 | 新纯逻辑必须补 `tests/wechat/*.test.cjs`；当前 99/99 全绿，静态自检 186/186 |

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
2. 旧 WorkBuddy 工作区的索引问题已归档。共享仓库用普通 Git 提交；遇到异常先检查工作树和索引，不运行旧索引重建脚本。
3. **完整 OMR 仍受阻，但已有一条受控的真实替代路径**：仓库 OMR 几何管线是纯 TS、可 esbuild，但**数字 1–7 的值唯一来源是 PaddleOCR ONNX**（rec 20MB + det 4.5MB + 字典），`nullOcr` 产出全休止符假谱，绝不可用。第 3 段已交付自写零模型模板分类器（`utils/omr.js`）+ 校对页，覆盖清晰正放单行印刷体简谱；**它不是通用 OMR**，不处理五线谱/倾斜拍照/多声部/歌词。完整 OMR 核心（约 90 个 TS 模块）与端上 ONNX 仍为二期，取决于 `WXWebAssembly.instantiate` 能否加载 `USER_DATA_PATH` 内 .wasm（14.2MB wasm 无法进包，文档仅写包内路径）——**这是端上 ONNX 的生死项，未实测**。若需原路线，先跑 `pages/spike/` 回填 `SPIKE-RESULTS.md` 再由用户拍板，不得做假实现。
4. **预览宿主能力缺失**：WorkBuddy 预览环境没有 `wx.getRecorderManager`（也没有完整 WebAudio），只能走「跟谱演示（不评分）」。实时音准反馈、节拍器实声、钢琴采样播放**必须在微信开发者工具或真机验证**，当前全部标「待实测」。第 2 段新增的 M-A7 真机清单见 `RUNNING.md`。
5. **M-A7 音频未实测（第 2 段新增风险）**：`decodeAudioData` 能否解码随包 MP3、`AudioBufferSourceNode.playbackRate` 范围、40ms/200ms 前瞻在真机是否掉拍、退后台后引擎重建，均无实测结论；超长音符会被采样长度截断（与网页端实时播放同行为，不循环）。采样解码失败时界面如实报错，不静默改用合成音冒充采样（试听降级除外，且会显式标注）。
6. **仓库级 `docs/wechat/STATUS.md`**：已在第 3 段新增「第二轮迭代任务记录」表取代旧记录（旧表保留为历史）。本文件仍是最新事实源；真机与端到端验收结果仍待回填。
7. **外部条件缺失，均标受阻**：无生产 Supabase 项目、AppID、备案域名、正式提审与发布权限；模型/字体静态分发地址未提供；真机（iPhone + 安卓）设备记录、稳定人声反馈延迟 ≤250ms、端到端演练均**未执行**。
8. 许可：FluidR3 的 CC BY 3.0 署名已在第 2 段履行（`miniprogram/piano/LICENSE.txt` + 关于页 + `LICENSES.md`）；`lamejs` 编入微信包涉及 LGPL 分发义务，因 MP3 导出未纳入本轮，尚未触发。**Bravura 未随包分发**（第 4 段改用矢量绘制），`LICENSES.md` 与关于页已如实标注。
9. **M-A6 混排谱面未实测（第 4 段新增风险）**：`canvas type="2d"` 与 `scroll-view` 同层叠加时 `pointer-events: none` 是否生效、`pixelRatio` 缩放后的线条清晰度、长谱滚动重绘是否闪烁/掉帧，均只有 Node 假 ctx 证据，无设备结论；清单见 `RUNNING.md`。谱号/调号/Bravura 字形缺位意味着**这不是正式制谱输出**，不可当作可导出的总谱。
10. **第 5 段证据边界**：静态自检是启发式源码检查（标签/正则），端到端联调是模拟 wx 宿主，**两者都不等于微信原生编译或真机运行**；本机未检测到开发者工具 CLI，`project.config.json` 仍是 `touristappid`。第 5 段修复的白屏是 Node 宿主可复现的确定缺陷，真机页面栈跳转与 WXML 渲染仍需设备确认。
11. **网页端测试超时为环境偶发**：`tests/choir/tempo.test.ts` 的 `uses the same clock...` 在 17 文件并发编译时偶发触发 vitest 默认 5s 超时；单独复跑 9/9、`--testTimeout=30000` 全套 83/83 均通过。不要在未复现的情况下改上游用例或调高全局超时来「修绿」。

---

## 8. 下一步优先级

1. ~~**P0**：修净 `practice.js` 残留并提交 M-A3~~ **已完成（第 1 段）**。
2. ~~**P0**：M-A7 节拍器 + BPM 联动 + 钢琴旋律跟唱 / 试听~~ **已完成（第 2 段）**，真机音频实测仍需回填。
3. ~~**P0**：图片识谱与 spike 模板~~ **已完成（第 3 段，范围受限）**；spike 页已交付但需你在开发者工具/真机执行并回填结果，据此决定是否重启 ONNX 路线。
4. ~~**P1**：M-A6 混排谱面~~ **已完成（第 4 段）**，91/91 单测；真机 canvas / 字体实测与谱号调号字形补仍待做（清单见 `RUNNING.md`）。
5. ~~**P1**：M-A5 声部映射页端到端联调 + M-A9 文档收尾~~ **已完成（第 5 段）**，99/99 单测、186/186 静态自检，并修复映射页整页白屏；预览应用卡已刷新（未发布）。
6. **P2（需设备环境）**：微信开发者工具原生编译 + `pages/spike/` 实测并回填 `SPIKE-RESULTS.md` 设备结果表，据此决定 Bravura 字体接入与端上 ONNX 完整识谱是否重启；随后 M-A7 音频、M-A6 canvas 真机清单与 iPhone/安卓端到端演练。
7. **P3（二期）**：版式编辑与谱号调号、PDF/PNG 与 MP3/MIDI 导出、工程互开、分享发布撤销、账号绑定、生产 AppID/备案/提审。

---

## 9. 给其他 agent 的交接事项

- **先读本文件，再读 `../AGENTS.md`、`../CLAUDE.md`、`../docs/choir/CONTRACTS.md`**（数据契约 `ScoreDoc` / `ChoirMapping` / `PerformancePlan` / `PracticePackageV1`），以及 `../docs/wechat/FEATURE-MAP.md`。
- **不要重写 `vendor/` 产物**：它是 `scripts/build-wechat-vendor.mjs` 的输出，改源码后重跑脚本，产物与 manifest 一起提交。
- **不要另写「小程序简化算法」**：时间线、反复、变速、延音、拍秒换算一律走 `vendor/performance.js`；`utils/plan.js` 仅服务内置示例曲。
- **不要动网页版**：`src/`（除 `src/wechat/entries/`）、`public/`、`tests/choir/` 是上游与合唱扩展，改动需保证 `npm test` 83/83 仍绿。
- **文案一律改 `config/branding.js`**；改名还需同步 `app.json` 的 `navigationBarTitleText` 一处。
- **提交前必须复跑**：`node --test "tests/wechat/*.test.cjs"`、`node scripts/verify-wechat.mjs`（同时更新 `docs/wechat/LOCAL-CHECK.md`）、`npm test`、`miniprogram/` 全部 JS `node --check` 与 JSON 解析；网页端若偶发 5s 超时，按第 7 节第 11 条先单独复跑再判定。
- **不确定的能力不要写成「已完成」**：接口存在 / 调用成功 / 功能达标三者分别记录；开发者工具与真机结果分开标注。
- **遇到平台限制**：先给最小复现，再报用户决策；不得改用网页套壳、上传人声/谱图、引入收费服务或取消功能而不经确认。
- 本文件请在每次实质性推进后更新「更新时间 + 已完成 / 进行中 / 待办 / 阻塞」四块，保持可追溯。

## 2026-11-16 共享目录清理完成

唯一活动仓库为 /Users/goodluck/project/dolce-choir，开发分支 feat/wechat-zcode。旧 Codex/ZCode/WorkBuddy 副本已集中并清理，交付物在 deliverables/，必要历史与本地数据库在 Git 忽略的 .local/。99 项小程序测试、83 项网页测试、类型检查和 Git 连通性检查通过。运行入口及迁移证据见 docs/wechat/WORKSPACE.md。业务代码保持迁移输入提交 4635b202 的版本，待继续 WX-01。

**WX-01 已于 2026-11-16 完成**（输出提交 `75a11c19` + `c17e3695`，回执见第 0 节第 6 段）；小程序测试增至 108 项全绿。下一张工单为 WX-02 平台能力实测（需设备环境）。
