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

## 2026-12-05 里程碑 2 任务 A（已验证）

- 输入为 N522 的 `main`，提交 `135c233899efe6278eb731ca42808087b50e4683`。输出在本地未暂存工作树。两个保护文件的 Git blob 分别仍为 `213cb2cf863db1ad074bd470de6a6dd9c8e334bc`（`miniprogram/project.config.json`）和 `2711d522c3051b87fbcd44d73d03c00a0e731908`（`public/choir/demo.musicxml`）。
- 变更涉及 `src/model/jianpu.ts`、`src/mixed/{jianpuoverlay,layout,layoutpass,model,render,staffpages}.ts`、`src/wechat/entries/{layout,score}.ts`、`miniprogram/utils/scorelayout.js`、新增 `tests/choir/solfege-and-mixed-layout.test.ts`，以及微信生成物和本地静态检查报告。桌面、网页的横向留白由可选 `MixedOptions.jianpuPadParts` 控制。微信混排默认启用。过满的单个系统等比缩放，命中坐标采用相同变换。
- 《圣体颂》285 个有音高音符均有五线谱命中框，S/A/T/B 分别有 44/37/34/34 个简谱数字命中框，钢琴 136 个符头、0 个简谱音柱。《茉莉花》430 个有音高音符均有五线谱命中框，S/A/T/B 各有 67 个简谱数字命中框，钢琴 162 个符头、0 个简谱音柱。《圣体颂》F♯4 命中 MIDI 66，首调为 `3 (Mi)`，固定调为 `♯4 (♯Fa)`。两个示例的 375 × 530 pt 分页覆盖并校验了命中框边界。

375 pt 长图使用重建后的 `subpackages/score/layout.js` 实测。下表每格依次为系统数、比较的相邻音柱对数、纵向/横向碰撞数、最小横向净空（pt）。

| 曲目 | 简谱音柱数（含休止） | 首调 | 固定调 |
| --- | ---: | --- | --- |
| `demo.musicxml` | 52 | 1 / 48 / 0、0 / 12.019 | 1 / 48 / 0、0 / 12.019 |
| `ave-verum.musicxml` | 161 | 6 / 137 / 0、0 / 8.210 | 6 / 137 / 0、0 / 5.647 |
| `jasmine-flower.musicxml` | 284 | 6 / 260 / 0、0 / 5.969 | 7 / 256 / 0、0 / 3.910 |
| `testdata/choir/雨后轻风有香.musicxml` | 499 | 20 / 459 / 0、0 / 6.273 | 23 / 453 / 0、0 / 1.844 |

Node 为 v22.22.1，全部 npm 和 Node 命令使用 `npm_config_cache=/data/projects/miniprograms/.npm-cache`。以下门禁串行执行。

| 门禁 | 实测结果 |
| --- | --- |
| `node scripts/build-wechat-vendor.mjs` | 通过。主包 1,586,821 字节，score 分包 881,570 字节，其中 `layout.js` 为 344,883 字节。两个包均低于 2 MB。 |
| `npm run typecheck` | 通过。 |
| `npm test -- --no-file-parallelism` | 21 个文件、111 项通过，含原有 93 项及新增 18 项。 |
| `npm run build` | 通过。Vite 报告部分产物超过 500 kB 的提示。 |
| `npm run verify --prefix miniprogram` | 354 项通过，0 项失败，1 项开发者工具 CLI 缺失警告。 |
| `npm test --prefix miniprogram` | 27/27 个测试文件通过，0 跳过，耗时 128.36 秒。 |

自动化验收包含实际页面树的音柱包围盒检查和人为移入一处重叠的检出用例。微信开发者工具原生编译与真机运行待对应环境验收。

## 2026-12-05 里程碑 2 任务 B（已验证）

- N522 的 `main` 从 `135c233899efe6278eb731ca42808087b50e4683` 与任务 A 的工作树开始。交付在本地未暂存工作树。工程配置和示例原谱的 SHA-256 与任务开始时一致。
- 页面与排版变更涉及 `miniprogram/pages/scoreview/scoreview.{js,wxml,wxss}`、`miniprogram/config/branding.js` 和 `miniprogram/utils/{scoredata,notedisplay,songplan,scorelayout,scorerender,scorepdf,piano,audio}.js`，专项回归为 `tests/wechat/milestone2-scoreview.test.cjs`。
- 首调为缺省，含钢琴的曲目默认显示钢琴。单声部使用所选 SATB 投影，原谱按钮切回原谱全声部。画布与 PDF 共用唱名模式、焦点声部和钢琴显隐设置，旧导出入口随重排失效。简略视图使用固定调数字、八度点和独立升降号，草稿继续拦截导出、打开和转发。
- 《圣体颂》双模式均检出 0 处系统重叠和 0 处简谱重叠，含钢琴时有 285 个可点符头，钢琴占上下两行的 136 个符头及 0 个简谱数字。女高音单声部显示 44 个符头，加入钢琴后为 180 个。专项测试重新读取离线 PDF 内容流，首调显示 D 调提示及 `5 1 3`，固定调显示 `1=C [D]` 及 `6 2 4`。
- 符头与简谱命中框均可选中第 3 小节女高音 `F♯4`（MIDI 66），浮窗显示 `3 (Mi)` 和 `♯4 (♯Fa)`。Node 微信宿主验证了分页及滚动坐标、双圆角高亮、包内 MP3 钢琴采样调度、换音的 25 ms 淡出、重听，以及 `onHide` 停止已排程节点并作废在途采样请求。`onUnload` 关闭音频上下文。

使用 Node v22.22.1 和 `npm_config_cache=/data/projects/miniprograms/.npm-cache` 串行执行七项门禁。

| 门禁 | 实测结果 |
| --- | --- |
| `node scripts/build-wechat-vendor.mjs` | 通过。刷新 `miniprogram/vendor/manifest.json`、`miniprogram/subpackages/omr/manifest.json`、`miniprogram/subpackages/score/manifest.json`，重建的 JS 与任务 B 开始时哈希一致。 |
| `npm run typecheck` | 通过。 |
| `npm test -- --no-file-parallelism` | 21 个文件、111 项通过。 |
| `npm run build` | 通过，Vite 报告部分产物超过 500 kB。 |
| `npm test --prefix miniprogram` | 28/28 个测试文件通过，0 失败，0 跳过，137.97 秒。 |
| `node --test --test-concurrency=1 tests/wechat/*.test.cjs tests/wechat/e2e/*.test.cjs` | 33/33 个测试文件通过，0 失败，0 跳过，610.43 秒。 |
| `npm run verify --prefix miniprogram` | 361 项通过，0 失败，1 项 CLI 缺失警告。已刷新 `docs/wechat/LOCAL-CHECK.md`。 |

按静态门禁的计数口径，主包为 1,603,930 字节（1.53 MB），score 分包为 881,570 字节（0.84 MB），两者均小于 2,097,152 字节。OMR 分包为 795,257 字节，总包为 3,280,757 字节（3.13 MB）。

待微信开发者工具原生编译与真机验收。Node 宿主使用模拟 WebAudio 节点验证采样调度与停止，实体设备的触摸、同层浮窗和实际音频输出待验收。

## 2026-12-05 里程碑 2 独立审查修复（已验证）

- N522 的 `main` 从 `135c233899efe6278eb731ca42808087b50e4683` 及既有里程碑 2 工作树开始。输出为未暂存的本地工作树。变更覆盖共享简谱语义和混排留白、小程序谱面与离线 PDF、采样音频清理、专项回归和对应微信构建产物。
- 开工前根套件复现 10 个失败（112 通过）。专项小程序 13/13 通过。回归使用实际布局页面树、解压后的 PDF 文本流及注入的微信文件系统与音频节点。

| 审查项 | 专项回归及验收实证 |
| --- | --- |
| Blocker 1 · PDF 写盘复核 | `scorepdf.js` 在 `writeFileSync` 前同步执行 `beforeWrite`。回调返回 false 或抛错均为 0 次写盘。`scoreview.js` 重读曲目记录，并核对导出代际和四个视图字段。六种在途变更分别断言到达保存阶段、0 次写盘、无导出路径、退出导出状态。 |
| Major 1 · 跨小节延音 | C 大调两种唱名模式下，跨小节止端、新起音 F♯、F♮ 依次为无记号、♯、♮。另外核对同小节止端延续。 |
| Major 2 · 重升与重降 | 首调和固定调对 F𝄪、E𝄫 都绘制独立的 Bravura 重升、重降字形。 |
| Major 3 · 小节内属性 | D→G 与 treble-8 同拍生效，后半小节和下一小节的 F♯ 点音标签均为 `7 (Si)`，MIDI 均为 66。另验证两种唱名的度数与八度点、同小节经 backup 回到较早拍位的音符，以及去掉八度谱号时的八度差。 |
| Major 4 · 显式钢琴列表 | `pianoPartIds: []` 且关闭钢琴时，双谱表 Choir 仍保留两条谱表，两个点音目标均为人声。省略参数时仍覆盖旧的启发式分支。 |
| Major 5 · 缩放及标头留白 | Canvas 小于 6 px 的数字字号随变换缩放，绘制墨迹中心与命中框中心误差小于 1e-6 px。280 pt、F♯ 大调及 12/8 的标头检查通过 0.25 pt 净空门槛，故意移动标头后同时检出拍号与首个音柱碰撞。 |
| Major 6 · 倚音留白 | 固定调的 F𝄪5、F𝄫5、F4 倚音组在 280 / 320 / 375 / 595.28 pt 共四组检查均为 0 处重叠，且均通过 0.25 pt 净空门槛。 |
| Major 7 · 隐藏页面试听 | `onHide()` 后点击、在音频就绪等待中隐藏、在采样加载等待中隐藏，均为 0 个采样、参考音和点击音排程，`previewing` 为 false。 |
| Major 8 · 文本兜底 | 禁用 Canvas 2D 后，钢琴提示直接由 `hasPiano && showPiano` 控制，并分别验证 PDF 钢琴谱表随开关出现及消失。 |
| Minor 1 · 采样启动异常 | 注入 `start()` 异常，验证 Source、振幅 Gain 和淡出 Gain 即时断开，清除 `onended` 并保留原异常。 |
| Minor 2 · PDF 调号编码 | 禁用离屏 Canvas，从离线 PDF 内容流解压读回 `1=C [F#]` 与 `1=C [Bb]`。 |

使用 Node v22.22.1 和 `export npm_config_cache=/data/projects/miniprograms/.npm-cache`，七道门禁按顺序串行执行，均退出 0。

| 门禁 | 实测结果 | 耗时 |
| --- | --- | ---: |
| 1. `node scripts/build-wechat-vendor.mjs` | 主包 vendor 和两个分包重建成功。 | 0.32 s |
| 2. `npm run typecheck` | 通过。 | 11.23 s |
| 3. `npm test -- --no-file-parallelism` | 21 个文件、122/122 项通过，含 29 项简谱与混排专项。 | 10.16 s |
| 4. `npm run build` | 通过。Vite 报告部分压缩后分块超过 500 kB。 | 23.08 s |
| 5. `npm test --prefix miniprogram` | 28/28 个文件通过，0 失败，0 跳过。 | 141.75 s |
| 6. `node --test --test-concurrency=1 tests/wechat/*.test.cjs tests/wechat/e2e/*.test.cjs` | 33/33 个文件通过，含 5 个端到端文件，0 失败，0 跳过。 | 615.17 s |
| 7. `npm run verify --prefix miniprogram` | 361 项通过，0 失败，1 项开发者工具 CLI 缺失警告。主包 1.53 MB，score 分包 0.84 MB，OMR 分包 0.76 MB，总包 3.13 MB。 | 4.11 s |

- 默认布局对照为 9/9 完全一致。以开工前的排版 bundle 为基线，针对 `demo`、`ave-verum`、`jasmine-flower` 分别调用共享排版入口生成五线谱、单层混排、SATB 混排，九组均保持 `jianpuPadParts` 未设置。逐页记录绘制变换、矢量路径、线条与文字属性，序列化后的 SHA-256 逐组一致。
- Git HEAD 仍为输入提交，索引为空，`git diff --check` 通过。开工前后 `miniprogram/project.config.json` 的 SHA-256 均为 `4e2656c9f472e4d7ce79128fcc558dd956aa3851b354f818c256fc214c121b73`，`public/choir/demo.musicxml` 均为 `ce0c8003d08e8d70e09efb3f8c4048689b8b414aeb8036c5629dfb7a5bb8f6d9`。
- 本轮验收在 N522 的 Node 宿主完成。微信开发者工具原生编译、原生 Canvas 2D 和物理设备的触摸及音频表现仍待对应环境验收。

## 2026-12-05 里程碑 2 第 2 轮复审修复（已验证）

- N522 的 `main` 从 `135c233899efe6278eb731ca42808087b50e4683` 和既有里程碑 2 工作树开始。交付为本地未暂存工作树。
- 小节内移调。`src/model/playdoc.ts` 按 `onset` 或 `afterElements` 解析移调所在拍位，并将该拍起生效的最后一个移调延续至后续小节。`src/model/jianpu.ts` 让点音使用同样的移调生效边界。原复现中点音为 `[67, 65, 65]`，练唱计划为 `[67, 67, 67]`。修复后元素锚点和 `<backup>` 产生的显式拍位均在两条路径得到 `[67, 65, 65]`。
- 小节内换谱号和调号。`src/choir/mapping.ts` 保留属性拍位，按投影后起拍早于该拍的元素数重定位，并将所属谱号映射到第 1 谱表。`src/mixed/layout.ts` 处理 `afterElements === 0` 的显式拍位，若小节内没有后续起音则在小节末处理。排版与绘制共用小节内谱号和调号的位置及留白。女高音投影线位由 `[-6, -6, -6]` 恢复为原谱的 `[-6, 1, 1]`，四个声部均与原谱一致。同一系统页面树含 2 个 treble-8、2 个 bass 谱号和 4 个变更调号的降号。
- 3 个新增用例位于 `tests/choir/solfege-and-mixed-layout.test.ts`。初始的两条专项回归均在修复前失败，已有测试断言全部保留。

使用 Node v22.22.1，所有 npm 和 Node 命令均在 `export npm_config_cache=/data/projects/miniprograms/.npm-cache` 下运行。七项门禁按下列顺序串行执行，均退出 0。

| 门禁 | 实测结果 |
| --- | --- |
| 1. `node scripts/build-wechat-vendor.mjs` | 主包 vendor、score 和 OMR 分包重建成功。score 的 `layout.js` 为 348,521 字节。 |
| 2. `npm run typecheck` | 通过。 |
| 3. `npm test -- --no-file-parallelism` | 21 个文件、125/125 项通过，含 32 项简谱与混排专项。 |
| 4. `npm run build` | 通过。Vite 提示部分分块经 minify 后超过 500 kB。 |
| 5. `npm test --prefix miniprogram` | 28/28 个文件通过，0 失败、0 跳过，119.00 秒。 |
| 6. `node --test --test-concurrency=1 tests/wechat/*.test.cjs tests/wechat/e2e/*.test.cjs` | 33/33 个文件通过，含 5 个端到端文件，0 失败、0 跳过，619.66 秒。 |
| 7. `npm run verify --prefix miniprogram` | 361 项通过，0 失败，1 项微信开发者工具 CLI 缺失警告。主包 1.53 MB，总包 3.14 MB。报告见 `docs/wechat/LOCAL-CHECK.md`。 |

- `git diff --check` 通过，HEAD 仍为输入提交，索引为空。对比开工前的 SHA-256，`miniprogram/project.config.json` 和 `public/choir/demo.musicxml` 均通过校验。
- 微信开发者工具原生编译和真机验收待对应环境。

## 2026-12-05《茉莉花》动态混排对齐（已验证）

- 输入提交为 `aa743613c349a8a02b7165d5a650042a970bd044`，输出为本地工作树。动态混排按各自简谱行定位 SATB 小节线，测量层间距后才叠放上方文字。首调和固定调共用行内调号、拍号及首音留白。已重建微信排版 bundle 和构建清单。
- 375 pt 的两条回归在修复前均失败。女高音简谱小节线比本行起点低 37.95 pt，简谱到五线谱顶线的净空比女低音大 31.29 pt，首调缺行内调号和拍号标记。修复后两种唱名模式的四条小节线与各自行起点重合，调号、拍号和首个休止符的墨迹中心高差小于 2 pt，横向碰撞为 0。女高音净空为 9.39 pt，与女低音相同，Andante 与 84 的墨迹位于简谱行上方。
- 未设置 `jianpuPadParts` 时，对比修复前后的 `demo`、`ave-verum`、`jasmine-flower` 的五线谱、单声部混排及 SATB 混排页面树。对变换、路径、线条及文字属性逐页序列化，9/9 组字节一致。

在 Node v22.22.1 下使用 `export npm_config_cache=/data/projects/miniprograms/.npm-cache` 串行执行，四条命令均退出 0。

| 命令 | 结果 |
| --- | --- |
| `npm run typecheck` | `tsc --noEmit` 通过。 |
| `npx vitest run tests/choir/solfege-and-mixed-layout.test.ts` | 1/1 文件、34/34 项通过，2.50 s。 |
| `npm test` | 21/21 文件、127/127 项通过，3.74 s。 |
| `node scripts/build-wechat-vendor.mjs` | `layout.js` 349,203 B，score 分包 885,890 B，上限 2,097,152 B。 |

以上为 Node 页面树和构建验证。微信开发者工具编译和真机显示待验收。

## 2026-12-05 里程碑 3 · 四声部混音、点小节试听与 AB 循环（已验证）

- N522 的 `main` 从 `0ab465e8375e682e6bbf78f47f702f0964262710` 和既有的排版、钢琴调度及混音工作树开始。交付为本地未暂存工作树。Git HEAD 与索引保持开工时的状态，`miniprogram/project.config.json` 的开工前后 SHA-256 均为 `4e2656c9f472e4d7ce79128fcc558dd956aa3851b354f818c256fc214c121b73`。
- 变更涉及微信布局入口和构建产物、两页的 JS/WXML/WXSS、双语文案、混音和采样调度、谱面数据及 Canvas 命中和高亮。确认谱的四个声部调用 `buildImportedPlan`，钢琴调用 `buildAccompanimentPlan`。仅原谱草稿使用共享原谱时间线。总谱用源小节索引命中和高亮，送入演奏计划时按首次出现的 A 和其后首次出现的 B 解析反复。
- 两页覆盖单声部、突出本声部、合唱加钢琴、纯钢琴四种混音。确认谱总谱默认突出本声部，练唱仍默认单声部且持续节拍器和钢琴跟唱均关闭。未设置播放选项的无钢琴曲目沿用旧练唱地址及单声部默认值。显式混音选择、起播小节和启用的循环区间随跳转传入练唱。循环试听按音频时钟提前安排下一轮，采样在 B 小节尾结束。录音练唱循环保持一次录音会话，每轮重新对齐音频、节拍及评分证据。
- 专项回归覆盖两首带钢琴示例的四模式精确增益和音符集合、无钢琴曲目、变速跨小节延音、休止小节命中、弱起及重复印刷小节号、原谱草稿、跨页跟随、循环及后台清理。最终额外用 `node --test --experimental-test-isolation=none --test-concurrency=1 --test-reporter=spec tests/wechat/practice-page.test.cjs tests/wechat/e2e/r4-practice-tempo.test.cjs tests/wechat/milestone3-mixer-loop.test.cjs` 核对了 69/69 项，其中里程碑 3 新增 12 项。
- 用开工前保存的布局 bundle 对照重建产物，对 `demo`、`ave-verum`、`jasmine-flower` 分别生成五线谱、单声部混排及 SATB 混排。未启用动态简谱留白时，9/9 组序列化页面绘制数据逐字节一致。

Node v22.22.1 使用 `npm_config_cache=/data/projects/miniprograms/.npm-cache`。最终一轮六项门禁按序执行，均退出 0。

| 命令 | 实测结果 |
| --- | --- |
| `node scripts/build-wechat-vendor.mjs` | 重建主包 vendor 及两个分包，`score/layout.js` 为 349,829 字节。 |
| `npm run typecheck` | 通过。 |
| `npm test` | 21 个文件、127/127 项通过。 |
| `npm test --prefix miniprogram` | 29/29 个文件通过，0 失败、0 跳过。 |
| `node --test --test-concurrency=1 "tests/wechat/e2e/*.test.cjs"` | 5/5 个文件通过，0 失败、0 跳过。 |
| `npm run verify --prefix miniprogram` | 382 项通过，0 项失败，1 项开发者工具 CLI 缺失警告。 |

静态检查口径下主包 1,644,635 字节，OMR 分包 795,753 字节，score 分包 886,516 字节，总包 3,326,904 字节。主包和两个分包均低于 2,097,152 字节。报告见 [LOCAL-CHECK.md](LOCAL-CHECK.md)。

`git diff --check` 通过。本轮验收使用 Node 微信宿主及静态检查。微信开发者工具原生编译、真机触摸及实际音频循环衔接待设备验收。

## 2026-12-05 里程碑 3 · 独立代码审查修复（已验证）

- 输入为 `0ab465e8375e682e6bbf78f47f702f0964262710` 加既有里程碑 3 工作树。交付为本地未暂存工作树。索引和 HEAD 保持开工时的状态。`miniprogram/project.config.json` 的 SHA-256 为 `4e2656c9f472e4d7ce79128fcc558dd956aa3851b354f818c256fc214c121b73`，与开工前一致。
- 练唱循环以首轮音频基准加轮次乘跨度定位。节拍、声部和钢琴在 B 前进入下一轮前瞻队列。录音按采样时钟分配给各轮，跨边界的 256 ms 分析窗在滤波前排除，丢帧区间按边界分段。本轮没有可判证据时，结束练习采用最近已完成轮次的证据。宿主主动停录时结束练习并显示本地化提示。
- 仅原谱草稿的试听共用演奏控制校验。单声部从中途起练时保留覆盖起点的延音，启用的伴奏在起播小节和 AB 段维持 0.25 增益。起音限于当前练习区间内的活动声部，采样调度失败时使用合成音。极短裁剪的采样起音、淡出保持连续。
- 谱面着色采用解析出的演奏小节序列，A/B 标记保留在选定的源小节。小节触摸及高亮框覆盖系统上下墨迹，同页相邻系统以墨迹间的中点限制范围。播放中重排分页按当前小节定位。
- `tests/wechat/milestone3-mixer-loop.test.cjs` 增加 12 项回归，文件内共 24/24 项通过。三次循环累计漂移 0 ms。模拟 PCM 停在 B 后 12 ms 时，报告上一轮 98.7755% 覆盖率、100% 音准。原循环断言改为检查前一轮在 B 结束、下一轮节点仍存活、Stop/Hide 取消队列。`node --test --experimental-test-isolation=none --test-concurrency=1 --test-reporter=spec tests/wechat/practice-page.test.cjs tests/wechat/e2e/r4-practice-tempo.test.cjs tests/wechat/milestone3-mixer-loop.test.cjs` 共 81/81 项通过。

Node v22.22.1 使用 `npm_config_cache=/data/projects/miniprograms/.npm-cache`。六项门禁按序执行。

| 命令 | 实测结果 |
| --- | --- |
| `node scripts/build-wechat-vendor.mjs` | 退出 0，`score/layout.js` 为 349,982 字节，score 分包为 886,669 字节。 |
| `npm run typecheck` | 退出 0，`tsc --noEmit` 无诊断。 |
| `npm test` | 退出 0，21 个文件、127/127 项通过。 |
| `npm test --prefix miniprogram` | 退出 0，29/29 个文件通过，0 失败、0 跳过。 |
| `node --test --test-concurrency=1 "tests/wechat/e2e/*.test.cjs"` | 退出 0，5/5 个文件通过，0 失败、0 跳过。 |
| `npm run verify --prefix miniprogram` | 退出 0，383 项通过，0 项失败，1 项微信开发者工具 CLI 缺失警告。详见 [LOCAL-CHECK.md](LOCAL-CHECK.md)。 |

`git diff --check` 通过。下一步为微信开发者工具编译及真机录音、音频循环和触摸验收。

## 2026-12-05 里程碑 3 · 独立代码审查第 2 轮（已验证）

- 输入为 `0ab465e8375e682e6bbf78f47f702f0964262710` 加既有里程碑 3 工作树。输出为本地未暂存工作树。
- B1 将距 B 点 36 ms 和 3 ms 的节拍声包络和振荡器截到 B，下一轮首拍仍完整。B2 在 `RecorderManager.stop()` 的同步末帧回调补齐 1024 样本后再结算，B 后 12 ms 结束时，上一轮有效判定从 7.680 s 增至 7.744 s，音准为 100%。不足一个分析步长的末尾余量不计分。B3 在回调间隔从 64 ms 增至 128 ms 时识别出 1024 样本缺口，下一帧从 28672 开始，评分缺口为 64 ms。音频时钟不动时保持连续编号。
- M3 手动起音和开始练唱共用区间取音逻辑。《茉莉花》女高音第 1 小节的 AB 段提示无可播放音符，第 3 小节 5.714 s 的起音不越界。所选区间有音而采样调度返回空值时使用合成音。M4 从第 1 小节试听全休止声部时，开启的钢琴伴奏以 0.25 混音增益播放。M5 同一个录音管理器上的旧页面停止回执不结束新页面练习。M6 播放第 13 小节时从分页切回滚动，视口和画布同步定位到 2232 px。Minor 1 将 2 ms 钢琴音在 8 ms 处截断时，起音增益在 2 ms 达到 0.18，随 5 ms 淡出平滑降至 0。
- `tests/wechat/milestone3-mixer-loop.test.cjs` 新增 8 条回归，修复前均失败，修复后文件内 32/32 项通过。第一轮门禁发现原有的录音启动前错误提示回归，修复后将 `practice-page.test.cjs`、`milestone3-mixer-loop.test.cjs` 和 `pcm.test.cjs` 用 Node 测试运行器串行复测，57/57 项通过。保留全部已有断言。

使用 Node v22.22.1，设置 `export npm_config_cache=/data/projects/miniprograms/.npm-cache`。最终一轮六项命令串行执行，均退出 0。

| 命令 | 实测结果 |
| --- | --- |
| `node scripts/build-wechat-vendor.mjs` | 主包及两个分包重建成功。`score/layout.js` 为 349,982 字节。产物哈希一致，保留开工前构建清单时间戳。 |
| `npm run typecheck` | `tsc --noEmit` 无诊断，约 13 s。 |
| `npm test` | 21 个文件、127/127 项通过，约 6 s。 |
| `npm test --prefix miniprogram` | 29/29 个文件通过，0 失败、0 跳过，156.39 s。 |
| `node --test --test-concurrency=1 "tests/wechat/e2e/*.test.cjs"` | 5/5 个文件通过，0 失败、0 跳过，496.41 s。 |
| `npm run verify --prefix miniprogram` | 383 项通过，0 失败，1 项微信开发者工具 CLI 缺失警告。详见 [LOCAL-CHECK.md](LOCAL-CHECK.md)。 |

`git diff --check` 通过，HEAD 与索引保持开工时的状态。`miniprogram/project.config.json` 与开工前逐字节一致，SHA-256 为 `4e2656c9f472e4d7ce79128fcc558dd956aa3851b354f818c256fc214c121b73`。下一步为微信开发者工具原生编译及真机录音、循环试听和滚动验收。

## 2026-12-05 里程碑 4 · 原 PDF 秒速改与云端曲库（已验证）

- 输入为 `f51fb10bfe75165b7f3d567aee22c445bdc0c15f`。输出为本地未提交工作树，包含云端 OMR 产物、微信 vendor、谱面和选曲页、曲库云函数和两组新回归。
- PDF 识谱保留原页号、几何、音符和记号框及疑点定位。小程序按需缓存不超过 15 MiB 的原 PDF。原图可定位时只绘制疑点附近的裁切片段，其他场景即时绘制谱表上下文。删除本地曲目或溯源记录同时清理所属 PDF。
- 小节轮廓和气泡共用源谱定位。半音、和弦选音和速度修改通过既有 MusicXML 树与 `ScoreDoc` 重新解析核验，更新 SHA-256 修订并联动记录。单项确认保持 XML 修订。草稿保留谱面和可用的试听，PDF 导出、打开、分享均需复核计数归零及当前修订的 SATB 确认。
- 选曲页只在点击云端入口后初始化云环境。公开曲库支持内置的《圣体颂》《茉莉花》和八小节《欢乐颂》SATB 加钢琴编配。个人备份、恢复和删除使用云函数上下文的 OPENID，客户端与云函数均拒绝麦克风及音频载荷。云端字段和权限见 [CLOUD-LIBRARY-SCHEMA.md](CLOUD-LIBRARY-SCHEMA.md)。

N522 上使用 Node v22.22.1、`export npm_config_cache=/data/projects/miniprograms/.npm-cache` 串行执行全部门禁。两项云函数测试使用真实的 `/data/projects/miniprograms/.tmp/node-v16.13.2-linux-x64/bin/node`。

| 命令 | 实测结果 |
| --- | --- |
| `npm run build:cloud-omr` | 退出 0，`omr-pdf` 部署目录未压缩共 6,500,778 字节。 |
| `node scripts/build-wechat-vendor.mjs` | 退出 0，主包 vendor、两分包构建和曲库的独立云函数依赖生成成功。 |
| `npm run typecheck` | 退出 0，`tsc --noEmit` 无诊断。 |
| `npm test` | 退出 0，21 个文件，127/127 项通过。 |
| `npm test --prefix miniprogram` | 退出 0，30/30 个文件通过。新里程碑文件内 7/7 项通过。 |
| `node --test --test-concurrency=1 "tests/wechat/e2e/*.test.cjs"` | 退出 0，5/5 个文件通过，含 11 页扫描谱完整流程。 |
| `node --test tests/cloud/omr-split-merge.test.mjs` | 退出 0，1/1 个文件通过，41.05 s。 |
| `/data/projects/miniprograms/.tmp/node-v16.13.2-linux-x64/bin/node tests/cloud/omr-cloud-fn.node16.test.cjs --require-node16` | 退出 0，29,484.4 ms，栅格合并识别出 5 个声部、每声部 20 小节，CCITT G4 使用本地 WASM。 |
| `/data/projects/miniprograms/.tmp/node-v16.13.2-linux-x64/bin/node tests/cloud/score-library.node16.test.cjs --require-node16` | 退出 0，验证曲库回退、5 声部 × 8 小节谱面、OPENID 隔离、文件大小限制和音频拒绝。 |
| `npm run verify --prefix miniprogram` | 退出 0，421 项通过，0 项失败，1 项开发者工具 CLI 缺失警告。见 [LOCAL-CHECK.md](LOCAL-CHECK.md)。 |

主包 1,719,743 字节（1.640075 MiB），OMR 分包 795,753 字节（0.758889 MiB），谱面分包 886,669 字节（0.845593 MiB），合计 3,402,165 字节（3.244557 MiB）。原有测试断言完整保留。`miniprogram/project.config.json` 与开工时的本地文件逐字节一致，SHA-256 为 `4e2656c9f472e4d7ce79128fcc558dd956aa3851b354f818c256fc214c121b73`。下一步为 CloudBase 部署验收及微信真机检查裁切显示、操作耗时和权限。

## 2026-12-05 里程碑 4 · 独立代码审查修复（已验证）

- 输入为 `f51fb10bfe75165b7f3d567aee22c445bdc0c15f` 加既有里程碑 4 工作树。交付为未暂存工作树。客户端、云函数、谱面编辑、原 PDF 缓存、生成产物、部署规则与两组回归均在本轮范围内。
- 客户端和云函数使用严格的备份字段白名单。大谱使用一次性预留，核验实际字节后移至服务端私有路径，校验失败时清理暂存对象。备份由所有者专用云函数返回，删除前核对剩余引用。精选谱要求源修订、四个确认绑定和无矛盾的复核状态。支持两种 MusicXML 根结构。本地修订冲突默认另存副本。
- 谱面先构建候选数据，再暂存旁路和提交。回滚失败时读取实际持久化状态。操作绑定疑点 ID 与弹窗代数。半音改动沿连音链传播，选同拍音保留事件记号，拍数疑点拒绝纯音高操作。快确认阻止推断的齐唱，速度编辑换算附点拍单位并重算谱首速度。修改使用原始 XML 树。
- 裁图依据实际 PDF 页号、OCR 像素尺寸及图像绘制矩阵。不同内容的原 PDF 采用不同 SHA-256 文件名，提交成功后清理旧缓存。微信专项 17/17 项通过。曲库专项验证预留、清理、跨所有者隔离、引用检查、精选谱审查及锁文件。
- 指定 npm 缓存缺少在线元数据且注册表网络受限。以同一 `wx-server-sdk ~2.6.3` 的本地锁定依赖树为输入，`npm install --package-lock-only --offline --prefix cloudfunctions/score-library` 与 `npm ci --dry-run --offline --prefix cloudfunctions/score-library` 均通过。后者解析 162 个依赖包。

N522 使用 Node v22.22.1 及 `npm_config_cache=/data/projects/miniprograms/.npm-cache`。最终一轮十项命令串行执行，全部退出 0。

| 命令 | 实测结果 |
| --- | --- |
| `npm run build:cloud-omr` | 未压缩部署目录 6,503,343 B。 |
| `node scripts/build-wechat-vendor.mjs` | 主包 vendor、曲库云函数依赖和两个分包已生成。`layout.js` 350,915 B。 |
| `npm run typecheck` | `tsc --noEmit` 无诊断。 |
| `npm test` | 21 个文件，127/127 项通过。 |
| `npm test --prefix miniprogram` | 30/30 个文件通过，0 失败，0 跳过，121.26 s。 |
| `node --test --test-concurrency=1 "tests/wechat/e2e/*.test.cjs"` | 5/5 个文件通过，0 失败，0 跳过，397.95 s。 |
| `node --test tests/cloud/omr-split-merge.test.mjs` | 1/1 个文件通过，41.27 s。 |
| `/data/projects/miniprograms/.tmp/node-v16.13.2-linux-x64/bin/node tests/cloud/omr-cloud-fn.node16.test.cjs --require-node16` | 29,315.6 ms，合并得到 5 个声部 × 20 小节，CCITT G4 使用本地 WASM。 |
| `/data/projects/miniprograms/.tmp/node-v16.13.2-linux-x64/bin/node tests/cloud/score-library.node16.test.cjs --require-node16` | 精选谱、严格数据校验、身份隔离、预留、清理、锁定依赖全部通过。 |
| `npm run verify --prefix miniprogram` | 424 项通过，0 项失败，1 项微信开发者工具 CLI 缺失警告。[静态报告](LOCAL-CHECK.md) |

主包 1,743,839 B（1.663054 MiB），OMR 分包 796,363 B（0.759471 MiB），谱面分包 887,602 B（0.846483 MiB），总计 3,427,804 B（3.269009 MiB）。三个分包口径内的独立包均低于各自 2,097,152 B 上限。`git diff --check` 通过，HEAD 和索引保持开工状态。`miniprogram/project.config.json` 的 SHA-256 仍为 `4e2656c9f472e4d7ce79128fcc558dd956aa3851b354f818c256fc214c121b73`。

CloudBase 规则、存储生命周期及微信开发者工具原生编译和真机验收待部署环境确认。[CloudBase 部署说明](CLOUD-LIBRARY-SCHEMA.md)

## 2026-12-05 里程碑 4 · 第二轮收口修复与十一道门禁全绿

- 补齐全部 12 项第二轮独立代码审查收口项：严格校验 `score-timewise` 每小节声部对齐并支持原位微改、暂存文件瞬时删除失败保留预留可重试、确定性服务端已校验文件路径、650 KiB 压缩响应传输上限、修正 `omr-results/` 存储规则说明、提交前预跑 `layoutScore`/`layoutFullScore` 布局校验、跨小节未闭合入向连音拦截、和弦晋升保留锚点属性并按声部号合并多段歌词、剥离 PDF 注释与嵌套字面串后再扫图形状态、重导缓存失败清零旧路径且跨文件重导不覆写新几何、同修订恢复保护本地已确认状态、速度冲突禁用原样确认并补全全部拍单位、partwise 字节级原位切片保留未改声部原文。
- 全套 11 道门禁串行通过：`build:cloud-omr`（0）、`build-wechat-vendor`（0）、`typecheck`（0）、`npm test`（21/21 文件、127/127 用例）、`npm run build`（12.13 s）、`npm test --prefix miniprogram`（326/326 用例、0 失败 0 跳过）、端到端 5 文件（152/152 用例、0 失败 0 跳过）、`omr-split-merge`（7/7）、真 Node v16.13.2 `omr-cloud-fn`（33.9 s、峰值 RSS 867 MB）、真 Node v16.13.2 `score-library`（全绿）、`npm run verify --prefix miniprogram`（424 通过、0 失败、1 警告；主包 1.67 MB / 2 MB，分包 2 个 1.61 MB，总包 3.28 MB / 30 MB）。

## 2026-12-05 · 单一示例曲与混合谱练唱

- 状态为已实现待验证。输入为 Mac 纯源码镜像，缺少 Git 元数据，无法读取输入提交。本轮未创建输出提交。
- 小程序选曲只列《茉莉花》，旧练习曲保留显式测试 ID。移除《圣体颂》的源谱、内置曲库种子、打包目录条目及界面署名。两份保留曲谱的 SHA-256 值在本轮前后相同，读取《茉莉花》XML 确认 SATB 与钢琴各 16 小节、F 大调、84 BPM，前两小节为人声休止。
- 练唱页默认显示本声部混合谱，复用总谱排版、画布渲染与点击命中；练唱和试听使用同一演奏计划跟随小节。实时反馈和操作置于谱面下方，支持总谱设置传入、AB 标记、点按参考音和简谱兜底。
- 已通过源码阅读、引用搜索、WXML 绑定与资源哈希核对检查改动。Mac 未运行构建或测试。下一步为同步至 n522 后运行仓库、微信与云函数测试；真机滚动、触摸和音频体验另行验证。
