# 项目总览页 UI 原型

Task Contract: harness-task/v1
Task Package Index: required

## 目标

把知影首页和 `/create` 画布做成一条完整、可用、风格统一的前端创作入口，延续当前的“小云雀入口 + Liblib 画布”方向。

## 范围

- 做什么：首页首屏、创作入口、暗色画布、节点菜单、参数 dock、移动端收口、截图验证
- 不做什么：后端、账号、credits、支付、真实视频生成、复杂工作流引擎
- 主要风险：页面越改越像两个产品拼贴；Next/Turbopack 本地验证偶发卡死

## 预算选择

选择预算：simple

选择理由：当前是单人、单仓、单页面族的 UI slice，适合直接在现有分支上做最短闭环。

## 上下文包（Context Packet）

| ID | 类型 | 路径 | 为什么需要 | 使用者 |
| --- | --- | --- | --- | --- |
| C-001 | code | TARGET:web/app/page.tsx | 首页入口和首屏结构 | worker |
| C-002 | code | TARGET:web/components/home/xyq-home.tsx | 首页视觉与交互 | worker |
| C-003 | code | TARGET:web/app/create/page.tsx | 画布页路由与 prompt 入口 | worker |
| C-004 | code | TARGET:web/components/create/xyq-create-flow.tsx | 节点画布、菜单和交互细节 | worker |
| C-005 | report | TARGET:coding-agent-harness/planning/tasks/2026-07-05-ui-5a3b2bae/progress.md | 当前进度、验证结果和残余 | coordinator |

## 步骤

1. 先把首页做成清晰入口：标题、prompt、模式、CTA、作品卡
2. 再把 `/create` 做成稳定可点的专业画布：节点、菜单、连线、参数面板
3. 最后补移动端和验证截图，把能继续迭代的基线固定下来

## 验收标准

- [ ] 首页和画布页在视觉上同属一个产品，不割裂
- [ ] 核心入口和关键节点交互都能点击并反馈状态
- [ ] 移动端不会直接炸版，至少保留核心入口和关键操作
- [ ] progress.md 里有可追溯的验证结果和残余

## 工作树（Worktree）

- 路径：不适用
- 分支：当前工作分支
- Worker owner：coordinator
- Worker handoff commit required：no
- Coordinator integration branch：不适用
- 未使用 worktree 的原因：这次是单人直接改 UI，且任务粒度小，不值得单独起 worktree

## 长程任务判定

- 是否属于长程任务：否
- 若是，合同文件：`long-running-task-contract.md`
- 连续执行权限：不适用
- Stop Condition 摘要：如果再往下改会把首页/画布结构推翻，就停下来先做评审，不继续盲改

## 审查判定

- 是否需要对抗性审查：否
- 若是，报告文件：`review.md`
- Reviewer：不适用
- No-finding 要求：不适用

## 关联

- 相关 Regression Gate：`npm run build --prefix web`
- 审查报告：不适用
- Generated Ledger：由 lifecycle CLI / `harness governance rebuild` 重建
- 前置任务：无

## 模块关联（启用模块并行时填写）

- Module：不适用
- Step：不适用
- Module Plan：不适用

## 协调者交接（Coordinator，启用模块并行时填写）

- Global sync owner：coordinator
- Global sync status：pending-coordinator-pass
- Registry update needed：不适用
- Harness Ledger update needed：`coding-agent-harness/planning/tasks/2026-07-05-ui-5a3b2bae/task_plan.md`, `progress.md`, closeout pending
- Closeout / Regression update needed：后续如继续微调首页或画布，再补一轮截图验证
