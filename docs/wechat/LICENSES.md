# 小程序发布包许可清单（随实际包含内容更新）

首版实际包含项：

| 内容 | 来源/版本 | 许可 | 履行方式 |
|---|---|---|---|
| 上游 Dolce 代码与文档 | lodebar2026/dolce（Fork: Jiyu-666/dolce-choir） | MIT，Copyright (c) 2026 lodebar2026 | 仓库根 LICENSE 全文保留；小程序「关于与开源许可」页展示 |
| 合唱扩展（feat/choir-v1） | 本 Fork | 同上游 MIT | 同上 |
| 音分/音准统计逻辑 | src/choir/comparison.ts 移植 | 同上游 MIT | 同上 |
| MPM 基频检测算法 | 按 pitchy 4.1.0（Ian Cleary，0BSD）算法重写，MPM 论文 McLeod & Wyvill | 0BSD | 关于页列名与链接；重写代码保留来源注记 |
| 示例曲《四声部练习曲》 | 本仓库自制（public/choir/demo.musicxml 同内容） | CC0 | 关于页说明 |
| 起音钢琴音色 | 首版为 WebAudio 合成的钢琴式包络音（未分发采样） | 自制 | 无需署名；若后续改分发 FluidR3 采样，须补 Frank Wen CC BY 3.0 署名 |

后续里程碑涉及、尚未纳入发布包的待核实项（沿用 docs/choir/DEPENDENCIES.md 结论）：

| 内容 | 状态 |
|---|---|
| FluidR3 GM 钢琴采样（CC BY 3.0，Frank Wen / MIDI.js） | 导出钢琴 MP3 时纳入，须署名；待 M04 |
| lamejs 1.2.1（LGPL-3.0） | 编入小程序包产生 LGPL 分发义务（提供可重链接模块/源码获取方式）；待 M04 定案 |
| 裁剪版 Bravura 字体（SIL OFL，保留名称待核实） | 五线谱排版时纳入；待 M03/M01 排版验证 |
| musicpp 移植部分注记 | 源码注记待逐处核实；待 M03 |
| qrcode / supabase-js（均 MIT） | 分享里程碑 M06 时纳入 |

来源未核实的资源不使用、不列入发布包；不代用户作授权承诺。
