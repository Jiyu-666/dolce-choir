# 微信小程序运行与导入说明

## 环境

- 微信开发者工具（稳定版即可），基础库建议 2.19.0+（用到 `wx.createWebAudioContext`）。
- 无 npm 构建、无云服务的纯原生工程，导入即可编译。

## 导入步骤

1. 打开微信开发者工具 → 导入项目。
2. 目录选择仓库内 `miniprogram/`（`project.config.json` 的 `miniprogramRoot` 为 `./`）。
3. AppID 可先用测试号；工程当前 `appid: touristappid`。
4. 编译后在模拟器中走一遍：首页 → 开始练唱 → 选曲/选声部 → 练唱页（听起音 / 开始练唱）→ 总结页。
5. 真机预览：麦克风权限在真机上才会真实弹窗；首次点「开始练唱」时才申请。

## 真机验证清单（M01a，结果回填 STATUS.md）

- [ ] 录音：`RecorderManager` PCM、16000 Hz、单声道、frameSize 2KB 的实际帧格式/帧长/间隔；是否压缩音频。
- [ ] 时钟：`wx.createWebAudioContext` 可用性、起音与预备拍调度、退后台/回前台行为、音频帧与计划时间线对齐误差。
- [ ] 权限：允许、拒绝、设置页改回允许三条路径；中断（来电/切后台）后的资源释放与再开始。
- [ ] 反馈延迟：稳定人声到界面反馈更新的实测延迟（目标 ≤250 ms），记录测量方法。
- [ ] 设备记录：型号/系统/微信版本/基础库/音频设备/日期，iPhone 与安卓各至少一台。

## 纯逻辑测试（无需微信环境）

```bash
node --test "tests/wechat/*.test.cjs"
```

56 项：MPM 检测与 pitchy 4.1.0 等价、强二次谐波已知八度误判用例、帧状态/缺口、拍↔秒积分（全长 12 秒）、四声部手工预期音高、简谱数字与八度点、±50 音分/严格八度/覆盖率 <50% 无结论/问题小节、PCM 分块连续性；vendor 对版（satb.musicxml → compilePerformance）、歌曲模型与声部映射建议、导入曲生命周期（缺录音接口不白屏）、节拍器预备拍/复拍子/前瞻调度/BPM 倍率、钢琴包络与跨 20 秒分块 age 续接、裁剪采样表。

## vendor 与采样产物重建（改了源码才需要）

```bash
node scripts/build-wechat-vendor.mjs        # src/wechat/entries/*.ts → miniprogram/vendor/*.js
node scripts/trim-soundfont.mjs             # 上游 88 键采样 → miniprogram/piano/samples.js + LICENSE.txt
```

两个产物都已提交入库，开发者工具导入即可运行；重建后须把 `vendor/manifest.json` 与采样文件一并提交。采样当前 23 键 / 742 KiB，主包合计约 1.1 MB（上限 2 MB）。

## M-A7 真机补充验证（节拍器 / 钢琴）

- [ ] `wx.createWebAudioContext().decodeAudioData` 能否解码随包 MP3 采样；记录实际采样率、声道数、时长。
- [ ] `AudioBufferSourceNode.playbackRate` 在基础库中的可用范围；移调 ±1 半音的音高准确性。
- [ ] 持续节拍器与钢琴跟唱同时开启时，40ms/200ms 前瞻调度是否有掉拍；退后台再回前台是否重建引擎。
- [ ] BPM 调整后练唱时长、节拍点、评分时间线三者是否同源；导入曲（vendor 计划）同样验证。
- [ ] 采样解码失败 / 宿主无 WebAudio 时，界面是否如实提示而非静默降级或伪造成绩。

## 包体放置说明

裁剪采样放在**主包** `miniprogram/piano/samples.js`，未走分包。原因：微信主包 JS 无法可靠 `require` 分包内 JS（需分包异步化且各宿主行为不一致），而 23 键采样 742 KiB 加上其余代码后主包约 1.1 MB，已在 2 MB 上限内且完全离线可用。此项与原实施计划「裁音域进分包」的实现选择不同，产品边界（离线、无外部依赖、音域覆盖）不变；若后续采样扩容到接近上限，再迁分包并补平台实测。

## 隐私与权限声明

- `scope.record` 用途说明写在 `app.json permission`，与关于页隐私说明一致：本机实时分析、不保存不上传。
- 无网络请求、无统计 SDK、无登录。发布前按微信后台实际要求补隐私接口与备案。
