# 石榴籽练唱器 · 微信小程序

首版主流程是团员导入准备好的 PDF 五线谱，校对识别结果，选择五线谱或简谱＋五线谱、导出谱面，再选声部跟唱。完整范围和验收标准见下表。

| 要找的内容 | 入口 |
| --- | --- |
| 首版范围、顺序与验收条件 | [PLAN.md](PLAN.md) |
| 代码分层、数据流与模块入口 | [ARCHITECTURE.md](ARCHITECTURE.md) |
| 当前做到了哪一步 | [STATUS.md](STATUS.md) |
| 开发者工具导入与测试 | [RUNNING.md](RUNNING.md) |
| 设备能力记录和第三方许可 | [SPIKE-RESULTS.md](SPIKE-RESULTS.md) · [LICENSES.md](LICENSES.md) |
| 旧版交付与迁移记录 | [archive/](archive/README.md) |

小程序运行目录是 `miniprogram/`。网页版及桌面版从仓库根目录构建，共享 TypeScript 音乐核心在 `src/`。代码复用边界及上游来源见 [架构说明](ARCHITECTURE.md)。
