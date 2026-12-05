# 示例工作流便携包（`.zhiying.json`）

本目录提供可直接导入知影无限画布的标准工作流便携包（`format: "zhiying-workflow"`, `version: 1`），包含节点拓扑、语义连线与配套世界书规则，模型中立且不含任何私钥或本地路径。

## 如何导入体验（10 秒上手）

1. 启动知影并进入画布页面（`http://localhost:3000/canvas?new=1`）。
2. 点击顶部项目名称右侧的 **`∨`（画布菜单）** → 选择 **`导入工作流`**。
3. 选取本目录中的任意 `.zhiying.json` 文件，画布将自动载入完整节点与世界书并适配视口（支持 `Ctrl+Z` 一键撤销）。

## 示例清单

| 文件 | 适用场景 | 包含内容 |
| --- | --- | --- |
| [`comic-drama-starter.zhiying.json`](./comic-drama-starter.zhiying.json) | 竖屏漫剧 / 角色一致双镜试拍 | 角色三视图锚点 + 场景锚点 + 2 镜 480P 草稿试拍链 + 世界书硬规则 |
| [`dialogue-scene-starter.zhiying.json`](./dialogue-scene-starter.zhiying.json) | 双人对话过肩镜短剧 | 双角色锚点 + 剧本分场 + 正反打首帧与视频试拍链 + 世界书设定 |

## 分享你自己的工作流

在画布顶部菜单点击 **`导出工作流`** 即可生成标准 `.zhiying.json` 便携包（自动清洗本地会话态与临时生成状态），欢迎在 PR 或 Issue 中分享给社区。
