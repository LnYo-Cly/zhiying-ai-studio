# M1 角色卡场景卡最小数据结构

Task Contract: harness-task/v1
Task Package Index: required

## 目标

为 M1 建立前端可执行的规范资产模型和本地草稿边界，让后续 Seedance/Kling adapter 可以从同一份角色卡、场景卡、参考图和分镜生成模型中立引用包。

## 范围

- 做什么：新增 `web/lib/zhiying/` 资产类型、种子数据和 localStorage 序列化；新增 `/studio` 验证面；把首页 CTA 链到 `/studio`。
- 不做什么：不创建 `backend/`，不接真实 Chatfire API，不实现上传/对象存储，不写数据库迁移，不做支付/用户/credits。
- 主要风险：过早把 Seedance/Kling 私有字段写入核心模型；本轮用 local-first 草稿避免后端过度设计。

## 预算选择

选择预算：simple

选择理由：这是 M1 第一个窄切片，目标是可构建的前端模型边界和验证页，不涉及后端、真实外部 API、并发 worker 或独立 review 包。

## 上下文包（Context Packet）

| ID | 类型 | 路径 | 为什么需要 | 使用者 |
| --- | --- | --- | --- | --- |
| C-001 | product-ssot | TARGET:docs/project-context/10-foundation/domain-model.md | 定义角色卡、场景卡、分镜、首尾帧链接等领域实体 | coordinator |
| C-002 | architecture-ssot | TARGET:docs/project-context/10-foundation/architecture.md | 要求核心资产模型中立，adapter 只做翻译层 | coordinator |
| C-003 | milestone | TARGET:docs/project-context/30-roadmap/milestones/m1-consistency-slice/00-overview.md | 确认 G1 属于 M1 范围，且只需 1 角色卡 + 1 场景卡最小结构 | coordinator |
| C-004 | frontend-rule | TARGET:web/AGENTS.md | Next.js 版本特殊，前端改动前必须读本地 Next docs | coordinator |
| C-005 | next-doc | TARGET:web/node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md | 确认 `/studio/page.tsx` 路由约定 | coordinator |
| C-006 | next-doc | TARGET:web/node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md | 确认 localStorage 只能在 client component 边界内使用 | coordinator |

## 步骤

1. 读取项目 SSoT、M1 范围、前端约束和当前 `web/` 结构。
2. 建立 `AssetLibrary`、`CharacterCard`、`SceneCard`、`ReferenceImageAsset`、`StoryboardShot` 与 `GenerationReferencePackage` 类型和纯函数。
3. 增加 M1 种子数据与版本化 localStorage 读写边界。
4. 新增 `/studio` 页面展示资产库、引用包和存储边界，并把首页 CTA 链接过去。
5. 运行构建、运行时截图/console 检查、敏感词扫描、Harness 检查并提交。

## 验收标准

- [x] 同一份角色卡/场景卡可生成模型中立引用包，不包含 Chatfire 私有字段。
- [x] localStorage key 版本化，保存/恢复默认动作只发生在 client component。
- [x] `/studio` 能展示 M1 种子资产和 Adapter 输入 JSON。
- [x] `npm run build --prefix web` 通过。
- [x] 运行时 `/studio` console 0 error / 0 warning，截图留在临时目录不提交。

## 工作树（Worktree）

- 路径：`G:\My_Project\python\gitlab\产品\zhiying`
- 分支：`master`
- Worker owner：coordinator
- Worker handoff commit required：不适用
- Coordinator integration branch：不适用
- 未使用 worktree 的原因：本仓当前交付模型为 solo-orchestrator，M1 G1 是窄切片，无 module-parallel/subagent-worker。

## 长程任务判定

- 是否属于长程任务：否
- 若是，合同文件：不适用
- 连续执行权限：不适用
- Stop Condition 摘要：若需要真实 API key、服务端持久化或模型私有字段进入核心模型则停止。

## 审查判定

- 是否需要对抗性审查：否
- 若是，报告文件：不适用
- Reviewer：self
- No-finding 要求：构建、运行时、敏感词扫描和 Harness 检查无失败。

## 关联

- 相关 Regression Gate：`npm run build --prefix web`；`harness check --profile target-project .`
- 审查报告：不适用，本轮为 simple 自检任务
- Generated Ledger：由 lifecycle CLI 同步
- 前置任务：`TASKS/2026-07-02-item-6cd3b27a` 首页设计调整；`TASKS/2026-07-02-harness-a0ccc6c4` Harness 初始化

## 模块关联（启用模块并行时填写）

- Module：不适用
- Step：不适用
- Module Plan：不适用

## 协调者交接（Coordinator，启用模块并行时填写）

- Global sync owner：coordinator
- Global sync status：synced
- Registry update needed：不适用
- Harness Ledger update needed：task lifecycle CLI 已同步
- Closeout / Regression update needed：已在 `progress.md` 与 `walkthrough.md` 记录
