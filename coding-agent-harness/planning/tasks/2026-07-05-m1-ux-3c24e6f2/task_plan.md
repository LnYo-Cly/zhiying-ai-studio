# M1 快选候选与结果抽屉 UX

Task Contract: harness-task/v1
Task Package Index: required

## 目标

把 `/studio` 的 quick-pick 结果区做成一个可直接评审的前端 mock：候选卡、参考图钉、尾帧对比、采用 / 重抽和键盘切换都能跑通。

## 范围

- 做什么：`web/components/studio/m1-asset-workbench.tsx` 的结果抽屉、`web/lib/zhiying/asset-model.ts` 的参考包复用、progress 记录
- 不做什么：`/v1/videos`、后端接入、真实模型打分、账号/支付、工作流重构
- 主要风险：无；本地生产构建已通过，后续改 UI 只需常规回归

## 预算选择

选择预算：simple

选择理由：单页 UI slice，主要是前端状态和布局，不需要拆成多轮重工。

## 上下文包（Context Packet）

| ID | 类型 | 路径 | 为什么需要 | 使用者 |
| --- | --- | --- | --- | --- |
| C-001 | code | TARGET:web/components/studio/m1-asset-workbench.tsx | 结果抽屉的实际实现位置 | worker |
| C-002 | code | TARGET:web/lib/zhiying/asset-model.ts | 参考包和资产结构复用来源 | worker |
| C-003 | code | TARGET:web/lib/zhiying/asset-fixtures.ts | 候选内容和参考钉数据来源 | worker |
| C-004 | report | TARGET:coding-agent-harness/planning/tasks/2026-07-05-m1-ux-3c24e6f2/progress.md | 当前进度、验证阻塞和残余 | coordinator |

## 步骤

1. 读取现有 asset/reference package 流和 fixtures，确认结果抽屉不需要额外后端数据
2. 落地候选卡、参考图钉、尾帧对比、采用 / 重抽、键盘快捷键这些最小交互
3. 记录验证结果；如果构建仍卡死，就把阻塞写入 progress，不假装 gate 已通过

## 验收标准

- [ ] 结果抽屉能展示 3 个 mock 候选
- [ ] 候选切换、采用、重抽都能改变本地状态
- [ ] 参考图钉与上镜尾帧对比能从当前 asset package 派生
- [ ] progress.md 写明验证结果和残余，不把未验证内容记成已完成

## 工作树（Worktree）

- 路径：不适用
- 分支：当前工作分支
- Worker owner：coordinator
- Worker handoff commit required：no
- Coordinator integration branch：不适用
- 未使用 worktree 的原因：单人早期仓，这个 UI slice 小，直接在当前分支上做最短闭环

## 长程任务判定

- 是否属于长程任务：否
- 若是，合同文件：`long-running-task-contract.md`
- 连续执行权限：不适用
- Stop Condition 摘要：一旦生产构建/本地验证继续卡死，就先停下来做记录，不把未验证状态写成完成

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
- Global sync status：n/a
- Registry update needed：不适用
- Harness Ledger update needed：`coding-agent-harness/planning/tasks/2026-07-05-m1-ux-3c24e6f2/task_plan.md`, `progress.md`, closed
- Closeout / Regression update needed：`progress.md` 已补 build passed 记录
