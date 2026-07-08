# Harness Ledger

## Purpose

Generated canonical task lifecycle index. Humans should use the Dashboard for current status; agents should use `task-list`, `task-index`, or this generated ledger for low-cost lookup.

This file is not a hand-written work log. Do not edit lifecycle rows manually. Update task-local facts (`task_plan.md`, `progress.md`, `review.md`, `lesson_candidates.md`, closeout / walkthrough evidence), then run `harness governance rebuild --archive --apply`.

Repo Governance / CI-CD changes remain routed through their reference standards and task evidence. Regression gates, delivery sequencing, cadence rules, closeout contracts, and module ownership remain in their dedicated governance files until explicitly replaced by equivalent scanner-supported facts.

## Active Ledger

| ID | Scope | Module | Task | State | Queues | Plan | Review | Lessons Check | Closeout | Residual | Updated |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| HL-YYYY-MM-DD-001 | task | none | Short operational title | planned | none | {{paths.harnessRoot}}/planning/tasks/.../task_plan.md | pending | pending | pending | none | YYYY-MM-DD |
| HL-2026-07-02-harness-a0ccc6c4 | task | none | 初始化项目 Harness | closed | none | coding-agent-harness/planning/tasks/2026-07-02-harness-a0ccc6c4/task_plan.md | pending | pending | pending | Harness 初始化完成：zh-CN/core/solo-orchestrator；Chatfire 文档已摄取为 integration/external-context；build 与 harness check 通过；README/docs/web 初始项目基线仍未提交，作为 R-001 残余。 | 2026-07-02 |
| HL-2026-07-02-item-6cd3b27a | task | none | 首页首屏与移动端设计调整 | closed | none | coding-agent-harness/planning/tasks/2026-07-02-item-6cd3b27a/task_plan.md | pending | pending | pending | 首页响应式调整完成：桌面端保留 prompt 创作入口，移动端简化为主视觉 + 单 CTA；build 与截图检查通过；baseline 未提交导致 lifecycle CLI 写域检查阻塞，任务材料手工补齐。 | 2026-07-02 |
| HL-2026-07-02-m1-465cda03 | task | none | M1 角色卡场景卡最小数据结构 | closed | none | coding-agent-harness/planning/tasks/2026-07-02-m1-465cda03/task_plan.md | pending | pending | pending | 完成 M1 G1：模型中立的角色卡/场景卡/参考图/分镜引用包类型、种子数据、本地 localStorage 边界与 /studio 验证面；构建和运行时截图验证通过 | 2026-07-02 |
| HL-2026-07-03-m1-37647c7d | task | none | M1 资产草稿编辑导出 | closed | none | coding-agent-harness/planning/tasks/2026-07-03-m1-37647c7d/task_plan.md | pending | pending | pending | 完成 /studio 资产草稿编辑、保存到本机、导出 JSON；未接 /v1/videos；build、Playwright、敏感词扫描通过 | 2026-07-03 |
| HL-2026-07-03-m1-ebff78bb | task | none | M1 轻量分镜板 | closed | none | coding-agent-harness/planning/tasks/2026-07-03-m1-ebff78bb/task_plan.md | pending | pending | pending | 完成 M1 轻量分镜板：本地分镜选择、上移、下移、复制，验证构建与页面冒烟均通过；未做画布、未接 /v1/videos。 | 2026-07-03 |
| HL-2026-07-05-m1-ux-3c24e6f2 | task | none | M1 快选候选与结果抽屉 UX | closed | none | coding-agent-harness/planning/tasks/2026-07-05-m1-ux-3c24e6f2/task_plan.md | pending | pending | pending | M1 quick-pick mock drawer completed; build passes and closeout docs are filled. | 2026-07-06 |
| HL-2026-07-05-ui-5a3b2bae | task | none | 项目总览页 UI 原型 | active | none | coding-agent-harness/planning/tasks/2026-07-05-ui-5a3b2bae/task_plan.md | pending | pending | pending | 截图验证：首页可通过 dev server 打开；Playwright/Chrome 生成截图，浏览器控制台错误 0；生产 build 本地仍卡在 Next/Turbopack optimized production build 阶段 | 2026-07-05 |
| HL-2026-07-06-item-47ff39a3 | task | none | 对齐小云雀画布细节 | planned | none | coding-agent-harness/planning/tasks/2026-07-06-item-47ff39a3/task_plan.md | pending | pending | pending | task registered by CLI | 2026-07-06 |
| HL-2026-07-07-3d-fdcdeee9 | task | none | 3D导演台完整宿主接入 | closed | none | coding-agent-harness/planning/tasks/2026-07-07-3d-fdcdeee9/task_plan.md | pending | pending | pending | 完成 /create 3D导演台完整宿主接入：director 节点、iframe 子应用、postMessage 参考帧回写、静态发布 storyai-3d-director-desk，并通过 npm run build --prefix web 与 harness check。 | 2026-07-07 |
| HL-2026-07-08-3d-a2ce6c56 | task | none | 3D导演台数据接入体验 | active | none | coding-agent-harness/planning/tasks/2026-07-08-3d-a2ce6c56/task_plan.md | pending | pending | pending | 实现 3D导演台数据接入体验：主画布把角色/场景输入和场景图同步给 iframe，Host 顶栏显示输入/场景/输出目标，截图回传写入节点 preview/config。 | 2026-07-08 |
| HL-2026-07-08-item-5a86e4e4 | task | none | 导演台参考帧接入视频节点 | closed | none | coding-agent-harness/planning/tasks/2026-07-08-item-5a86e4e4/task_plan.md | pending | pending | pending | 完成导演台参考帧接入视频节点：截图回传后会同步到可达视频节点的 preview/config。 | 2026-07-08 |
| HL-2026-07-08-3d-3c145536 | task | none | 视频节点显示3D参考帧 | active | none | coding-agent-harness/planning/tasks/2026-07-08-3d-3c145536/task_plan.md | pending | pending | pending | 视频节点 Inspector 增加 3D 参考帧条；生成按钮在有导演台参考帧时显示带 3D 参考生成。 | 2026-07-08 |
| HL-2026-07-08-item-ad3417c7 | task | none | 对齐竞品的创作入口栏 | active | none | coding-agent-harness/planning/tasks/2026-07-08-item-ad3417c7/task_plan.md | pending | pending | pending | 开始基于本地竞品截图审计优化 /create 创作入口栏；只动 xyq-create-flow.tsx 和任务材料。 | 2026-07-08 |

## Field Rules

- `Scope`: `task` for root planning tasks, `module` for module-local tasks.
- `Module`: module key, or `none`.
- `Queues`: scanner-derived lifecycle queues; query with `harness task-list --queue`.
- `Review`, `Lessons Check`, `Closeout`, and `Residual`: scanner-derived summaries and routes. Detailed evidence stays in task-local files.
- `Updated`: generation date, not a manual edit timestamp.

## Legacy Tables

`Feature-SSoT.md` and `Private-Feature-SSoT.md` are legacy task lifecycle projections. Current Harness versions archive them during `harness governance rebuild --archive --apply` and do not regenerate them.

