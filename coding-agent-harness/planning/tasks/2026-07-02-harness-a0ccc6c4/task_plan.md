# 初始化项目 Harness

Task Contract: harness-task/v1
Task Package Index: required

## 目标

建立知影仓库的最小可用 Harness：中文入口、core 能力、solo-orchestrator 交付模型、Chatfire 外部接口上下文和可运行回归 gate。

## 范围

- 做什么：运行 `harness init --locale zh-CN --capabilities core`；配置根 `AGENTS.md`；补本仓上下文、本地启动、Regression SSoT、Chatfire external/integration docs；记录证据。
- 不做什么：不实现业务代码，不创建后端脚手架，不启用 module/subagent/dashboard，不提交用户既有业务基线文件。
- 主要风险：Chatfire 文档为 JS/Apifox 渲染页，字段细节可能随时间变化；仓库还有既有未提交业务文件导致 dirty-state warning。

## 预算选择

选择预算：simple

选择理由：这是一次 Harness 初始化与文档投影，不需要多阶段实现或独立审查包。

## 上下文包（Context Packet）

| ID | 类型 | 路径 | 为什么需要 | 使用者 |
| --- | --- | --- | --- | --- |
| C-001 | code | TARGET:README.md | 确认项目名、技术栈和 m1 方向 | coordinator |
| C-002 | private-plan | TARGET:docs/project-context/README.md | 现有产品/架构 SSoT，不可覆盖 | coordinator |
| C-003 | external | URL:https://api.chatfire.cn/doc | 用户提供的 Chatfire API 文档入口 | coordinator |
| C-004 | command | TARGET:web/package.json | 确认构建命令 | coordinator |

## 步骤

1. 运行 Harness init，清理中文路径下遗留的临时 preset 目录。
2. 用浏览器渲染 Chatfire docs，抽取 M1 相关 Seedance/Kling 视频创建/查询事实。
3. 配置 root AGENTS、repo context、local setup、service catalog、Regression SSoT、Chatfire contract。
4. 运行 web build 与 Harness check。
5. 记录残余并提交 Harness scaffold。

## 验收标准

- [x] `coding-agent-harness/harness.yaml` 存在，`locale: zh-CN`，capability 为 `core`。
- [x] 根级 `AGENTS.md` 指向项目上下文包与 Harness 上下文。
- [x] Chatfire 契约摘要存在于 `coding-agent-harness/context/integrations/chatfire-video-api.md`。
- [x] `npm run build --prefix web` 通过。
- [x] `harness check --profile target-project .` 通过。

## 工作树（Worktree）

- 路径：当前工作树
- 分支：`master`
- Worker owner：coordinator
- Worker handoff commit required：不适用
- Coordinator integration branch：不适用
- 未使用 worktree 的原因：单人早期仓库初始化；无并行 worker。

## 长程任务判定

- 是否属于长程任务：否
- 若是，合同文件：不适用
- 连续执行权限：不适用
- Stop Condition 摘要：真实付费 API 调用或提交既有业务基线前停止确认。

## 审查判定

- 是否需要对抗性审查：否
- 若是，报告文件：不适用
- Reviewer：self
- No-finding 要求：不适用

## 关联

- 相关 Regression Gate：RG-001、RG-002
- 审查报告：不适用
- Generated Ledger：由 lifecycle CLI 重建
- 前置任务：无

## 模块关联（启用模块并行时填写）

- Module：不适用
- Step：不适用
- Module Plan：不适用

## 协调者交接（Coordinator，启用模块并行时填写）

- Global sync owner：coordinator
- Global sync status：synced
- Registry update needed：不适用
- Harness Ledger update needed：已由 CLI 更新
- Closeout / Regression update needed：已更新 `Regression-SSoT.md`
