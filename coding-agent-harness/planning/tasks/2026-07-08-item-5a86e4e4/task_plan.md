# 导演台参考帧接入视频节点

Task Contract: harness-task/v1
Task Package Index: required

## 目标

把 3D 导演台回传的参考帧，沿 workflow 连线同步到下游视频生成节点。

## 范围

- 做什么：在 `receiveDirectorDeskCaptures` 中更新导演台节点，并通过最小 BFS 找到可达 `video` 节点，把截图写入 video preview/config。
- 不做什么：不改后端、不新增依赖、不改 3D 子应用、不设计新 runtime。
- 主要风险：状态仍是前端内存态，刷新丢失。

## 预算选择

选择预算：simple

选择理由：只改一个 React 文件，复用现有 workflow 节点、连线和 config 字段。

## 上下文包（Context Packet）

| ID | 类型 | 路径 | 为什么需要 | 使用者 |
| --- | --- | --- | --- | --- |
| C-001 | code | `web/components/create/xyq-create-flow.tsx` | 画布状态、导演台回传、节点渲染都在这里 | coordinator |
| C-002 | code | `web/lib/zhiying/workflow-model.ts` | 节点/连线/config 类型约束 | coordinator |

## 步骤

1. 在 `receiveDirectorDeskCaptures` 中缓存 capture assets/files。
2. 增加 `getDownstreamVideoNodeIds`，从导演台节点沿 outgoing edges 找到 video 节点。
3. 给 video 节点写入 `directorReferenceCount`、`directorReferenceFrames`、`directorReferenceSource`，并更新 preview/metrics。
4. 运行 build 与 Chrome smoke。

## 验收标准

- [x] 导演台节点仍记录 captureCount/referenceFrames。
- [x] 下游 video 节点记录 directorReferenceCount/directorReferenceFrames。
- [x] video 节点 preview caption 显示 `3D 参考帧已接入`。
- [x] `npm run build --prefix web` 通过。
- [x] Chrome CDP smoke 通过。

## 工作树（Worktree）

- 路径：不适用
- 分支：`master`
- 未使用 worktree 的原因：simple 任务，只改一个文件。

## 长程任务判定

- 是否属于长程任务：否
- Stop Condition 摘要：需要后端持久化或真实 API payload 时另开任务。

## 审查判定

- 是否需要对抗性审查：否
- Reviewer：self
- No-finding 要求：build/check/smoke 通过。

## 关联

- 相关 Regression Gate：`npm run build --prefix web`、`harness check --profile target-project .`
- 前置任务：`2026-07-08-3d-a2ce6c56`
