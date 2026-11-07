# 微信小程序移植状态

状态词：未开始 / 进行中 / 已实现待验证 / 已验证 / 受阻。

## 2026-11-07 起点核实

- 远端：`https://github.com/Jiyu-666/dolce-choir` 可公开克隆。
- 分支：`main`（bb333320，上游简谱识别工作）、`origin/feat/choir-v1`（ae708cd0）。
- 已验证提交 `36e3b32c07a827fe7aeb3cdf0f2d61011fbfa522` 存在；`origin/feat/choir-v1` 领先它 1 个提交 ae708cd0，diff 仅 `docs/choir/{ACCEPTANCE,PLAN,STATUS}.md` 文档增补，无代码差异，未回退任何工作。
- 开发分支：`feat/wechat-miniprogram` 自 origin/feat/choir-v1 建立。
- 网页现状（据 docs/choir/STATUS.md）：T01–T12 本地与远端 CI 通过，83 单元 + 2 构建配置测试；T13 实体设备与生产配置受阻。

## 平台关键依赖（M01 登记，未实测不记通过）

| 能力 | 微信接口 | 官方文档/基础库 | 接口存在 | 调用成功 | 功能达标 |
|---|---|---|---|---|---|
| 连续录音 PCM 帧 | RecorderManager.onFrameRecorded | 基础库 2.3.0+（frameSize 可配） | 待实测 | 待实测 | 待实测 |
| 音频时钟/钢琴播放 | wx.createWebAudioContext | 基础库 2.19.0+ | 待实测 | 待实测 | 待实测 |
| 谱面绘制测量 | canvas 2d（type="2d"） | 基础库 2.9.0+ | 待实测 | 待实测 | 待实测 |
| 文件导入 | wx.chooseMessageFile / FileSystemManager | — | 待实测 | 待实测 | 待实测 |
| 后台计算 | Worker | 基础库 1.52.0+（分包限制） | 待实测 | 待实测 | 待实测 |
| SHA-256（包指纹） | 无 crypto.subtle，需 JS 实现 | — | 待 M02 | — | — |

实体设备、微信开发者工具实测结果将逐条补入；模拟器结果单独标注，不冒充真机结论。

## 任务记录

| 任务 | 输入提交 | 修改范围 | 实际运行的检查 | 结果 | 剩余限制 | 输出提交 |
|---|---|---|---|---|---|---|
| 起点核实与分支建立 | origin/feat/choir-v1 ae708cd0 | 无（只读） | git log/diff/cat-file | 通过 | — | — |
| docs/wechat 计划/对照/许可/状态/运行说明 | ae708cd0 | docs/wechat/ | 人工核对 | 完成 | — | 3a1de442 |
| 小程序首版（石榴籽练唱器） | 同上 | miniprogram/（脚手架+5 页面+config+utils+data） | node --test tests/wechat/：19/19 通过（含与 pitchy 4.1.0 同信号对照、12 秒全长、手工音高表、±50 音分/八度/覆盖率用例）；npm test（网页原套件）：83/83 通过无回归；miniprogram 全部 JSON 严格解析通过 | 已实现待验证 | 开发者工具编译与真机录音/WebAudio/延迟未实测（M01a 清单见 RUNNING.md）；强二次谐波八度误判用例保留待查 | 3a1de442 |
| 修复：预览环境白屏（wx.getRecorderManager 不存在） | 3a1de442 | miniprogram/utils/recorder.js、pages/practice/*、config/branding.js、tests/wechat/practice-page.test.cjs | node --test tests/wechat/：24/24 通过（新增 5 项页面生命周期用例：缺录音接口时 onLoad 不抛错、branding 落地、简谱生成、录音器懒创建、降级为跟谱演示、onError 降级为权限提示、有接口时按 PCM 16000Hz/单声道/frameSize=2KB 启动）；JS 全量 node --check 通过 | 已修复待预览复验 | 预览环境无录音与音频接口，只能验证页面渲染与时间线，不能验证音准反馈 | 本次提交 |

## 修复记录：预览白屏

- 现象：从选曲页进入「练唱」后页面空白，宿主提示 `wx.getRecorderManager is not a function`。
- 根因：`onLoad` 内联创建录音器，`wx.getRecorderManager` 在预览宿主不存在，异常在 `setData` 之前抛出，`branding` 未落地，WXML 顶层 `wx:if="{{branding}}"` 整块不渲染。
- 修复：录音器改为首次点击「开始练唱」时懒创建；`recorder.js` 增加 `hasRecorder()` 能力探测并对缺失接口抛带 `code` 的错误；`onLoad` 先落地渲染数据，能力缺失只降级为页面提示。
- 降级路径：无录音能力时按钮变为「跟谱演示（不评分）」，只走起音→预备拍→谱面跟随→进度时间线，不采集、不评分、不跳总结页，并如实提示「本次未录音，因此没有音准成绩」。
- 顺带修复：`onHide` 关闭音频上下文后未重建，返回页面导致起音永久失效；改为 `onShow` 重建引擎，`onHide` 回到就绪态。
- 证据：`node --test "tests/wechat/*.test.cjs"` 24/24；新增用例在假 `wx`（无 getRecorderManager）下复现原缺陷路径。

## 首版说明

- 用户现在能完成：打开小程序 → 首页 → 选内置 CC0 示例曲与 S/A/T/B 声部 → 看简谱（八度点/时值横线/当前音符高亮）→ 听起音 → 点开始练唱（此时才申请麦克风）→ 起音+300ms+一小节预备拍后清唱 → 实时音准状态与音分指针 → 结束看总结（覆盖率、音准结论、问题小节）→ 重练或换声部。
- 首版未含（需维护者回网页完成，见 FEATURE-MAP.md 删减说明）：识谱、制谱、版式、MP3/MIDI 导出、工程保存、分享发布、账号绑定。
- 起音音色为合成衰减包络音（非采样，无署名义务）；M04 接入 FluidR3 采样时补 CC BY 3.0 署名。
- 设备延迟未校准，总结页如实标注「节奏评价为估计值」。
