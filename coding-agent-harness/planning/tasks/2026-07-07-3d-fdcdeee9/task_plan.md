# 3D导演台完整宿主接入

Task Contract: harness-task/v1
Task Package Index: required

## 目标

把用户 fork 的完整 `LnYo-Cly/storyai-3d-director-desk` 作为知影 `/create` 画布里的 `3D导演台` 节点接入，并保留参考帧回写能力。

## 范围

- 做什么：新增 `director` 工作流节点；在 `/create` 画布显示导演台节点和入口按钮；用 iframe 加载完整 3D 子应用；用 `postMessage` 接收 ready/close/captures 事件；把构建产物发布到 `web/public/director-desk/`；记录架构决策。
- 不做什么：不把 Three/R3F 依赖装进主 Next 应用；不实现后端持久化；不调用真实视频生成；不改无关首页/Studio UI。
- 主要风险：静态 bundle 较大；Chrome 插件 native host 未注册导致本轮无法用 Codex Chrome 插件做最终交互调试；但 build 与桥接源码证据已覆盖本轮 gate。

## 预算选择

选择预算：simple

选择理由：接入点清晰，主要是单个画布组件、工作流模型、静态发布资产和一条决策记录；不涉及后端或跨模块协议落库。

## 上下文包（Context Packet）

| ID | 类型 | 路径 | 为什么需要 | 使用者 |
| --- | --- | --- | --- | --- |
| C-001 | code | `web/components/create/xyq-create-flow.tsx` | `/create` 画布节点、连线、抽屉和宿主入口都在这里 | coordinator |
| C-002 | code | `web/lib/zhiying/workflow-model.ts` | 定义节点种类、默认 workflow、边类型推断 | coordinator |
| C-003 | external | `.codex-artifacts/external/storyai-3d-director-desk` | 用户 fork 的完整 3D 导演台构建来源 | coordinator |
| C-004 | decision | `docs/project-context/30-roadmap/decision-log.md` | 记录 iframe 独立子应用接入决策，避免以后误把依赖揉进主包 | reviewer |

## 步骤

1. 在 `workflow-model.ts` 中增加 `director` 节点模板、默认节点和连线。
2. 在 `xyq-create-flow.tsx` 中增加 3D 节点视觉、入口按钮、全屏 `DirectorDeskHost` 和同源 `postMessage` 处理。
3. 构建 `LnYo-Cly/storyai-3d-director-desk`，用 `/director-desk/` base 发布静态产物到 `web/public/director-desk/`。
4. 在 decision log 写入 D-016。
5. 跑 `npm run build --prefix web` 和 `harness check --profile target-project .`。

## 验收标准

- [x] `/create` 默认工作流出现 `3D导演台` 节点。
- [x] `3D导演台` 节点可打开完整 3D 子应用 iframe。
- [x] 子应用构建产物在 `web/public/director-desk/` 下可由 Next public 静态服务加载。
- [x] 主应用可处理 `storyai:director-desk-ready`、`storyai:director-desk-close`、`storyai:director-desk-captures-sent`。
- [x] `npm run build --prefix web` 与 `harness check --profile target-project .` 通过。

## 工作树（Worktree）

- 路径：不适用
- 分支：`master`
- Worker owner：coordinator
- Worker handoff commit required：不适用
- Coordinator integration branch：不适用
- 未使用 worktree 的原因：单人早期项目、simple 任务、改动集中；同时需避免混入既有未提交首页/Studio 改动，采用精确 staging。

## 长程任务判定

- 是否属于长程任务：否
- 若是，合同文件：不适用
- 连续执行权限：不适用
- Stop Condition 摘要：若要改 fork 源码主干或新增主应用依赖，停止并另开任务。

## 审查判定

- 是否需要对抗性审查：否
- 若是，报告文件：不适用
- Reviewer：self
- No-finding 要求：build/check 通过且未引入主包 3D 依赖。

## 关联

- 相关 Regression Gate：`npm run build --prefix web`；`harness check --profile target-project .`
- 审查报告：不适用
- Generated Ledger：由 lifecycle CLI 自动重建
- 前置任务：无

## 模块关联（启用模块并行时填写）

- Module：不适用
- Step：不适用
- Module Plan：不适用

## 协调者交接（Coordinator，启用模块并行时填写）

- Global sync owner：不适用
- Global sync status：n/a
- Registry update needed：不适用
- Harness Ledger update needed：已由 lifecycle CLI 更新
- Closeout / Regression update needed：已完成
