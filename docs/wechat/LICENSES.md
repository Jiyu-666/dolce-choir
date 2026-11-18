# 小程序发布包许可清单（随实际包含内容更新）

首版实际包含项：

| 内容 | 来源/版本 | 许可 | 履行方式 |
|---|---|---|---|
| 上游 Dolce 代码与文档 | lodebar2026/dolce（Fork: Jiyu-666/dolce-choir） | MIT，Copyright (c) 2026 lodebar2026 | 仓库根 LICENSE 全文保留；小程序「关于与开源许可」页展示 |
| 合唱扩展（feat/choir-v1） | 本 Fork | 同上游 MIT | 同上 |
| 音分/音准统计逻辑 | src/choir/comparison.ts 移植 | 同上游 MIT | 同上 |
| MPM 基频检测算法 | 按 pitchy 4.1.0（Ian Cleary，0BSD）算法重写，MPM 论文 McLeod & Wyvill | 0BSD | 关于页列名与链接；重写代码保留来源注记 |
| 示例曲《四声部练习曲》 | 本仓库自制（public/choir/demo.musicxml 同内容） | CC0 | 关于页说明 |
| 裁剪版 FluidR3 GM 三角钢琴采样 | `public/redist/soundfont/acoustic_grand_piano-mp3.js` 原样再分发、未改编码；由 `scripts/trim-soundfont.mjs` 裁成 23 键（E2–C6，步长 2 半音，742 KiB）→ `miniprogram/piano/samples.js` | **CC BY 3.0**，Frank Wen（FluidR3_GM.sf2），midi-js-soundfonts（Benjamin Gleitzman）转制 | `miniprogram/piano/LICENSE.txt` 收录署名原文并随包分发；关于页列名、许可与来源链接；采样文件头注明来源与 sha256 |
| 起音 / 预备拍合成音 | WebAudio 振荡器合成的短音，未分发采样 | 自制 | 无需署名；采样不可用时「试听旋律」明确标注使用合成音，不冒充钢琴音色 |
| fflate 0.8.3（解压/压缩） | 编入 `vendor/performance.js`（`.dolcechoir` 工程打包/解包）与 `vendor/inflate.js`（PDF FlateDecode 图片流解压） | **MIT**，Copyright (c) 2026 Arjun Barrett | 关于页列名与来源链接；本清单登记；`node_modules/fflate/LICENSE` 全文在仓库依赖中可查 |

后续里程碑涉及、尚未纳入发布包的待核实项（沿用 docs/choir/DEPENDENCIES.md 结论）：

| 内容 | 状态 |
|---|---|
| ~~FluidR3 GM 钢琴采样~~ | **已纳入本版**（见上表），CC BY 3.0 署名已履行；后续 MP3 导出复用同一份采样，不新增义务 |
| lamejs 1.2.1（LGPL-3.0） | 编入小程序包产生 LGPL 分发义务（提供可重链接模块/源码获取方式）；待 M04 定案 |
| 裁剪版 Bravura 字体（SIL OFL，保留名称待核实） | **未随包分发、未加载**：M-A6 混排谱面当前用矢量几何绘制符头/符干/加线、系统字体绘制简谱数字，谱号与调号字形暂缺。接入前须先按 `SPIKE-RESULTS.md` 实测 `wx.loadFontFace` + `measureText`，并履行 OFL 保留名称与随附许可义务 |
| musicpp 移植部分注记 | 源码注记待逐处核实；待 M03 |
| qrcode / supabase-js（均 MIT） | 分享里程碑 M06 时纳入 |

来源未核实的资源不使用、不列入发布包；不代用户作授权承诺。
