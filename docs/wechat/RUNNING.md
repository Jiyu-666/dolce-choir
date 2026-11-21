# 运行微信小程序

## 微信开发者工具

导入 [miniprogram/](../../miniprogram/) 目录。项目配置里的 `miniprogramRoot` 指向该目录本身，生成的 CommonJS 包和内置谱已入库。游客 AppID 用于本地调试，真实设备预览、上传和提审使用实际项目配置。

从首页打开「选曲练唱」、导入谱子或拍照识谱。查看四声部谱面后可直接选择声部进入练习。钢琴、节拍器、速度和音准反馈都在练习设置中。

工具栏普通编译下拉可直达首页、选曲、内置示例曲练唱、混排总谱与平台能力探测页。设备证据填入 [SPIKE-RESULTS.md](SPIKE-RESULTS.md)，当前功能状态见 [STATUS.md](STATUS.md)。

## 本地回归

在仓库根目录使用 Node 22。

```bash
npm ci
npm test --prefix miniprogram
npm run verify --prefix miniprogram
npm test
npm run typecheck
npm run build
```

小程序测试使用模拟 wx 宿主，静态检查生成 [LOCAL-CHECK.md](LOCAL-CHECK.md)。有改动涉及共享模块或公开示例谱时，重建适配产物并一起提交。

```bash
node scripts/build-wechat-vendor.mjs
```

## 设备验收

- 数据：选聊天中的谱文件、打开与返回、长 PDF 页序、低内存表现、实际导出与重新打开。
- 显示：同一曲目的五线谱与混排、歌词、全页滚动、字号调整、导出页数和完整音符。
- 音频：PCM 实际格式与帧长、MP3 解码及采样变速、强弱拍、后台恢复、关闭录音反馈或拒绝权限后跟谱。
- 记录：设备型号、系统、微信及基础库版本、样例版本、耗时和结果。自动化检查与开发者工具、真机结果分别登记。
