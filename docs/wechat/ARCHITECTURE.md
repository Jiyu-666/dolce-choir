# 微信小程序代码架构

## 目录与职责

| 入口 | 职责 |
| --- | --- |
| `src/model/`、`src/score/` | ScoreDoc、MusicXML 读写、音乐语义、拍秒时钟。 |
| `src/staffomr/`、`src/outlineomr/`、`src/rasteromr/`、`src/omrkit/` | 网页／桌面版的矢量、转曲、位图识谱与 PDF 输入适配。是微信五线谱识别的复用来源。 |
| `src/mixed/`、`src/layout/`、`src/pdflayout/` | 上游五线谱／混排布局、可绘制页面模型与输出适配。 |
| `src/choir/` | SATB 映射、统一 PerformancePlan、工程、钢琴、练习与网页分享。数据契约见 [CONTRACTS.md](../choir/CONTRACTS.md)。 |
| `src/wechat/entries/`、`scripts/build-wechat-vendor.mjs` | 将小程序用到的共享 TypeScript 构建为 CommonJS，并从公开 MusicXML 样例生成内置谱。生成文件包括 `miniprogram/vendor/`、`miniprogram/data/demo-xml.js` 和 `miniprogram/data/demo-catalog.js`。 |
| `miniprogram/pages/` | 原生 WXML/WXSS 页面。首页导航；导入和声部确认；查看谱面；练唱和结果。 |
| `miniprogram/utils/` | 现有微信文件系统、Canvas、WebAudio 与录音适配，以及页面消费的视图数据。 |
| `miniprogram/utils/cloud-omr.js`、`cloudfunctions/omr-pdf/` | PDF 导入时按需连接云端识谱。领用当前用户的上传路径、识别并清理临时文件，结果以本地草稿保存。导入页可切换至本机扫描。 |
| `tests/choir/`、`tests/browser/`、`tests/wechat/` | 共享音乐语义、网页功能和模拟 wx 宿主的测试。设备结果单列。 |

## 当前数据流

```text
内置 MusicXML / 导入 MusicXML / .dolcechoir 工程
  → ScoreDoc + 明确的四声部映射
  → compilePerformance + TempoClock
  → 起音、钢琴、节拍、走带与练习反馈
```

`miniprogram/utils/songmodel.js` 归一化导入数据，`songplan.js` 调用共享投影与演奏计划，`songstore.js` 接微信本地存储。谱面预览由 `scoredata.js`、`scorelayout.js`、`scorerender.js` 提供。当前预览消费简化的练习音符视图，正式谱面需要从 ScoreDoc 读取歌词、休止、记号、谱号、调号以及原始版面语义。

现有 `pdfimage.js` 只提取有限类型的扫描页内嵌图。旧 `omr.js` 是单行印刷简谱模板分类器。它们可以作为旧功能入口，五线谱 PDF 由上游识谱引擎的适配承担。

## 首版实现边界

- PDF 输入适配负责文件、页序、页图和文字／路径对象。识谱核心保留源页和音符位置，输出使用现有 MusicXML 写出端。解析从现有 XML parser 进入 ScoreDoc。
- 五线谱和混排共用排版请求。预览与导出复用页面绘制结果，纸张分页和屏幕缩放由各自适配层处理。曲中调号、歌词、力度、弱起、反复等从谱面语义读取。
- 目标排练谱优先接 `staffomr/song.ts::recognizeStaffDoc`。该入口接收 PDF 页面对象和共享字形字典，微信适配需验证文字、轮廓、页几何和资源分包。源谱保留钢琴与分部；练习只消费已明确确认的人声目标。浏览器 PDF、Canvas、Worker 和 WASM 的能力需要微信设备实测。当前 `touristappid` 是游客工程配置。
