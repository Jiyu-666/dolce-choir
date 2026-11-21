# 微信小程序运行与导入说明

## 环境

- 微信开发者工具（稳定版即可），基础库建议 2.19.0+（用到 `wx.createWebAudioContext`）。
- 无 npm 构建、无云服务的纯原生工程，导入即可编译。

## 导入步骤

1. 打开微信开发者工具 → 导入项目。
2. 目录选择仓库内 `miniprogram/`（`project.config.json` 的 `miniprogramRoot` 为 `./`）。
3. AppID 可先用测试号；工程当前 `appid: touristappid`（游客模式**不能上传与提审**，换正式 AppID 只改 `project.config.json` 一处）。
4. 编译后在模拟器中走一遍：首页 → 开始练唱 → 选曲/选声部 → 练唱页（听起音 / 开始练唱）→ 总结页。
   工程已配 5 个编译模式（工具栏「普通编译」下拉）：`01 首页`、`02 选曲与声部`、`03 练唱（内置示例曲·女高音）`、`04 四声部混排总谱`、`05 平台能力探测`，可直接跳页演示或复现问题。
5. 真机预览：麦克风权限在真机上才会真实弹窗；首次点「开始练唱」时才申请。

本地命令也可以从小程序目录直接跑：`cd miniprogram && npm run verify` / `npm run test`（转调仓库根的脚本与用例）。

## 真机验证清单（M01a，结果回填 STATUS.md）

- [ ] 录音：`RecorderManager` PCM、16000 Hz、单声道、frameSize 2KB 的实际帧格式/帧长/间隔；是否压缩音频。
- [ ] 时钟：`wx.createWebAudioContext` 可用性、起音与预备拍调度、退后台/回前台行为、音频帧与计划时间线对齐误差。
- [ ] 权限：允许、拒绝、设置页改回允许三条路径；中断（来电/切后台）后的资源释放与再开始。
- [ ] 反馈延迟：稳定人声到界面反馈更新的实测延迟（目标 ≤250 ms），记录测量方法。
- [ ] 设备记录：型号/系统/微信版本/基础库/音频设备/日期，iPhone 与安卓各至少一台。

## 本地自检与端到端联调（无需微信环境）

```bash
node scripts/verify-wechat.mjs            # 静态自检，生成 docs/wechat/LOCAL-CHECK.md
node --test "tests/wechat/*.test.cjs"     # 纯逻辑单测 + 页面生命周期 + 端到端联调
```

- **静态自检**：186 项、0 失败。覆盖 JS 语法、JSON 解析、`app.json` 页面文件齐备、WXML 标签配对、WXML 事件绑定与页面方法对应、WXML/JS 的本地资源与 `require` 路径、页面跳转目标是否已注册、主包体积、许可文件与品牌文案一致性。报告见 `docs/wechat/LOCAL-CHECK.md`。**这不是微信原生编译**：按官方默认位置未检测到微信开发者工具 CLI，WXML/WXSS 编译、模拟器与真机调试均未执行。
- **端到端联调**：`tests/wechat/flow-integration.test.cjs` 8 项。模拟一套 wx 宿主（storage / 文件系统 / 导航记录），逐个真实 `onLoad` 页面，串起「MusicXML 导入 / 识谱产物 → 声部映射 → 选曲 → 练唱 → 四声部混排总谱」两条链；另覆盖 `.mxl` 拒绝、未确认声部跳转、齐唱二次确认、BPM 倍率同源、重复导入索引、所有业务页无参数打开不白屏。
- **界线**：以上均为 Node 侧证据，不能替代 `SPIKE-RESULTS.md` 中的设备实测项；接口存在 / 调用成功 / 功能达标仍须在设备上分别判定。

99 项单测：MPM 检测与 pitchy 4.1.0 等价、强二次谐波已知八度误判用例、帧状态/缺口、拍↔秒积分（全长 12 秒）、四声部手工预期音高、简谱数字与八度点、±50 音分/严格八度/覆盖率 <50% 无结论/问题小节、PCM 分块连续性；vendor 对版（satb.musicxml → compilePerformance）、歌曲模型与声部映射建议、导入曲生命周期（缺录音接口不白屏）、节拍器预备拍/复拍子/前瞻调度/BPM 倍率、钢琴包络与跨 20 秒分块 age 续接、裁剪采样表；端上识谱与校对页；**M-A6 混排版面**（全音阶级换算、极端加线/八度点/减时线下相邻组不重叠、墨迹区间校验能检出故意破坏的版面、同拍列对齐、字号整体重排、±1 屏裁剪）、**canvas 渲染**（假 ctx 验证五线谱/加线/简谱数字/小节线）、**谱面页与两处入口生命周期**（缺 canvas 不白屏、字号控件、滚动重绘、导入曲未确认声部拒绝）；**M-A5 端到端联调**（导入与识谱两条全链路、未确认声部拒绝、齐唱二次确认、BPM 倍率同源、全业务页不白屏）。

## vendor 与采样产物重建（改了源码才需要）

```bash
node scripts/build-wechat-vendor.mjs        # src/wechat/entries/*.ts → miniprogram/vendor/*.js
node scripts/trim-soundfont.mjs             # 上游 88 键采样 → miniprogram/piano/samples.js + LICENSE.txt
```

两个产物都已提交入库，开发者工具导入即可运行；重建后须把 `vendor/manifest.json` 与采样文件一并提交。采样当前 23 键 / 742 KiB，主包实测 **约 1.06 MB**（上限 2 MB，数值见 `LOCAL-CHECK.md`）。

## M-A7 真机补充验证（节拍器 / 钢琴）

- [ ] `wx.createWebAudioContext().decodeAudioData` 能否解码随包 MP3 采样；记录实际采样率、声道数、时长。
- [ ] `AudioBufferSourceNode.playbackRate` 在基础库中的可用范围；移调 ±1 半音的音高准确性。
- [ ] 持续节拍器与钢琴跟唱同时开启时，40ms/200ms 前瞻调度是否有掉拍；退后台再回前台是否重建引擎。
- [ ] BPM 调整后练唱时长、节拍点、评分时间线三者是否同源；导入曲（vendor 计划）同样验证。
- [ ] 采样解码失败 / 宿主无 WebAudio 时，界面是否如实提示而非静默降级或伪造成绩。

## M-A6 混排谱面真机补充验证

入口：选曲页「看四声部混排谱面」、练唱页「四声部总谱」（会高亮当前声部）。导入曲若未确认声部分配，会先跳映射页，不会画出错位的总谱。

- [ ] `canvas type="2d"` 同层渲染：`score-canvas` 以绝对定位覆盖 `scroll-view` 时，`pointer-events: none` 是否生效、竖向滚动是否顺畅。
- [ ] `wx.createSelectorQuery().fields({node:true})` 返回的 2d 上下文是否支持 `scale`、`arc`、`fillText`；`pixelRatio` 缩放后线条是否清晰。
- [ ] 目检极端音域 / 高低八度点 / 多层减时线下，低声部简谱不得压到高声部五线谱；改动字号后四组必须整体重排。
- [ ] 长谱滚动时是否只重绘可视区 ±1 屏、有无闪烁或残影；记录帧耗时。
- [ ] 缺 canvas 2d 的宿主是否如实切到 WXML 文本谱面（不白屏、音符数不丢失）。
- [ ] 若后续接入 Bravura：先按 `SPIKE-RESULTS.md` 实测 `wx.loadFontFace` 本地/远程路径、`measureText` 对 SMuFL 码点是否可用，再决定是否替换当前的矢量几何绘制。

当前实现**不加载音乐字体**，用矢量几何画符头/符干/加线、系统字体画简谱数字；谱号、调号、临时记号字形暂不绘制，`LICENSES.md` 中 Bravura 仍为「未随包分发」。这不是平台能力已通过的意思，只是把未验证项隔离在渲染层之外。

## M-A9b 扫描版 PDF 导入真机补充验证（第 9 段新增）

入口：选曲页「导入谱子」→ 聊天文件选 `.pdf`。单页 PDF 直接进识谱页；多页先列出页图再点选。

- [ ] `writeFileSync` 写出的 jpg / png 能否被真机 canvas 2d `createImage` 正常解码（重点：自编码 PNG 在 iOS / Android 两个内核上的表现）。
- [ ] 微信聊天文件里 PDF 的 `file.size` 字段是否可靠（当前据此做 50MB 预检）。
- [ ] 几十 MB 的多页扫描 PDF 在真机的提取耗时与内存峰值；页图列表是否可正常滚动。
- [ ] 常见扫描 App 导出的 PDF（CS 扫描王 / iOS 备忘录 / 微信收藏）实际多为 JPEG 还是 Flate；CCITT（传真压缩）占比高则需评估白名单是否扩围。
- [ ] 矢量谱面 PDF（打谱软件导出）与加密 PDF 的拒绝文案是否清晰引导到替代路径。

## 包体放置说明

裁剪采样放在**主包** `miniprogram/piano/samples.js`，未走分包。原因：微信主包 JS 无法可靠 `require` 分包内 JS（需分包异步化且各宿主行为不一致），而 23 键采样 742 KiB 加上其余代码后主包实测 约 1.06 MB，已在 2 MB 上限内且完全离线可用。此项与原实施计划「裁音域进分包」的实现选择不同，产品边界（离线、无外部依赖、音域覆盖）不变；若后续采样扩容到接近上限，再迁分包并补平台实测。

## 隐私与权限声明

- `scope.record` 用途说明写在 `app.json permission`，与关于页隐私说明一致：本机实时分析、不保存不上传。
- 无网络请求、无统计 SDK、无登录。发布前按微信后台实际要求补隐私接口与备案。
