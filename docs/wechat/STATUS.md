# 微信小程序进度

2026-12-01 · `main` · 输入提交 `f019544f`（模拟器样式与接口兼容性清理提交）· 输出提交：`3852ddd3`（R2 扫描版五线谱识别校对）、`aea4ada1`（R3 双视图与离线 PDF 导出）、`cafc22bb`（R4 练唱衔接与变速对齐）、`80c897c5`（R6 分包集成、双语补全与端到端/对抗回归测试），及本终验状态记录提交（全程排除含本地临时 AppID 的 `miniprogram/project.config.json`）。早期历史交接记录保留于 Git 历史（提交 `0460dff1`）。

## 里程碑与功能状态

| 项目 | 状态 | 变更范围与结果 | 下一步与客观限制 |
| --- | --- | --- | --- |
| R1 模拟器修复清理提交 | 已验证 | 13 个已验证模拟器修复文件已独立提交为 `f019544f`（中文标题、无 `Co-Authored-By`、不含 `miniprogram/project.config.json`）。 | 保持 `miniprogram/project.config.json` 本地未暂存，不入库。 |
| R5 测试谱面移入与清理清单 | 已验证 | 4 份合唱/Dolce 测试文件已移入 `.gitignore` 忽略目录 `testdata/choir/`；待清理候选清单已输出供审核，未删除 `/Users/goodluck/Downloads/` 内任何文件。 | 待用户审阅清单后决定是否手工清理下载目录。 |
| R2 PDF 五线谱识别与校对 | 已实现待验证 | 提交 `3852ddd3`：保留矢量链路 `src/staffomr/song.ts::recognizeStaffDoc`；完成纯本地扫描版分包 `miniprogram/subpackages/omr/rasteromr.js`、惰性按页解码 `pdfimage.js`、源框校对页 `pages/omr/`、分部/钢琴排除 `pages/mapping/`、`omrstore` 修订失效与未解决歧义拦截；DevTools 模拟器已实测 `omr-staff.js` 通过 `wx.loadSubpackage` + `require.async('../subpackages/omr/rasteromr.js')` 完成 2 页扫描版 PDF 离线识谱且无错误。 | Node 自动化与 DevTools 模拟器已通过（原 `T2-F03-03` 与 `T2-F05-01` 已对齐解决，152/152 E2E 全部通过）；真机端相机拍照/相册真机解码仍待 T13 真机验收。 |
| R3 五线谱／混排双视图与 PDF 导出 | 已实现待验证 | 提交 `aea4ada1`：完成分包 `miniprogram/subpackages/score/{layout,pdflib}.js`（SMuFL Bravura 矢量轮廓 + `pdf-lib` + `fflate`）、跨三行以上连音线修复 `src/mixed/model.ts`、同一 `ScoreDoc` 下五线谱/混排切换、360px 窄屏重排分页与纯本地多页 PDF 导出；并将 `scorelayout.js` / `scorepdf.js` 的 `require.async` 路径对齐为静态字面量，修复 DevTools 下 PDF 导出分包加载失败问题。 | Node 自动化（含 59 小节零重叠与多页导出）与 DevTools 模拟器（Staff/Mixed Canvas 2D 实绘及 `%PDF-` 文件导出校验）已通过；真机 `wx.openDocument` / `wx.shareFileMessage` 转发体验待 T13 真机验收。 |
| R4 谱面与练唱全链衔接 | 已实现待验证 | 提交 `cafc22bb`：打通 `scoreview` ↔ `practice`（`songId` / `role` / BPM）同源 `PerformancePlan` + 分段 `TempoClock` 改速对齐，修复 `miniprogram/utils/comparison.js` 对 `plan.speed` 重复缩放的节奏容差缺陷及 `practice.js` 试听/切后台并发竞态；纯本地离线零网络请求。 | Node 自动化与 DevTools 模拟器起音/试听/跟谱走带已通过；真实麦克风 PCM 帧、WebAudio 钢琴采样解码与真机音频延迟仅在真机可测。 |
| R6 全局集成、分包体积、i18n 与许可 | 已实现待验证 | 提交 `80c897c5`：统一 `scripts/build-wechat-vendor.mjs`（主包 + `omr`/`score` 分包）、注册 `miniprogram/app.json` 分包与 `subpackages/score/index/`、`verify-wechat.mjs` 强制主包 ≤ 2 MB / 单分包 ≤ 2 MB / 总包 ≤ 30 MB、补全 9 模块 `zh`/`en` 词条与 `app.js` 语言切换、更新 `docs/wechat/LICENSES.md` 并纳入 Tier 5 30 项对抗回归与 152 项端到端测试。 | 自动化测试、静态校验与 DevTools 模拟器全链路已通过；等待真机 T13 实测后闭环。 |
| 微信开发者工具模拟器验收 | 已验证 | 使用本机微信开发者工具（基础库 `WeChatLib 3.18.2`，`wechatide-skill v0.3.11`）完成导入编译、`require.async` 分包异步加载对齐（修复 `scorelayout.js` 与 `scorepdf.js` 变量传参导致的分包加载失败）及 7 页交互走查（`select` → `import` → `omr` → `mapping` → `scoreview` → `practice` → `result`）：`scoreview` 五线谱视图（画布高度 `335`，实绘 `90,555`–`93,791` 非白像素）与混排视图（画布高度 `561`，实绘 `162,172` 非白像素）双切换正常，导出 `%PDF-` 文件（`17,098` 字节）非空有效；`get_simulator_console` 0 报错、`get_simulator_network` 0 云端/录音上传请求。 | 模拟器不能替代真实手机硬件麦克风、WebAudio 延迟与系统文档转发面板。 |
| 真机验收（iPhone / Android · T13） | 受阻 | 本机无已连接的 iPhone / Android 真机且 `miniprogram/project.config.json` 在仓库基线为 `touristappid`。静态自检、Node 单测与模拟器走查均不能替代真机实测。 | 待真机接入与真实 AppID 权限配置后按 `docs/wechat/RUNNING.md` 人工执行 T13 真机验收。 |

## 实测命令与结果（终验实测）

- `npm run typecheck`（`tsc --noEmit`）：通过（exit 0）。
- `npm test`（Vitest）：19 个测试文件、91 项测试全部通过（含新增 `tests/choir/mixed-slur.test.ts` 4 项跨三行连音线回归与 `tests/choir/tempo-alignment.test.ts` 4 项变速对齐回归）。
- `npm run build`（`tsc && vite build`）：通过（exit 0）。
- `npm test --prefix miniprogram`：230 项全部通过（0 失败、0 跳过、0 todo，含 `tests/wechat/tier5-adversarial.test.cjs` 30 项 `T5-*` 对抗回归、`tests/wechat/comparison.test.cjs` 与 `tests/wechat/flow-integration.test.cjs`）。
- `node --test "tests/wechat/e2e/*.test.cjs"`：152 项端到端测试全部通过（0 失败、0 跳过、0 todo）。
- `npm run verify --prefix miniprogram`（`node scripts/verify-wechat.mjs`）：通过（exit 0），329 项检查通过、0 失败、0 警告；主包 1.32 MB / 2 MB，`omr` 分包 0.76 MB / 2 MB，`score` 分包 0.83 MB / 2 MB，总包 2.91 MB / 30 MB，报告输出至 `docs/wechat/LOCAL-CHECK.md`。
- 实测样例结果（`tests/wechat/e2e/`）：
  - 11 页纯扫描版合唱总谱 `testdata/choir/身骑白马 SATB 总谱 武汉理工大学星光合唱团_扫描版 (1).pdf`：在纯离线环境下完成全部 11 页 `1587×2245` 位图提取、逐页 `recognizeScannedPages` 识别与源框保留、校对确认入 `ScoreDoc`，再导出多页非空谱面 PDF 并联动练唱（`T1-F03-02`、`T4-01` 通过）。
  - 59 小节 `testdata/choir/雨后轻风有香.musicxml`：在 360px 窄屏与大字号矩阵下完成五线谱／混排双视图重排、多页分页与 PDF 导出，`checkOverlaps` 报告 0 处墨迹重叠，流水线耗时 < 2000 ms（`T2-F13-04`、`T4-02` 通过）。
- 微信开发者工具模拟器走查（`WeChatLib 3.18.2` / `wechatide-skill v0.3.11`）：
  - `project_import` + `open_project_window --window-mode fullMode` + `simulator_refresh` 编译通过，无未处理异常。
  - `pages/select/select`（选曲与 S/A/T/B 选声部）、`pages/import/import`（`unsupported === false`，2 页合成扫描 PDF 解析出 `pdfPages: 2` 并展示全本五线谱入口 `.staff-all-card`）、`pages/omr/omr?mode=staff`（`wx.loadSubpackage` + `require.async('../subpackages/omr/rasteromr.js')` 完成 2 页离线识谱，`staffReady: true`、`error: ""`）、`pages/mapping/mapping`（7 轨道含 2 条自动排除钢琴轨 `P6, P7`，可滚动选择器 `.picker-mask` 开闭正常）、`pages/scoreview/scoreview?songId=demo-satb-warmup&role=S`（`fallback: false`、五线谱/混排双视图 Canvas 2D 实绘及页数/字号切换正常、离线导出 `%PDF-` 文件 `17,098` 字节）、`pages/practice/practice`（带入 `songId`/`role`/`bpm`，BPM 步进至 95、节拍器/钢琴开关、试听与起音、跟谱走带 `ready -> leadin -> ready`）、`pages/result/result`（空记录态与成绩摘要态渲染及返回选曲跳转）全部走通；`get_simulator_console`（`grep -i error`）为空，`get_simulator_network` 仅见微信基础库自带 `SdkReport`，零业务网络与录音上传请求。

## 客观限制

1. **模拟器与真机边界**：Node 22 自动化套件与微信开发者工具模拟器已覆盖全链路逻辑、Canvas 2D 排版绘制与分包异步加载；真实 iPhone / Android 硬件麦克风 PCM 帧、WebAudio MP3 采样解码、系统原生文件转发面板与真机音频延迟仍属 T13 真机验收范围（`受阻`），不得视作真机已验证。
2. **文件权限与保密**：`testdata/choir/` 仅保存在 Git 忽略目录中（`git ls-files testdata` 为空）；`/Users/goodluck/Downloads/` 未执行任何删除操作；`miniprogram/project.config.json` 保持未暂存状态，Git 索引仍为 `touristappid` 模板。

## 2026-12-04 里程碑 1 任务 A（已验证）

- 输入提交 `494bdea6ebecb842b6a102ff8f7e0d846fe4c81e`，输出为本地工作树。交付范围为 Node PDF 分流与识别、紧凑页数据、共享跨页收尾、校对和草稿映射，以及新增云端核心测试。
- 物理页索引从 0 开始。矢量和转曲探测覆盖全本，最多 15 页可选择在探测动作内识别。扫描 PDF 上限为 30 页。扫描调用将上一页 `carryOut` 和 `wantHeaderNext` 合成下一页的 `carryHint`。合并要求页索引齐备、唯一，并与编码页号一致。
- 《身骑白马》11 页分流 475.7 ms。第 1 页识别、编码和解码 15,840.2 ms，第 2 页 9,754.1 ms。第 1 页整页原始 v8 为 103,812,373 字节，紧凑 v8 为 968,555 字节，gzip 为 110,795 字节。第 2 页 gzip 为 118,583 字节。拆页并卷含草稿构建 133.0 ms，直接识别两页 19,061.1 ms。
- 双路两页 MusicXML 逐字相同（247,575 字节），识别统计、音符框和记号框相同。输出 5 个 part、每 part 20 小节、592 个 MusicXML 音符或休止事件，识别层有 657 个音符或休止对象。钢琴为 P5，含两条谱表。
- `projectChoir(doc, draftMapping, draftMapping.revision, { draftPreview: true })` 已生成四个预览声部，并保留未确认、未分配音的诊断。原谱保留所有和弦音，正式投影继续要求声部分配完整及人工确认。
- n522（Node v22.22.1）设置 `npm_config_cache=/data/projects/miniprograms/.npm-cache` 后串行验证。 `npm run typecheck` 通过（13.592 s）。 `node --test --experimental-test-isolation=none --test-concurrency=1 tests/cloud/omr-split-merge.test.mjs` 5/5 通过（46.672 s）。 `npm test -- --no-file-parallelism` 19 个文件、91/91 通过（6.843 s）。微信共享分部与 PDF 现有回归 27/27 通过。
- 云端核心已用实际扫描谱和生成的矢量、转曲及 Flate PDF 在 Node 验证。云函数部署、存储接线与微信真机验证属于后续任务。

## 2026-12-04 里程碑 1 任务 B（已验证）

- 输入提交 `494bdea6ebecb842b6a102ff8f7e0d846fe4c81e`，输出为本地工作树。新增 `scripts/build-cloud-omr.mjs`、`cloudfunctions/omr-pdf/lib/node16-shim.js` 和 `tests/cloud/omr-cloud-fn.node16.test.cjs`，更新根 `package.json` 及云函数的 `index.js`、`config.json`。云函数的 npm 依赖仍为 `wx-server-sdk ~2.6.3`。
- 构建将锁文件中同一版本的 PDF.js 6.4.299 主模块与同线程 worker 合入 CJS，保留识别类名并注入本地 WASM。Node 16.13.2 初次加载缺少 Blob，随后复现了 V8 默认序列化改变 PDF 底层缓冲区偏移和旧 V8 缺少 `transferToFixedLength` 导致矢量算子表为空。垫片保留 TypedArray 与底层缓冲区的关系，使用 MessagePort 执行有转移列表的克隆，并适配字体算子所需的缓冲区缩放转移。
- 输入 PDF 放在 `omr-tmp/<openid>/<jobId>/input.pdf`，云函数从微信上下文取 OPENID。页索引从 0 开始，每页保存为 `page-<pageIndex>.bin.gz`，下一页可直接把 `carryOut` 当作 `carryHint`。并卷根据 `pageFileIDs` 的数量确定页数，根据各文件名确定页序。结果交付后清理临时页与输入文件，`keepInput: true` 保留输入文件。结果 deflate 后的 base64 长度最多 700,000 字节时内联，超限上传原始 UTF-8 JSON 至 `omr-results/<openid>/<jobId>/result.json`。删除失败的对象 ID 通过 `cleanupPendingFileIDs` 返回，可调用 `cleanup` 重试。
- n522 的所有 npm 和 Node 命令使用 `npm_config_cache=/data/projects/miniprograms/.npm-cache`。Node v22.22.1 的 `npm run build:cloud-omr` 通过。云函数目录共 22 个文件，解压总大小 6,488,948 字节，`zip -qr - . | wc -c` 为 2,092,139 字节。PDF.js bundle 1,872,693 字节，OMR core 3,046,447 字节，WASM 目录 1,543,507 字节，入口和配置、垫片及外层许可证合计 26,301 字节。
- `/usr/bin/time` 实测，`/data/projects/miniprograms/.tmp/node-v16.13.2-linux-x64/bin/node tests/cloud/omr-cloud-fn.node16.test.cjs --require-node16` 退出 0，耗时 29.41 秒，峰值 RSS 887,608 KiB。测试从隔离的部署包加载识别代码，注入内存云存储。《身骑白马》分流得 11 页，耗时 1,289 ms。前两页分别耗时 13,814 ms 和 12,765 ms，gzip 页文件分别为 110,891 和 112,652 字节。并卷耗时 225 ms，返回 33,024 字节 base64。小程序 `unzlibSync` 解包后可读出 5 个 part、每 part 20 小节、P5 双谱表钢琴轨与 SATB 草稿，输入及两份页文件全部清理。
- Node 16 端到端还通过了矢量和转曲的探测、内联与延迟识别对比，CCITT G4 从部署目录实际加载 `jbig2.wasm`，覆盖超限 JSON 上传、清理失败重试、路径拦截和 PDF 错误码。独立临时夹具另用 `JPXDecode` 和 `JBIG2Decode` 各识别了一份合成谱表，分别读取 `openjpeg.wasm` 和 `jbig2.wasm`，各得到 12 个音符。Node 16 的 `stream/web` 和 PDF.js 的可选 canvas 启动告警仍可见。
- Node v22.22.1 串行通过同一云函数测试（22.35 秒）、`npm run typecheck`（9.72 秒）、`node --test --experimental-test-isolation=none --test-concurrency=1 tests/cloud/omr-split-merge.test.mjs`（5/5，41.19 秒）以及 `npm test -- --no-file-parallelism`（19 个文件，91/91，7.16 秒）。
- 验收范围为 n522 上的真实 Node 16/22、实际 PDF 识别和注入式存储协议。微信环境后续需验证部署、真实文件权限、上传下载与线上超时。

## 2026-12-05 里程碑 1 独立审查修复（已验证）

- 输入提交为 `494bdea6ebecb842b6a102ff8f7e0d846fe4c81e`，分支为 `main`，输出为未暂存的本地工作树。
- 云端 inspect 建立绑定 PDF 内容哈希的任务清单。并卷以原件的物理页树核对完整覆盖，取代任务 B 历史记录中按上传页文件计数的做法。合并结果打包或上传成功后才清理，缺页和上传失败均保留云端任务文件供调用方决定后续处理。小程序取消或失败时汇总已知临时文件，按清理接口的批次限制处理。
- PDF 下载限制 50 MiB，矢量和转曲探测限制 60 页，扫描限制 30 页，单页 gzip 解压限制 16 MiB，扫描拼图限制 4000 万像素。两波扫描比较包括低八度谱号见证在内的跨页状态。
- 播放回归覆盖 66→132 BPM 解码竞态、跨谱表真实延音、在途恢复时暂停。谱面回归覆盖纯钢琴草稿原谱及双谱表试听、PDF 缓存路径重读失败拦截、两首示例曲临时记号。保留微信端到端测试使用的 `docs/wechat/downloads_cleanup_list.md`。
- 本轮验收范围为 N522 的 Node 自动化。云函数测试注入存储并读取实际 PDF。微信线上部署、原生微信宿主与物理设备验收待后续执行。

本轮使用 Node v22.22.1，全部 npm 与 Node 命令均设置 `npm_config_cache=/data/projects/miniprograms/.npm-cache`。以下 10 道门禁按顺序执行，全部退出 0。

| 门禁 | 实测结果 |
| --- | --- |
| 1. `node scripts/build-wechat-vendor.mjs` | 重建示例曲目录、vendor 与两个分包。 |
| 2. `npm run build:cloud-omr` | 云函数包解压后 6,496,425 字节。 |
| 3. `npm run typecheck` | 通过。 |
| 4. `npm test -- --no-file-parallelism` | 20 个文件，93/93 项通过。 |
| 5. `npm run build` | 通过，Vite 报告大于 500 kB 的产物分块。 |
| 6. `npm test --prefix miniprogram` | 27/27 个测试文件，0 跳过。 |
| 7. `node --test --test-concurrency=1 tests/wechat/*.test.cjs tests/wechat/e2e/*.test.cjs` | 32/32 个测试文件，含 5 个端到端文件，0 跳过。 |
| 8. `node --test --experimental-test-isolation=none --test-concurrency=1 tests/cloud/omr-split-merge.test.mjs` | 7/7 项通过。拆页并卷与整曲识别的 MusicXML 逐字一致，共 247,575 字节。 |
| 9. `/data/projects/miniprograms/.tmp/node-v16.13.2-linux-x64/bin/node tests/cloud/omr-cloud-fn.node16.test.cjs --require-node16` | 真实 Node v16.13.2 通过，耗时 35.58 秒，峰值 RSS 871,404 KiB。 |
| 10. `npm run verify --prefix miniprogram` | 353 项通过，0 失败，1 项开发者工具 CLI 缺失警告。主包 1.51 MB，总包 3.10 MB。 |

- Node 16《身骑白马》11 页原件仅给 2 页产物时，有清单、清单页数偏小和缺清单均返回 `PDF_INCOMPLETE_PAGES`，测试断言零删除。从同一原件抽成合法的 2 页 PDF 后，逐页识别耗时 16,543 和 15,659 ms，gzip 为 110,891 和 112,652 字节。并卷耗时 291 ms，返回 33,024 字节 base64，产出 5 个 part、每 part 20 小节，并清理原件、两份页产物及清单。
- `git diff --check` 通过，Git 索引为空。`miniprogram/project.config.json` 和 `public/choir/demo.musicxml` 的 SHA-256 与开工前一致。

## 2026-12-05 里程碑 1 第 2 轮独立复审修复（已验证）

- 输入为 N522 的 `main`，提交 `494bdea6ebecb842b6a102ff8f7e0d846fe4c81e`。输出为本地未暂存工作树，HEAD 和 Git 索引无变化。`miniprogram/project.config.json` 与 `public/choir/demo.musicxml` 的 SHA-256 与开工前一致。
- 扫描页路径绑定完整 PDF SHA-256。有清单时先核对原件与清单，无清单时用现读原件的哈希。并卷遇到旧页返回 `PDF_STALE_PAGE`，实际混交同 `jobId` 的两份 PDF 的页产物时触发零次删除。即时矢量超限结果上传失败返回 `OMR_STORAGE_ERROR`，云存储没有新增清单。延迟矢量失败和扫描失败或取消分别验证了清单随已知临时文件进入客户端清理批次。
- 时间线先配对同拍的同谱表止端，再为余下止端匹配跨谱表显式起端。双谱表 C4 回归各在第 0 拍起音一次，延续到第 2 拍。真实跨谱表延音与独立双谱表同音用例通过。
- 含 `allowUnison` 克隆绑定的未确认少轨草稿默认显示原谱，练唱和 PDF 导出入口受限，直接进入练唱会重定向至声部确认页。单轨回归覆盖默认及显式草稿入口和确认后的齐唱投影。云端草稿映射合同继续通过拆页并卷测试。

本轮主环境为 Node v22.22.1，所有 npm 和 Node 命令均设置 `npm_config_cache=/data/projects/miniprograms/.npm-cache`。最终轮九道门禁按顺序执行，均退出 0。

| 门禁 | 实测结果 |
| --- | --- |
| 1. `node scripts/build-wechat-vendor.mjs` | 通过，重建 vendor 与两个分包。 |
| 2. `npm run build:cloud-omr` | 通过，云函数包解压后 6,497,454 字节。 |
| 3. `npm run typecheck` | 通过。 |
| 4. `npm test -- --no-file-parallelism` | 20 个文件，93/93 项通过。 |
| 5. `npm test --prefix miniprogram` | 27/27 个文件通过，0 跳过。 |
| 6. `node --test --test-concurrency=1 tests/wechat/*.test.cjs tests/wechat/e2e/*.test.cjs` | 32/32 个文件通过，含 5 个端到端文件，0 跳过。 |
| 7. `node --test --experimental-test-isolation=none --test-concurrency=1 tests/cloud/omr-split-merge.test.mjs` | 7/7 项通过。前两页拆页并卷与整曲识别的 MusicXML 逐字一致，共 247,575 字节。 |
| 8. `/data/projects/miniprograms/.tmp/node-v16.13.2-linux-x64/bin/node tests/cloud/omr-cloud-fn.node16.test.cjs --require-node16` | 真实 Node v16.13.2 通过，35.80 秒，峰值 RSS 865,152 KiB。 |
| 9. `npm run verify --prefix miniprogram` | 354 项通过，0 失败，1 项开发者工具 CLI 缺失警告。主包 1.51 MB，总包 3.10 MB。 |

- `git diff --check` 通过。本轮在本地 Node、实际 PDF 和注入存储上验收。微信线上部署与物理设备验收继续按里程碑计划执行。
