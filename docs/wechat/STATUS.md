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
