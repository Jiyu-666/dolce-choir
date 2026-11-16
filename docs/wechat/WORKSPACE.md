# 共享开发目录

更新于 2026-11-16，北京时间。迁移起点为 4635b202。ZCode、Codex、WorkBuddy 共用 /Users/goodluck/project/dolce-choir，当前开发分支为 feat/wechat-zcode。微信开发者工具导入 miniprogram/。WorkBuddy 本地预览卡的 localDir 已更新为该目录。

| 内容 | 新位置 |
|---|---|
| 唯一活动代码及 Git 仓库 | /Users/goodluck/project/dolce-choir |
| 微信小程序 | miniprogram/ |
| 网页版及共享音乐模块 | src/ |
| 接力工单 | docs/wechat/ZCODE-HANDOFF.md |
| 示例、音轨及交付说明 | deliverables/ |
| 本地测试日志、历史 Git 元数据及旧运行资料 | .local/ |
| 历史本地 Supabase 数据及本地凭据 | .local/web-run/ |

三个旧开发副本的已提交历史已保留在共享仓库的分支中。原 WorkBuddy 与网页仓库的 Git 元数据另保存在 .local/history/。清理前检查了旧工作树无未提交修改、提交树与共享仓库对应提交一致、依赖锁文件一致。删除了旧工作树的重复受控文件、重复 node_modules 和 npm/Deno/Supabase 下载缓存。数据库及运行证据保留，包含凭据的 .local/ 仅供本机使用，已被 Git 忽略。后续启动本地后端按 RUNNING.md 在新路径初始化运行环境，历史数据库目录保持归档。

2026-11-16 迁移验证结果：
- 微信 Node 测试 99/99 通过。
- 网页默认 Vitest 测试 83/83 通过，无超时参数调整。
- TypeScript 严格检查通过。
- 活动仓库 Git 对象连通性检查通过。
- 旧 Codex 开发目录为空，旧 WorkBuddy 会话目录已移出原位置。
- 保持原小程序 AppID 和名称，预览卡路径更新已核对；迁移后的 WorkBuddy 应用界面预览和真实设备验证需在各工具重新打开目录后进行。

ZCode 与 Codex 打开仓库根目录。WorkBuddy 使用同一目录中验收过的提交，微信导入路径为 miniprogram/。交接时记录 HEAD 和工作树状态，由当前负责人写入业务代码。旧副本的位置及清理明细保存在 .local/migration-2026-11-16.json。WX-01 已于 2026-11-16 交付（提交 75a11c19、c17e3695，回执见 miniprogram/PROJECT-STATUS.md 第 0 节第 6 段），后续按调度表进入 WX-02 平台能力实测。
