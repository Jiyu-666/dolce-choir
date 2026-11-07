# M-A1 平台能力探测结果

> **状态：设备实测仍未执行；本地可自动验证的部分已由 Agent 自行执行并留证（见下方「本地静态与端到端联调」节）。**
> **两条证据链不得混为一谈**：Node 静态检查 / 模拟 wx 宿主联调的结论，不能当作微信平台能力「接口存在 / 调用成功 / 功能达标」的结论。
> 结构化结果由小程序「平台能力探测」页（`pages/spike/`）生成，点「复制结果」后整段粘贴替换本文件。
> 开发者工具与实体设备的结果必须分别记录；接口存在、接口调用成功、功能达标三者分别判定，不得合并。
>
> 待测设备：至少 iPhone 微信一台、安卓微信一台。记录型号、系统、微信版本、基础库、音频设备与日期。

## 探测项与判定口径

| 能力 | 接口存在 | 调用成功（判定方式） | 功能达标（判定方式） |
|---|---|---|---|
| 连续录音 PCM 帧 | `wx.getRecorderManager` | 能否拿到 manager 并注册 `onFrameRecorded` | 真机连续取得足够基频分析的帧；核对实际格式、采样率、声道数、每帧样本数、编码方式及中断行为；压缩帧不得当 PCM |
| WebAudio 时钟与解码 | `wx.createWebAudioContext` | 实际 `decodeAudioData` 一段静音 WAV | 静音 WAV 返回 AudioBuffer；另用随包 MP3 采样实测；测量暂停/恢复/切后台与播放位置对齐 |
| canvas 2d 像素读取 | `canvas.getContext('2d')` | 实际 `getImageData` | 填充矩形后读回像素值正确；再用真实谱图核对与识谱结果一致 |
| 音乐字体 | `wx.loadFontFace` | 本地路径 / 网络 URL 各试一次 | `measureText` 返回合理宽度，SMuFL 码点可绘制（M-A6 混排谱面前置） |
| WXWebAssembly | `WXWebAssembly.instantiate` | 传包内路径 | **生死项**：能否传 `wx.env.USER_DATA_PATH` 内已下载的 .wasm。官方文档仅写「代码包内路径」；若不可行，端上 ONNX 识谱路径受阻 |
| 文件导入 | `wx.chooseMessageFile` / `wx.chooseMedia` | 真实选择文件 / 图片 | 返回临时路径可读；MusicXML 明文解析成功 |
| 下载与缓存 | `wx.downloadFile` / `FileSystemManager` | 下载小文件到 `USER_DATA_PATH` | 版本 hash 校验、断点重试、失败保留现场；生产需 HTTPS 备案域名 |
| 分包 | `wx.loadSubpackage` | 实际加载 | 主包 ≤2MB、单分包 ≤2MB、合计 ≤30MB 实测 |

## 结果（待回填）

| 设备 | 环境 | 日期 | 结果文件 / 备注 |
|---|---|---|---|
| 待填 | 微信开发者工具 | 待填 | 未执行 |
| 待填 | iPhone 微信 | 待填 | 未执行 |
| 待填 | 安卓微信 | 待填 | 未执行 |

## 本地静态与端到端联调（Agent 已自行执行，2026-11-08 00:34 GMT+8）

按小程序开发 Skill 的本机检测口径，只判断开发者工具 CLI 默认位置是否存在、不启动进程：

| 项 | 实际执行 | 结论 | 明确不属于 |
| --- | --- | --- | --- |
| 微信开发者工具 CLI | `/Applications/.../cli` 与 `~/Applications/.../cli` 均不存在 | **未安装/未检测到**；因此未执行原生编译、模拟器、真机预览与调试 | 不能据此判定代码在 IDE 中可编译 |
| 工程配置 | 读取 `project.config.json` | `appid: touristappid`，WorkBuddy 预览可用；IDE 打开需真实 AppID | 不是 AppID/备案/提审结论 |
| 静态自检 | `node scripts/verify-wechat.mjs` | **186 项通过、0 失败、2 警告**；报告 `docs/wechat/LOCAL-CHECK.md`。覆盖 JS 语法、JSON、页面文件、WXML 标签与事件绑定、require/资源路径、跳转目标注册、主包 约 1.06 MB、许可与文案一致性 | ≠ 微信 WXML/WXSS 编译 |
| 端到端联调 | `node --test tests/wechat/flow-integration.test.cjs` | **8/8 通过**；模拟 wx 宿主跑通导入与识谱两条链，并据此修复 `pages/mapping/` 整页白屏、`pages/practice/` 跳转空白帧、纯休止声部无提示 | ≠ 真机运行时行为 |
| 全套回归 | `node --test "tests/wechat/*.test.cjs"` 99/99；`npx vitest run --testTimeout=30000` 83/83 | 小程序与网页端逻辑无回归（首次默认 5s 超时的 `tempo.test.ts` 一项单独复跑 9/9 通过） | ≠ 设备性能/延迟结论 |

**上表不替代本节第一张表**：录音 PCM 帧、WebAudio MP3 解码、canvas 2d 同层渲染与滚动、`wx.loadFontFace`/`measureText`、`WXWebAssembly.instantiate` 外部 `.wasm`、分包与下载域名、真机音频延迟，全部仍为「待实测」。设备结果表保持「未执行」，不得把 Node 结论粘贴进去。

## 本轮已确认的仓库侧事实（非平台实测）

- 主包当前 **约 1.06 MB**（含 742 KiB 裁剪钢琴采样），2 MB 上限内；数值由 `scripts/verify-wechat.mjs` 现场累加全目录文件字节得到，见 `LOCAL-CHECK.md`。
- 网页端 OMR 几何管线为纯 TS；数字 1–7 的值唯一来源是 PaddleOCR ONNX（rec 20 MB + det 4.5 MB + 字典），`nullOcr` 产出全休止符假谱，**不可使用**。
- 因此本轮图片识谱采用「端上、零模型」的自写模板分类器（`miniprogram/utils/omr.js`），适用范围明确限定为**正放、清晰、单行的印刷体简谱**；低置信度位置必须经校对页人工确认。
- 完整 OMR 核心（约 90 个 TS 模块）与 ONNX 端上推理仍为二期，取决于上表 WXWebAssembly 生死项实测结果。谱面图片始终只在本机处理，不上传。
