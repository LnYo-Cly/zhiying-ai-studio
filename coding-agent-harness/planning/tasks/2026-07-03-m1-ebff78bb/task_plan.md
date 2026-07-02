# M1 轻量分镜板

Task Contract: harness-task/v1
Task Package Index: required

## 目标

在现有 `/studio` local-first 资产工作台中增加轻量分镜板，使 M1 可以围绕选中分镜编辑、查看引用包、调整顺序和复制镜头。

## 范围

- 做什么：修改 `web/components/studio/m1-asset-workbench.tsx`；新增分镜板 UI；新增 `selectedShotId`；让当前分镜驱动草稿编辑和 `buildGenerationReferencePackage`；提供上移、下移、复制操作。
- 不做什么：不做无限画布、拖拽库、后端、数据库、上传、`/v1/videos`、Chatfire、Seedance/Kling 网络请求。
- 主要风险：轻量分镜板容易被扩大成完整画布；重排后首尾帧引用暂不自动重算；复制会继承源镜头的引用关系。

## 预算选择

选择预算：simple

选择理由：本任务只在一个现有前端组件内增加本地交互，不新增依赖、不改 API、不跨模块。

## 上下文包（Context Packet）

| ID | 类型 | 路径 | 为什么需要 | 使用者 |
| --- | --- | --- | --- | --- |
| C-001 | code | TARGET:web/components/studio/m1-asset-workbench.tsx | 当前工作台实现位置，也是本轮唯一业务代码改动点 | coordinator |
| C-002 | code | TARGET:web/lib/zhiying/asset-model.ts | 确认 `StoryboardShotId`、`StoryboardShot` 与引用包构建边界 | coordinator |
| C-003 | docs | TARGET:docs/project-context/10-foundation/domain-model.md | 确认分镜是主工作面，资产注入是 M1 重点 | coordinator |
| C-004 | docs | TARGET:docs/project-context/30-roadmap/milestones/m1-consistency-slice/00-overview.md | 确认 M1 只做一致性垂直切片，不做完整工作台 | coordinator |

## 步骤

1. 读取项目入口、前端规则、领域模型和 M1 里程碑，确认“不做画布、不接 videos”。
2. 创建并启动 Harness simple task。
3. 在现有工作台实现分镜选择、上移、下移、复制，并让引用包跟随当前分镜。
4. 运行构建、页面冒烟、console 检查、敏感词扫描和 Harness check。
5. 写入 progress/walkthrough/lesson candidates 并关闭任务。

## 验收标准

- [x] `/studio` 有轻量分镜板，能选择当前分镜。
- [x] 当前分镜编辑区和 Adapter JSON 跟随选择变化。
- [x] 分镜可上移/下移，`index` 会归一化。
- [x] 分镜可复制，并选中新副本。
- [x] 没有新增外部 API 请求、后端、数据库或依赖。
- [x] `npm run build --prefix web` 通过。

## 工作树（Worktree）

- 路径：当前工作树 `G:\My_Project\python\gitlab\产品\zhiying`
- 分支：`master`
- Worker owner：coordinator
- Worker handoff commit required：不适用
- Coordinator integration branch：不适用
- 未使用 worktree 的原因：solo-orchestrator + simple 单文件前端切片，无并行 worker。

## 长程任务判定

- 是否属于长程任务：否
- 若是，合同文件：不适用
- 连续执行权限：不适用
- Stop Condition 摘要：如果需求升级到真实画布、服务端持久化或生成 API，停止另开任务。

## 审查判定

- 是否需要对抗性审查：否
- 若是，报告文件：不适用
- Reviewer：self
- No-finding 要求：自查确认未接 `/v1/videos`、未新增依赖、未改变模型中立资产结构。

## 关联

- 相关 Regression Gate：`npm run build --prefix web`；`harness check --profile target-project .`
- 审查报告：不适用；结论写入 `walkthrough.md`
- Generated Ledger：由 lifecycle CLI / `harness governance rebuild` 重建
- 前置任务：`2026-07-03-m1-37647c7d`（M1 资产草稿编辑导出）

## 模块关联（启用模块并行时填写）

- Module：不适用
- Step：不适用
- Module Plan：不适用

## 协调者交接（Coordinator，启用模块并行时填写）

- Global sync owner：coordinator
- Global sync status：n/a
- Registry update needed：不适用
- Harness Ledger update needed：由 CLI 同步
- Closeout / Regression update needed：`walkthrough.md`、`progress.md` 已更新
