# M1 资产草稿编辑导出

Task Contract: harness-task/v1
Task Package Index: required

## 目标

在不接 `/v1/videos`、不加后端的前提下，让 M1 资产库草稿能在 `/studio` 页面编辑、保存到本机并导出 JSON。

## 范围

- 做什么：复用现有 `AssetLibrary` 和 `saveAssetLibrary`，在 `/studio` 增加最小编辑区和导出按钮。
- 不做什么：不做上传、多角色 CRUD、真实生成、后端、数据库、adapter 网络请求。
- 主要风险：把“编辑草稿”膨胀成完整 CMS；本轮只改第一个种子角色/场景/分镜的核心文本字段。

## 预算选择

选择预算：simple

选择理由：一个前端 client component 内完成，复用已有模型和 localStorage 边界，无新增依赖。

## 上下文包（Context Packet）

| ID | 类型 | 路径 | 为什么需要 | 使用者 |
| --- | --- | --- | --- | --- |
| C-001 | project-rule | TARGET:AGENTS.md | 明确 M1、模型中立、非平凡任务走 Harness、不提交密钥 | coordinator |
| C-002 | product-ssot | TARGET:docs/project-context/10-foundation/domain-model.md | 角色卡、场景卡、分镜字段来自领域模型 | coordinator |
| C-003 | milestone | TARGET:docs/project-context/30-roadmap/milestones/m1-consistency-slice/00-overview.md | 资产结构和存储属于 M1 范围 | coordinator |
| C-004 | frontend-rule | TARGET:web/AGENTS.md | Next.js 本地文档优先 | coordinator |
| C-005 | code | TARGET:web/components/studio/m1-asset-workbench.tsx | 本轮唯一代码修改点 | coordinator |

## 步骤

1. 读取项目规则、M1 范围、当前 `/studio` 组件。
2. 在同一 client component 里增加角色卡/场景卡/分镜文本编辑字段。
3. 复用现有保存逻辑写 localStorage。
4. 用浏览器原生 Blob + anchor 下载导出 JSON。
5. 跑 build、Playwright 编辑/保存/导出验证、敏感词扫描、Harness 检查。

## 验收标准

- [x] 不接 `/v1/videos`。
- [x] 不新增依赖。
- [x] `/studio` 能编辑角色卡、场景卡、分镜核心文本字段。
- [x] 保存后 localStorage 存到新值。
- [x] 可导出完整资产库 JSON。
- [x] build 和 Harness check 通过。

## 工作树（Worktree）

- 路径：`G:\My_Project\python\gitlab\产品\zhiying`
- 分支：`master`
- Worker owner：coordinator
- Worker handoff commit required：不适用
- Coordinator integration branch：不适用
- 未使用 worktree 的原因：solo-orchestrator，单文件小改。

## 长程任务判定

- 是否属于长程任务：否
- 若是，合同文件：不适用
- 连续执行权限：不适用
- Stop Condition 摘要：遇到真实模型请求、后端持久化或上传需求即停止。

## 审查判定

- 是否需要对抗性审查：否
- 若是，报告文件：不适用
- Reviewer：self
- No-finding 要求：构建、运行时、敏感词、Harness 检查均无失败。

## 关联

- 相关 Regression Gate：`npm run build --prefix web`；`harness check --profile target-project .`
- 审查报告：不适用
- Generated Ledger：由 lifecycle CLI 同步
- 前置任务：`TASKS/2026-07-02-m1-465cda03`

## 模块关联（启用模块并行时填写）

- Module：不适用
- Step：不适用
- Module Plan：不适用

## 协调者交接（Coordinator，启用模块并行时填写）

- Global sync owner：coordinator
- Global sync status：synced
- Registry update needed：不适用
- Harness Ledger update needed：CLI 同步
- Closeout / Regression update needed：已记录
