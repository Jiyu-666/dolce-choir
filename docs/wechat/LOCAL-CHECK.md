# 小程序本地静态自检报告

> 由 `node scripts/verify-wechat.mjs` 生成，每次复跑覆盖本文件。
> 生成时间：2026-11-07T16:39:58.007Z
> **范围声明**：这是源码与配置的静态检查，**不等于**微信开发者工具原生编译、模拟器运行、真机运行或性能验证；后者见 `SPIKE-RESULTS.md` 与 `RUNNING.md` 的真机清单，当前仍未执行。

## 结果总览

| 项 | 结果 |
| --- | --- |
| 检查通过项 | 186 |
| 失败 | 0 |
| 警告（外部条件 / 可选文件） | 2 |
| 主包体积（含目录内文档，随文档增补微变） | 1.06 MB / 2 MB |
| JS / JSON / WXML / WXSS 文件数 | 36 / 16 / 10 / 11 |
| app.json 注册页面数 | 10 |

| 检查项 | 通过数 | 失败数 |
| --- | --- | --- |
| JS 语法 | 36 | 0 |
| JSON 解析 | 16 | 0 |
| 页面文件 | 20 | 0 |
| 工程根 | 4 | 0 |
| WXML 标签配对 | 10 | 0 |
| WXML 事件绑定 | 35 | 0 |
| WXML 资源 | 0 | 0 |
| require 路径 | 47 | 0 |
| 跳转目标 | 16 | 0 |
| 自定义组件 | 0 | 0 |
| 许可 | 1 | 0 |
| 品牌文案 | 1 | 0 |

## 失败明细

无。

## 警告（未覆盖 / 外部条件）

- **工程配置**：project.config.json 仍是 touristappid；WorkBuddy 预览可用，但微信开发者工具打开与真机预览需要真实 AppID
- **IDE**：未检测到微信开发者工具 CLI（/Applications 与 ~/Applications 默认位置）；未执行原生编译、模拟器与真机调试
- **运行时能力**：录音 PCM 帧、WebAudio MP3 解码、`canvas type="2d"` 同层渲染与滚动、`wx.loadFontFace`、`WXWebAssembly` 外部 `.wasm`、分包与下载域名、真机音频延迟，静态检查均无法判定，状态见 `SPIKE-RESULTS.md`。
- **原生编译**：未检测到微信开发者工具 CLI，未执行 WXML/WXSS 编译、模拟器与真机调试。

## 复跑

```bash
node scripts/verify-wechat.mjs
node --test "tests/wechat/*.test.cjs"
npm test
```

