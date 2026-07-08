# 视频节点显示3D参考帧

Task Contract: harness-task/v1
Task Package Index: required

## 目标

让用户在视频节点里看得见 3D 导演台参考帧已经接入，避免“数据写了但界面没反馈”。

## 范围

- 做什么：新增视频节点 Inspector 的 3D 参考帧条；有参考帧时生成按钮显示 `带 3D 参考生成`；mock 生成 banner 带入参考帧数量。
- 不做什么：不接真实视频 API、不改后端、不新增依赖、不新增复杂状态模型。
- 主要风险：参考帧仍是前端内存态。

## 预算选择

选择预算：simple

选择理由：只改 `xyq-create-flow.tsx`，复用上一任务写入的 `directorReference*` config 和 `preview.assets`。

## 上下文包（Context Packet）

| ID | 类型 | 路径 | 为什么需要 | 使用者 |
| --- | --- | --- | --- | --- |
| C-001 | code | `web/components/create/xyq-create-flow.tsx` | Inspector、生成按钮和视频节点状态在这里 | coordinator |

## 步骤

1. 读取 video 节点 `directorReferenceCount`。
2. 有 3D 参考时渲染 `VideoDirectorReferenceStrip`。
3. 有 3D 参考时修改生成按钮文案和 banner。
4. build + Chrome smoke。

## 验收标准

- [x] video Inspector 显示 `3D 参考帧`。
- [x] video Inspector 显示 `已接入`。
- [x] 生成按钮显示 `带 3D 参考生成`。
- [x] mock 生成 banner 带入参考帧数量。
- [x] `npm run build --prefix web` 通过。
- [x] Chrome smoke 通过。

## 工作树（Worktree）

- 路径：不适用
- 分支：`master`
- 未使用 worktree 的原因：simple 任务，只改一个文件。

## 长程任务判定

- 是否属于长程任务：否
- Stop Condition 摘要：需要真实 API payload 时另开任务。

## 审查判定

- 是否需要对抗性审查：否
- Reviewer：self
- No-finding 要求：build/check/smoke 通过。

## 关联

- 相关 Regression Gate：`npm run build --prefix web`、`harness check --profile target-project .`
- 前置任务：`2026-07-08-item-5a86e4e4`
