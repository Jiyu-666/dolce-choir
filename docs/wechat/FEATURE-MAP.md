# 网页功能 → 微信移植对照表

盘点基准：`feat/choir-v1` @ ae708cd0（代码等同于已验证 36e3b32c）。「首版」指石榴籽练唱器本次交付范围。

## 一、合唱主流程

| 网页功能 | 微信入口 | 可复用模块 | 平台适配 | 验收用例 | 首版 |
|---|---|---|---|---|---|
| 四声部工程设置/声部映射 (T02/T03) | 维护者「制谱」流程（后续） | src/choir/mapping.ts、session.ts | 无 DOM，需 canvas/UI 重写；文件来自 wx.chooseMessageFile | 4part/2×2voice/1part2staff4voice 用例 | 否 |
| 演奏计划 PerformancePlan (T04) | 练唱页计时核心 | src/choir/performance.ts、tempos.ts、transport.ts 概念 | 用 JS 时钟 + WebAudio currentTime；无 AudioContext 离线渲染 | 90→72 BPM 全长 12s | 部分（简化内嵌计划） |
| 混排总谱排版 (T05) | 维护者版式页（后续） | src/choir/layout.ts、engrave/jianpu | 无 DOM/SVG 测量，需 canvas 量字体；Bravura 字体加载方式待验证 | 32 小节分页/缩放 | 否（首版简谱数字行） |
| MP3/MIDI 导出 (T06) | 维护者导出（后续） | src/choir/audioexport.ts、piano.ts、vendor lamejs | Worker 可用；WebAudio 解码、文件写出走 FileSystemManager；lamejs LGPL 义务见 LICENSES | 4MP3+4MIDI ZIP 第三方可开 | 否 |
| 练唱走带 (T07) | 练唱页 | transport.ts 状态机概念 | wx.createWebAudioContext 调度；后台暂停 | 预备拍/暂停恢复/循环 | 部分（起音+跟唱，无循环/预备拍配置） |
| 麦克风采集 (T08) | 练唱页录音 | pitch.ts 常数与帧状态机 | RecorderManager.onFrameRecorded PCM；实际格式/采样率待 M01a 实测登记 | 合成信号过同链验证 | 是 |
| 音准节奏统计 (T09) | 练唱反馈/总结 | comparison.ts 音分/状态/覆盖率 | 纯逻辑直接移植 | 唱准/偏高/低八度/静音/稀疏覆盖 | 是（音准覆盖；节奏起音统计列后续） |
| 移动端练唱页 (T10) | 小程序页面 | practice/standalone 交互概念 | 原生 WXML/WXSS | 360px 首屏可见首行音符 | 是 |
| 分享发布/撤销 (T11) | 分享卡片/小程序码（后续） | share-* 契约 | 启动参数 query/scene 非 URL fragment；服务端同契约 | 创建/匿名读/撤销/越权 | 否 |
| 部署 (T12) | 微信开发者工具上传/提审（后续） | — | AppID/类目/备案/隐私接口待配置 | 提审通过 | 否 |

## 二、网页其余用户功能盘点

| 网页功能 | 微信计划 | 首版 |
|---|---|---|
| MusicXML 导入 | 维护者导入（wx.chooseMessageFile） | 否 |
| 图片/PDF 识谱与校对 (OMR) | 待 M01 验证 WASM/模型加载后定方案 | 否 |
| 123/jpwabc/ABC 文本谱编辑 | 不移植（维护者制谱以 MusicXML/识谱为主） | 否 |
| 草稿保存/重开 (.dolcechoir) | 维护者工程页 | 否 |
| 试听（钢琴播放） | 练唱起音/跟琴 | 部分（起音） |
| 总谱/单声部显示缩放 | 练唱看谱 | 部分（单声部简谱） |
| PDF/PNG 谱面导出 | 维护者导出 | 否 |
| 旧 .dolce 读取 | 维护者导入兼容 | 否 |

## 三、首版删减说明（待用户决定是否在后续里程碑补回）

以下用户功能在小程序首版不提供，维护者仍需网页完成：识谱（图片/PDF）、制谱与声部映射、版式调整、谱面导出、四份 MP3/MIDI 导出、练习发布与撤销、工程保存重开。影响：维护者日常发布仍依赖网页 + Supabase；团员在小程序内只能使用内置示例曲。恢复路径：按 PLAN.md 里程碑 M02–M06 推进。
