# LibTV 画布证据 — 2026-08-31（补采轮）

- Source: `https://www.liblib.tv/canvas?guideSource=home-feature-grid&spaceId=6913007&projectId=530090db93354be6a4f67895f8340d1c`（测试画布，采集时遗留 6 个上轮测试节点，**收尾已全部删除，恢复 0 节点**）
- 真实工程：`https://www.liblib.tv/canvas?spaceId=6954021&projectId=99536a35439d4cf0bc059e4fbce38d1b`（《火了之后》- 副本，32 节点，只读取证，未做任何改动）
- 方法：登录态 Chrome DevTools MCP。规格结论见 `docs/research/canvas-competitor-dom-teardown-2026-08-30.md` §15–§20.1。

| 文件 | 内容 | 对应章节 |
| --- | --- | --- |
| 01-add-node-menu.png | 添加节点菜单全貌（9 项 + 添加资源区） | §15 |
| 02-submenu-script.png | `脚本›` 子菜单：脚本(NEW) + 脚本·旧版(Beta) | §15 |
| 03-submenu-material.png | `素材库›` 子菜单：风格库 + 特效库 | §15 |
| 04-storyboard-view.png | 故事板视图（测试画布：音频/文本/图片/视频四列） | §16 |
| 05-panel-material-library.png | 素材库左侧 assetboard 面板 | §15/§17 |
| 06-real-project-workflow.png | 真实工程工作流视图（视口裁剪仅 4 节点可见） | §16 |
| 07-real-project-storyboard.png | 真实工程故事板（三列 24 资产条目） | §16 |
| 08-real-project-full-canvas.png | 真实工程 32 节点全量（zoom 0.1） | §11/§16 |
| 09-left-panel-material.png | 素材库面板（assetboard 展开态） | §17 |
| 10-left-panel-character.png | 角色库居中模态（精选区四联预览 + 横滚卡） | §18 |
| 10b-state-check.png | 角色库关闭后状态对照 | §18 |
| 11-asset-manager.png | 资产管理入口条（收起态） | §17 |
| 11-asset-manager-open.png | 资产管理「画布」页签（画布元素清单） | §17 |
| 12-assetboard-assets-tab.png | 资产管理「资产」页签（个人/Agent 域） | §17 |
| ~~13-auto-layout-snap.png~~ | **缺失**：截图工具在布局动画期超时失败；auto-layout 坐标证据以 §20.1 数字记录为准（6 节点 mod12 全 0） | §20.1 |
| 14-canvas-restored-empty.jpeg | 清场终态：0 节点 / 0 边自证 | §20.1 |

副作用声明：测试画布触发过一次「整理画布」auto-layout（已点「保留」）并删除 6 个上轮遗留测试节点（含本轮之前会话遗留）；真实工程零改动。生成中/失败态未采——需真实生成消耗额度，未获授权。
