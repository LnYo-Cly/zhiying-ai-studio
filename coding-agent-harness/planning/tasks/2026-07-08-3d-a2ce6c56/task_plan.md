# 3D导演台数据接入体验

Task Contract: harness-task/v1
Task Package Index: required

## 目标

让 `/create` 里的 3D导演台节点像小云雀/liblib 一样有明确的输入、输出和回填反馈。

## 范围

- 做什么：从 workflow 连线收集上游输入；把场景图同步给导演台 iframe；在 Host/Inspector 显示输入数、场景同步、输出目标；截图回传后更新节点状态。
- 不做什么：不改后端、不新增依赖、不重写 3D 子应用、不做真实视频调用。
- 主要风险：当前只做前端本地状态，刷新后仍回到 seed workflow。

## 预算选择

选择预算：simple

选择理由：只改一个主组件，复用既有 `storyai:director-desk-session` / `storyai:director-desk-panorama` / `storyai:director-desk-captures-sent` 协议。

## 上下文包（Context Packet）

| ID | 类型 | 路径 | 为什么需要 | 使用者 |
| --- | --- | --- | --- | --- |
| C-001 | code | `web/components/create/xyq-create-flow.tsx` | 当前画布、Inspector、iframe Host 都在这里 | coordinator |
| C-002 | code | `.codex-artifacts/external/storyai-3d-director-desk/src/editor/io/hostBridge.ts` | 证明子应用已支持 panorama/session/captures 协议 | coordinator |

## 步骤

1. 增加 `DirectorDeskContext`，从上游连线收集角色/场景输入和场景图。
2. 打开/重连导演台时发送 session + panorama。
3. Inspector 增加“导演台接入”卡片，Host 顶栏显示输入/场景/输出状态。
4. 截图回传写入 preview/config。
5. build + Chrome smoke。

## 验收标准

- [x] Host 顶栏显示 `2 个输入`、`场景图已同步`、`输出到 分镜脚本`。
- [x] 3D 节点 Inspector 有接入卡片和输入缩略图。
- [x] 截图回传会更新节点 preview/config。
- [x] `npm run build --prefix web` 通过。
- [x] Chrome smoke 通过。

## 工作树（Worktree）

- 路径：不适用
- 分支：`master`
- Worker owner：coordinator
- Worker handoff commit required：不适用
- Coordinator integration branch：不适用
- 未使用 worktree 的原因：simple 任务，改动集中在一个文件。

## 长程任务判定

- 是否属于长程任务：否
- 若是，合同文件：不适用
- 连续执行权限：不适用
- Stop Condition 摘要：需要后端或子应用源码变更时停。

## 审查判定

- 是否需要对抗性审查：否
- 若是，报告文件：不适用
- Reviewer：self
- No-finding 要求：build/check/smoke 通过。

## 关联

- 相关 Regression Gate：`npm run build --prefix web`、`harness check --profile target-project .`
- 审查报告：不适用
- Generated Ledger：由 lifecycle CLI 重建
- 前置任务：`2026-07-07-3d-fdcdeee9`

## 模块关联（启用模块并行时填写）

- Module：不适用
- Step：不适用
- Module Plan：不适用

## 协调者交接（Coordinator，启用模块并行时填写）

- Global sync owner：不适用
- Global sync status：n/a
- Registry update needed：不适用
- Harness Ledger update needed：已由 lifecycle CLI 更新
- Closeout / Regression update needed：不适用
