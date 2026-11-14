# Agent 批量审批与审批时切换模型设计

> 状态：设计已裁决（2026-11-14，owner 采纳 §7 全部推荐项）。
> 读者：负责拆实现 PR 的工程师，以及逐条裁决 §7 未决点的 owner。
> 范围：路线 Y7（矩阵 E1 + G11）——一次审批覆盖多个生成调用、并行/排队执行、制作看板、生成前体检，以及批准时切换模型和规格。
> 不在本文：画布节点级的媒体版本历史（K4）、进行中任务面板（K7）的独立实现；本文只设计 Agent 批次的看板。
> 硬约束：模型中立；仓库将来公开，不出现私有主机、密钥或内网地址；面向企业团队，租户/角色边界必须显式；计费不得出现「先执行后扣、失败不退」。

本文的仓库引用都在写作时用 `grep -n` / `Select-String` 对照工作树核对过；核对输出和路径存在性检查见 `closeout.md`。上游影策只读副本的引用另标「上游」，未能读取的对象在 §2.1 明说。

---

## 0. 结论速览

| 主题 | 结论 | 落地包 |
|---|---|---|
| 批的边界 | 不靠「同一回合多个工具调用」自动猜批；模型用一次 `request_generation` 调用显式提交 `items[]`，单条就是只有一个 item 的批 | PR1 |
| 审批粒度 | 默认全选；可逐项取消勾选；可逐项改模型/规格；提示词、引用和目标节点不允许在审批卡里改 | PR1（接口）+ PR3（UI） |
| 执行 | 每个选中 item 创建一个 `generation_task`，审批事务内逐项冻结，提交后统一入现有生成队列；不新建 batch 线程池 | PR1/PR2 |
| 并发 | 实际并发仍由现有 `GenerationJobWorker` 的进程级线程池决定（默认 2）；批大小与总产出另设产品上限 | PR2 |
| 部分失败 | item 级自动重试沿用现有 `GenerationTaskExecutor`；批的所有 item 终态后，只向 Agent 回灌一份汇总结果 | PR2 |
| 计费 | 逐 item 使用现有 `gen_freeze` / `gen_settle` / `gen_refund`；选中项全有或全无地冻结；批总额只是求和展示，不另造资金类型 | PR1 |
| 前置修复 | 现有审批续跑没有 stale sweeper；`GenerationBilling` 的 settle/refund 失败只记日志。批量会放大这两个洞，必须先补或同包补齐 | PR0 |
| G11 切换模型 | 只允许同模态、启用、能力匹配且 BYOK 凭据就绪的模型；服务端重新做准入和估价；不静默替换规格 | PR1（后端）+ PR3（UI） |
| 审计 | 保存原始参数、用户改后的有效参数、逐项 override 摘要和实际决定人；生成任务本身继续保存最终请求包 | PR1 |
| 回灌模型 | 告诉模型哪些 item 被选中、哪些参数被用户改过；用一个紧凑的 diff，不把整份画布或凭据回灌 | PR2 |

一句话：**批是一个显式的领域对象，不是一个 for 循环；钱按 item 冻结，Agent 只等一个批汇总。**

---

## 1. 现状核对（代码证据）

### 1.1 审批粒度：一次工具调用、一个 wait、一个任务

当前 host 代码里显式走 grant 的写工具有两类：

- `workspace_propose_ops`：画布 ops 批次。host 在应用前要求 grant，拒绝时把拒绝原因作为工具结果返回（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/HostStudioToolExecutor.java:304-311`）。
- `request_generation`：生成意图。host 在创建任务前要求 grant，拒绝时不建任务（`HostStudioToolExecutor.java:374-387`）。

`grantFor` 只接受工具名相同且 **arguments 完全相等** 的重试调用（`HostStudioToolExecutor.java:433-439`）。因此一个审批只覆盖一个工具调用（`request_generation` 一次生成，`workspace_propose_ops` 一次 ops 批）；没有 batch id、没有 item 概念。

审批判断本身走 ai4j 的 permission 控制流：`HostStudioToolExecutor.requireApproval` 构造 `AgentApprovalRequiredException`（`HostStudioToolExecutor.java:441-447`），该异常继承 ai4j 的 `AgentControlFlowException`，会中断当前 ReAct 循环而不是降级成普通工具错误（外部依赖 `ai4j-agent-2.8.1-sources.jar` 的 `io/github/lnyocly/ai4j/agent/permission/AgentApprovalRequiredException.java:1-12`）。

### 1.2 审批卡的数据结构

一个 pending approval 的视图由 `StudioHarnessSliceSupport.approvalView` 组装，字段是：

```text
waitId, executionId, toolName, callId, arguments, createdAtEpochMs
```

证据：`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/StudioHarnessSliceSupport.java:388-401`。

`arguments` 是原始工具调用参数的 JSON；`StudioAgentApprovalSupport.withParsedArguments` 在 HTTP 出口把它解析成 Map（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentApprovalSupport.java:95-100`）。前端类型 `AgentApproval` 与这个视图一一对应（`web/lib/zhiying/studio-agent/types.ts:155-167`）。

审批决定请求目前只有：

```text
decision, note, workspaceSnapshot, opsApplied, opsSkipped, skippedKinds
```

证据：`backend/zhiying-backend-api/src/main/java/io/github/lnyocly/zhiying/api/agent/dto/ApprovalDecisionRequestDTO.java:7-24`。没有模型、规格、数量或逐项选择字段，说明当前协议层不支持「批准时改参数」。

### 1.3 等待态如何落库

等待态分两层：

1. **业务可读面**：`agent_run.status = waiting_approval`，`result_json` 保存 `{waitId, toolName, callId}`。证据：`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentTurnRunner.java:307-326`。`agent_run` 表结构见 `backend/zhiying-backend-app/src/main/resources/db/migration/V7__create_agent_sessions.sql:44-58`，`waiting_approval` / `waiting_async` 状态由 `V53__agent_run_approval_wait.sql:4-12`、`V54__agent_run_async_wait.sql:5-13` 扩展。
2. **durable wait 面**：ai4j harness 的 wait/execution 表（`ai4j_harness_*`，由 `HarnessPersistence.jdbc` 持有，见 `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/StudioReactAgentGateway.java:172-183`）。等待卡片的权威来源是这个 wait，不是客户端提交的参数（`StudioAgentApprovalSupport.java:102-108`）。

审批决议历史另落 `agent_approval_resolution`，一行一个 wait 的终态：`wait_id` 唯一，含原始 `arguments_json`、`verdict`、`note`、`task_id`、`decided_by` 等（`backend/zhiying-backend-app/src/main/resources/db/migration/V59__agent_approval_resolution.sql:9-45`）。`StudioAgentApprovalSupport.recordResolution` 把原始参数和决定人写入该表（`StudioAgentApprovalSupport.java:291-327`）。这个表是新增字段最自然的审计落点。

### 1.4 批准后的执行路径与计费

`StudioAgentCaseImpl.deliverApproval` 在会话属主校验后调用 `StudioAgentApprovalSupport.deliverApproval`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentCaseImpl.java:492-501`）。后者的关键顺序是：

1. 校验 `approve` / `reject`（`StudioAgentApprovalSupport.java:112-117`）。
2. 用 `waitId` 查已挂起的 run；已决议的重复请求走 replay，不重复建任务（`StudioAgentApprovalSupport.java:118-127`、`:335-349`）。
3. 校验会话 owner 的平台凭据就绪和对话回合的积分余额（`StudioAgentApprovalSupport.java:155-161`）。
4. 对于 `approve + request_generation`，调用
   `generationTaskService.createFromAgentIntentWithReuse(workspaceId, modelId, prompt, aspectRatio, intentKey)`
   （`StudioAgentApprovalSupport.java:192-207`）。
5. 事务的第一笔写是用 CAS 把挂起 run 从 `waiting_approval` 关闭；并发重复决议会阻塞在行锁上，看到 0 行后 replay 已提交结果（`StudioAgentApprovalSupport.java:173-190`；DAO 的 CAS 见 `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/dao/IAgentRunDao.java:75-93`）。
6. 写入用户决议消息、`resume_approval` run、审批决议历史，然后把续跑 turn 交给执行器（`StudioAgentApprovalSupport.java:209-242`）。

生成任务的计费顺序是**幂等/复用判定 → 冻结 → 落行 → 入队**，且在真实 miss 时冻结发生在任务落库之前（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTaskCaseImpl.java:108-170`）。冻结失败（余额不足、凭据未就绪）时没有任务行、没有入队。`GenerationBilling.freezeForNewTask` 用 `gen_freeze + taskId`，BYOK 已覆盖的模型成本为 0，不产生资金行（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationBilling.java:45-60`）。

任务到终态时按实际落库状态结算或退款：

- `GenerationBilling.settleForTerminal`：`SUCCEEDED → settle`，`FAILED/CANCELLED → refund`（`GenerationBilling.java:62-72`）。
- `GenerationTaskExecutor.advance` 在成功、失败、取消分支分别调用 settle/refund（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTaskExecutor.java:126-170`）。
- `CreditCaseImpl` 用 `billing_credit_reservation` 做 per-ref 预留去重，并把 `freeze` / `settle` / `refund` 追加到 `billing_credit_ledger`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/billing/CreditCaseImpl.java:84-185`）。表结构见 `V24__billing_credit_reservation.sql:3-19` 和 `V10__provider_credits_admin.sql:63-75`。

**现状缺口（已核实）**：`GenerationBilling.settle` 和 `refund` 把异常吞掉只记 warn（`GenerationBilling.java:74-99`）。如果结算/退款遇到数据库瞬时失败，任务已经终态，没有后续补偿；这正违反「失败不退」的约束。批量会放大这个问题，PR0 必须先处理。

### 1.5 恢复回合如何回到 ReAct

三条恢复路径：

- **APPROVAL**：`deliverApproval` 写 `resume_approval` run，调用 `turnRunner.runApproval`（`StudioAgentApprovalSupport.java:236-242`）。`runApproval` 把 `ApprovalGrant` 和 delivery 放进 `ChatRequest.waitDelivery`（`StudioAgentTurnRunner.java:79-85`、`:151-174`）。网关发现当前 scope 有 OPEN 的 APPROVAL wait，就调用 `harness.deliver(waitId, delivery)`，不是新开 run（`StudioReactAgentGateway.java:250-271`）。`applyDelivery` 把挂起调用的 tool output 改写成 grant/deny marker，于是同一个 harness execution 继续 ReAct（`StudioReactAgentGateway.java:348-375`；具体改写见 `StudioHarnessSliceSupport.java:497-540`）。
- **ASYNC_OPERATION**：生成 worker 终态后调用 `GenerationTerminalEffects.wakeAgent` → `agentCase.deliverAsyncOperationResult(taskId, result)`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTerminalEffects.java:66-99`）。`StudioAgentAsyncSupport` 关闭 `waiting_async` run、插入 `resume_async` run，并用 `runAsyncResume` 续跑（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentAsyncSupport.java:74-121`）。网关用 `patchAsyncToolOutput` 把 pending 工具输出替换成终态结果（`StudioHarnessSliceSupport.java:543-578`）。
- **ZOMBIE**：`StudioAgentAsyncSupport.sweepStaleRuns` 扫 `waiting_async` 和 `resume_async`；READY 直接 re-drive，RUNNING 探测 lease，UNKNOWN 用 `reconcileExecution(..., FAILED, ...)` 收口（`StudioAgentAsyncSupport.java:123-247`）。`StudioAgentTurnRunner` 在 `waitDelivery == null && grant == null` 时调用 `resumeExecution`（`StudioAgentTurnRunner.java:175-183`）。

**现状缺口（已核实）**：sweeper 只枚举 `waiting_async` 和 `resume_async`（`StudioAgentAsyncSupport.java:130-139`），没有 `waiting_approval` / `resume_approval`。如果进程在审批决议事务提交后、续跑 turn 执行前崩溃，`resume_approval` run 会停在 queued/running，没有扫尾路径。批量审批必须先把审批续跑纳入 sweeper，否则批越大越容易留下永久卡住的回合。

### 1.6 同一回合多个生成类工具调用：现在实际是什么

结论：**不是串行等 N 张审批卡，而是一张卡都等不到第二张。**

证据链：

1. ai4j 默认串行执行同一 step 的 tool calls；只有显式打开 `parallelToolCalls` 且调用数大于 1 才并行（外部依赖 `ai4j-agent-2.8.1-sources.jar` 的 `io/github/lnyocly/ai4j/agent/runtime/BaseAgentRuntime.java:272-277`、`:1019-1057`）。本仓 `StudioAgentFactory` 构建 Agent 时没有设置该开关（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/StudioAgentFactory.java:217-299`）。
2. `request_generation` 的 `start` 在未获批时抛 `AgentApprovalRequiredException`（`HostStudioToolExecutor.java:364-377`）。该异常是控制流异常，`BaseAgentRuntime` 会中断循环并把异常抛出（外部依赖 `BaseAgentRuntime.java:278-294`、`:868-870`）。
3. 因此第一个生成调用 park 成 APPROVAL wait 后，同 step 的后续调用不会执行；harness 只记录一个 wait，前端也只拿到一个 `approval.requested`（`StudioAgentTurnRunner.java:307-327`）。
4. 恢复时 `patchApprovalToolOutput` 只按 wait payload 里的一个 `callId` 改写一条 `function_call_output`（`StudioHarnessSliceSupport.java:503-540`）；`grantFor` 也只匹配一个调用（`HostStudioToolExecutor.java:433-439`）。

所以当前行为应描述为：**一次只能批准一个生成调用；同回合的其余生成调用没有独立的审批卡，必须由模型在后续回合重新发起。** 这也是为什么批量不能靠「同一回合多个调用」自动分组。

### 1.7 前端审批卡与「批准时能改什么」

Agent 审批卡是 `web/components/agent/agent-preview-task.tsx`：

- `request_generation` 被映射成一条 `confirmRequired` 的生成操作（`web/lib/zhiying/agent-operation-model.ts:382-397`）。
- 卡片只读展示 `modelId`、`modality`、`aspectRatio`、`durationSeconds`、`quality`、`resolution`、`count` 这些 payload 字段（`agent-preview-task.tsx:27-43`、`:76-92`）。
- 操作按钮只有「确认并批准」「本会话批准」（仅画布操作）和「拒绝」（`agent-preview-task.tsx:132-137`）。
- 唯一可改的是「不再询问（自动放行付费生成）」偏好（`agent-preview-task.tsx:94-103`），它不是本次参数，而是后续自动放行策略。
- 批准投递只发送 `decision`、可选的拒绝备注和画布快照 / ops 回执，不发送模型/规格/数量（`web/components/create/hooks/use-agent-preview.ts:145-161`；DTO 同样没有这些字段，`ApprovalDecisionRequestDTO.java:17-24`）。

现状实践上，`request_generation` 的 schema 只有 `modality`、`modelId`、`prompt`、`aspectRatio`、`episodeIndex`（`HostStudioToolExecutor.java:145-155`），而 `createFromAgentIntentWithReuse` 把 `candidateCount` 固定为 1（`GenerationTaskCaseImpl.java:231-238`）。因此：

| 参数 | 现在卡上能改吗 | 现在能显示吗 |
|---|---|---|
| 模型 `modelId` | **不能** | 能（若 payload 有） |
| 规格（比例/时长/画质/分辨率） | **不能** | 只有 payload 带才显示；实际只有 `aspectRatio` 由工具 schema 保证 |
| 数量 `count` | **不能** | 只有 payload 带才显示；Agent 路径固定 1 |

### 1.8 多租户与审批人现状

当前会话按 `user_id + workspace_id` 隔离，一个用户在一个画布只有一个 active 会话（`V7__create_agent_sessions.sql:1-24`）。所有审批读/写都走 `requireOwnedSession`，非 owner 一律 404（`StudioAgentCaseImpl.java:549-555`），列表和投递也只在 owner 的 session 里查（`StudioAgentCaseImpl.java:411-413`、`:492-501`）。生成任务读取也有 owner 校验（`GenerationTaskCaseImpl.java:252-258`）。

项目成员表只有 `owner/editor/viewer` 三档（`V41__project_members.sql:1-28`），但 Agent 会话并不共享给项目 editor。因此当前实际规则是：**审批人必须是会话 owner，而不是项目 owner/editor。** 这直接影响 G11 的「谁有权改模型/规格」和计费主体；本文推荐 v1 保持 owner-only（§7 #10），委托审批另立共享会话/计费主体设计。

---

## 2. 上游行为对照（只读影策副本）

### 2.1 证据边界

只读副本：任务环境中的 `.harness/tmp/yingce-canvas-0b1d5073`（在仓库外，未纳入本仓），读取时设置 `GIT_NO_LAZY_FETCH=1`，未执行任何上游脚本。

已核对到的对象：

- E1 提交 `2303f557ec0ea33d38641c79afc95612b36842a4`，2026-11-05，提交信息明确列出四个能力：批量生成（`generate_media_batch`）、批控制（`media_batch_control`）、制作看板（`canvas_build_board`）、生成前体检（`canvas_preflight`），并写明「一次审批并行执行」。
- v1.8.3 tag 指向 `ee6c0ee20`；G11 提交 `92de0d0226c51720eed9af55e15744e07276861a` 是 `v1.8.3~8`，提交信息为「批量生成 - 支持审批切换模型并保持已批准规格」。
- E1 时点可读取的实现文件：上游 `cloud_agent_media_approval.go`、上游 `agent-media-approval.ts`（位于影策只读副本，不在本仓）。

未能读取的对象（`GIT_NO_LAZY_FETCH=1` 下 promisor 对象缺失）：

- E1 的 `cloud_agent_media_batch.go`、`cloud_agent_preflight.go`、`cloud_agent_board.go`。
- E1 / v1.8.3 的前端批量条 `canvas-cloud-agent-media-batch-bar.tsx`、`cloud-agent-media-batch.ts`。
- v1.8.3 的 `cloud_agent_media_approval.go` / `agent-media-approval.ts`（新 blob 也缺）。
- G11 的具体 diff（`git show 92de0d022` 需要缺失的 blob）。

因此下面四点里，**凡是依赖提交信息/工具名/可读文件的，标为“可核对”；具体并发上限、体检项清单、看板布局标为“未能读取，未核实”**。

### 2.2 E1：一次审批、并行执行、制作看板、生成前体检

用我们自己的话说：

- **一次审批覆盖哪些调用**：模型不是逐个镜头发起单次生成，而是声明一个生成批；批里的多条媒体生成共享同一个人工决策。可核对的证据是 `generate_media_batch` 工具与批控制工具 `media_batch_control` 的命名及提交说明；具体批上限未能读取。
- **并行执行**：批被批准后，各条生成作为独立任务推进，不再让 Agent 为每一条单独停一次；提交说明写的是「一次审批并行执行」。具体是固定线程池、队列并发还是逐条异步，未能读取，不能替上游补细节。
- **制作看板**：画布侧有独立的批进度/结果带（`canvas-cloud-agent-media-batch-bar.tsx`，blob 未能读取）和一个 `canvas_build_board` 工具。交互形态可以概括为：批是看板上的一个制作单元，用户在同一处看多条任务的进度和收尾，而不是在聊天里等 N 张卡。
- **生成前体检**：`canvas_preflight` 表明上游把一部分「生成前就能发现」的问题提前到审批前检查，而不是等 provider 拒绝。具体检查哪些项（参考图、积分、模型可用性）未能读取，不能声称逐项一致。

### 2.3 G11：批准时切换模型和规格

E1 时点可读的 `updateCloudAgentMediaApproval` 给了很明确的边界（`cloud_agent_media_approval.go:14-144`）：

- 只允许图片/视频的 `generate_media` 审批改模型和规格；提示词、目标节点、引用、快照和生成方式保持服务端持有（`:14-15`、`:37-47`）。
- 用户可改的是模型（逻辑模型 / 渠道 / 渠道模型键）和媒体规格（尺寸、图片分辨率/参数、质量、视频时长、音频/水印等）（`:16-28`、`:48-63`）。
- 改动后重新走同一套 `prepareCloudAgentMedia` 准入，重新生成 prepared 输入、资源租约和报价；原 generation id 保留，避免一次编辑被当成新意图（`:72-143`）。
- 规格与模型解析结果不一致时返回具体字段错误，不静默替换用户批准的规格（`:256-283`）。

上游前端 `agent-media-approval.ts` 补充了交互侧的两点（`agent-media-approval.ts:1-131`，影策只读副本）：

- 审批详情和回传请求只允许携带 `mediaSettings` 的窄字段，提示词和引用由服务端持有；回传整份审批对象会因未知字段被拒（`:9-28`）。
- Agent 生成只接受平台模型：选择结果不是 system 渠道时直接报错（`:98-104`）。这对知影的「模型中立 + BYOK」是一个需要重新裁决的点，不应照抄。

G11 提交本身（`92de0d022`）的标题确认了它是在批量生成上补「审批切换模型并保持已批准规格」。具体 diff 因 blob 缺失未能读取。

### 2.4 可借鉴与不照搬

可借鉴：

1. **审批卡只改安全可改的字段**：模型和规格可改，提示词/引用/目标节点由 host 保持。这样不会出现「用户改了一个字，Agent 以为还是原请求」。
2. **改完必须重新准入和重新报价**：不是前端改数字后直接放行。
3. **规格不能被静默替换**：模型不支持当前规格时给字段级错误，让用户明确选择。
4. **批是一个制作单元**：看板按批展示，而不是把 N 个任务散落到通知里。

不照搬：

1. 上游 Agent 生成只接受平台模型（`agent-media-approval.ts:98-104`）；知影要在 BYOK 就绪时允许用户域模型，但必须 fail-closed，不能回落平台计费。
2. 上游的批控制/看板细节未能读取，本文不假设它的并发上限或体检项。
3. 不复制上游文案、组件或代码；本文只保留交互结论。

---

## 3. E1 批量审批设计

### 3.1 批的边界：模型显式声明，不从「同一回合」猜

**决定：扩展现有 `request_generation`，让它接受 `items[]`；单条生成就是 `items.length == 1`。不新增第二个生成工具。**

理由：

- 现有 host 的 grant、wait、任务创建、计费和续跑都围绕 `request_generation` 已经打通；新增 `request_generation_batch` 会复制整条审批/执行路径，违反「同一能力只允许一个实现」。
- 同一回合多个 `request_generation` 调用在当前 ai4j 串行控制流下第一张卡就中断，无法可靠地自动归并（§1.6）。
- 显式 `items[]` 让「批」成为模型可声明、host 可校验、审计可还原的对象。

建议的入参（模型中立，不出现厂商私有字段）：

```json
{
  "items": [
    {
      "modality": "video",
      "modelId": "catalog-model-id",
      "prompt": "...",
      "spec": {
        "aspectRatio": "9:16",
        "durationSeconds": 5,
        "resolution": "720p",
        "quality": "standard",
        "count": 1
      },
      "referenceAssetIds": ["asset_..."],
      "episodeIndex": 1
    }
  ]
}
```

兼容规则：旧扁平字段（`modality/modelId/prompt/aspectRatio/episodeIndex`）由同一个解析器折叠成 `items[0]`，不保留第二条执行路径；新模型只看到 `items[]` 的说明。字段名不绑定任何厂商。

批的硬边界：

- 一个 `request_generation` 调用最多 8 个 item。
- 每个 item 的 `spec.count` 为 1..4（与 `generation_task.candidate_count` 的现有约束一致，`V1__create_generation_task.sql:20`）。
- 一个批的总产出（`sum(count)`）最多 16，避免一次审批把 worker 队列和冻结额打爆。
- `itemId` 可选；host 用 `batchId + itemIndex` 作为稳定键。模型不应依赖自造 id。

### 3.2 审批粒度：默认全选，逐项可选、逐项可改

审批卡展示一个 batch：

- 默认所有 item 选中。
- 取消勾选的 item 不创建任务、不冻结、不出现在最终工具结果里（只在审计里保留为 `not_selected`）。
- 每个选中 item 可以改模型和 `spec`，不能改 `prompt`、`referenceAssetIds`、`episodeIndex`、目标项目/会话；这些字段由 host 从原始 wait 读取，客户端回传一律忽略。
- 「整批批准」是「全选 + 无改动」的快捷操作，不是另一条 API。
- 全部取消勾选时，不创建空批；投递一个 `reject` 等价决议，续跑模型收到「用户没有选择任何生成项」。

为什么不允许改提示词：提示词是模型创作意图的一部分，用户在卡上改字会让「批准的是模型提案」变成「批准的是用户新提案」，审计和回灌都会失真。要改提示词就让用户拒绝并给出 note，下一轮模型重写。

### 3.3 批的领域对象与状态机

建议新增两个领域对象（表名遵循 `generation_*` 单数 snake_case）：

**`generation_batch`**：一次审批对应一个批。

```text
batch_id, project_id, workspace_id, session_id, owner_user_id,
approval_wait_id (unique), status, item_count, selected_count,
total_credits, created_at, updated_at
```

**`generation_batch_item`**：批内的逻辑项，独立于具体执行尝试。

```text
batch_id, item_index, original_request_json, effective_request_json,
overrides_json, selected, status, current_task_id, error_json,
created_at, updated_at
primary key (batch_id, item_index)
```

为什么不把 item 塞进 `generation_batch` 的 JSON 列：

- 逐项选择、逐项改参数、逐项重试都会独立更新；JSON 整列重写会丢并发更新，也无法按 `current_task_id` 建索引。
- `generation_task` 是执行尝试，重试会产生新的 task；`generation_batch_item` 是「第几项」，两者不能合并。

一个 item 只指向一个 `current_task_id`；重试产生的新 task 替换 current，旧 task 保留供审计。这样 `generation_task` 不需要新增 batch 列，钱仍然按 task 走。

状态机：

```text
queued -> running -> succeeded
                 -> partial
                 -> failed
                 -> cancelled
```

- `queued`：审批已提交，任务尚未全部创建/入队。
- `running`：至少一个 item 在跑。
- `succeeded`：所有选中 item 的 current task 都成功（复用命中算成功）。
- `partial`：至少一个成功、至少一个失败/取消。
- `failed`：全部选中 item 失败。
- `cancelled`：全部选中 item 在完成前被取消；已有成功项时用 `partial`，不要用一个状态同时表达「有产出」和「全取消」。

### 3.4 审批事务与创建顺序

`POST /approvals/{waitId}` 对批的处理必须在一个数据库事务内完成：

1. 校验 wait 仍 OPEN、属于当前 session/owner。
2. 解析原始 `items[]` 和客户端 `items[]`（只取 `selected/modelId/spec`）。
3. 重新做完整 preflight（§3.8）和逐项报价；任何硬错误返回 4xx，不关 wait、不冻结。
4. 生成 `batchId`；如果 `generation_batch.approval_wait_id` 已存在，走 replay，返回已提交的 batch，不重复建。
5. 为每个选中 item 创建 `generation_batch_item`。
6. 为每个选中 item 创建一个 `generation_task`：构造请求、复用/幂等判定、`gen_freeze + taskId`、落 task 行；不在此事务内做 Redis 入队。
7. 写 `agent_approval_resolution`：原始 `arguments_json`、新的 `effective_arguments_json`、`overrides_json`、`batch_id`、`task_id`（单条时仍写第一个 task）。
8. CAS 关闭挂起 run，写用户决议消息和 `resume_approval` run。
9. 事务提交后，按 taskId 列表统一 `jobQueue.enqueue`。如果入队失败，rescan 会从 `generation_task` 的 pending 行补投（`GenerationJobWorker.java:106-117`），不把批卡死。

为什么必须全有或全无地冻结：如果逐项创建时前 3 项已冻结、第 4 项余额不足，用户会得到一个只执行一部分的批，且模型只看到一次审批。外层事务 + `accounts.findByIdForUpdate` 会把前 3 项的冻结一起回滚（`CreditCaseImpl.java:100-123`）。不要改成「先创建任务后补冻结」。

为什么入队要等提交后：当前单条路径在事务内 `enqueue`（`GenerationTaskCaseImpl.java:167-169`），worker 可能在提交前看不到行；单条靠 rescan 兜底可以接受，批量不应把 N 个外部副作用放在事务里。

### 3.5 执行、并发与限流

**不新建 batch 线程池。** 批的每个 item 都是一个普通 `generation_task`，进入现有 Redis 队列，由 `GenerationJobWorker` 的固定线程池消费。当前默认并发是 2（`GenerationJobWorker.java:61-77`、`:141-166`），这是进程级上限，不是批级上限。

因此：

- 批大小 8、总产出 16 是产品准入上限；实际同时跑几条由 worker 决定。批不会让 8 条同时打 provider。
- 若要限制「同一用户同时跑几条」，在入队前用 `generation_task.status in (queued, submitted, running)` 计数，超过订阅计划的 `max_concurrent_gen` 就拒绝新批或只入队到上限；当前 `max_concurrent_gen` 只在套餐表/实体里存在（`backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/billing/model/entity/PlanEntity.java:13,29-30`），没有执行闸门。建议 v1 先不做用户级计数，只保留字段和设计口；等企业版需要公平性时再加。**这是未决点 §7.6。**
- provider 的 429/超时沿用 `GenerationTaskExecutor` 的有界指数退避（`GenerationTaskExecutor.java:178-214`）；批不绕过重试，也不在 Agent 回合里重试 provider。
- 生成侧没有独立的 QPS limiter；现有 30 次/分钟的 Redis 限流只限制用户发起的 Agent 消息（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/adapter/port/RedisAgentSendRateLimitAdapter.java:16-18`、`:27-35`），不会按批内 item 数额外扣次数，也不是 provider 限流。不要把两个概念混在一起。
- 取消批 = 逐项调用现有 `cancel`（`GenerationTaskCaseImpl.java:291-333`）；已成功的项不回滚，未完成的项按实际终态退款。

### 3.6 部分失败、逐项重试与结果回报

**自动重试**：沿用 task 级 `attempt_count` / `next_attempt_at`（`V64__generation_task_retry_state.sql:5-7`）。可重试的 provider 失败由 worker 退避重试；耗尽后 task 终态 failed、退款（`GenerationTaskExecutor.java:183-214`）。

**人工逐项重试**：只允许在批仍未收口（`queued/running`）时重试一个 failed item。重试创建一个新 task，`generation_batch_item.current_task_id` 指向新 task，`overrides_json` 不变；旧 task 保留。批的收口条件看 current task，不看历史 attempt。批已经给 Agent 回过汇总后，再重试就是新批/新操作，不复活旧 ReAct 回合。

**批的收口**：所有选中 item 的 current task 都终态（成功/失败/取消）后，`GenerationBatchCase` 生成一次汇总，调用 `deliverAsyncOperationResult(batchId, summary)`。`StudioAgentAsyncSupport` 用 `findAsyncWaitByOperationId(batchId)` 找到 wait（`StudioHarnessSliceSupport.java:285-307`），关闭 `waiting_async` run，`runAsyncResume` 把汇总作为工具结果回灌（`StudioAgentAsyncSupport.java:74-121`）。**不要每个 item 终态都唤醒一次 Agent**；那会让一个批产生 N 个续跑回合。

实现上，`GenerationTerminalEffects.wakeAgent` 目前对每个 task 直接调用 `deliverAsyncOperationResult(task.taskId(), result)`（`GenerationTerminalEffects.java:66-77`）。PR2 改为先按 `generation_batch_item.current_task_id` 判断：单条 task 走原路径；批 item 只更新 item 状态并调用 `GenerationBatchCase.onItemTerminal(...)`，由后者在批行锁内检查是否全部终态，再对 `batchId` 调一次 `deliverAsyncOperationResult`。批行锁是必需的：两个 item 可能同时终态，只有一个能生成汇总并唤醒 Agent。

**回灌格式**（工具结果，不放私有凭据、不放整份画布）：

```json
{
  "ok": true,
  "status": "partial",
  "batchId": "batch_...",
  "summary": { "requested": 4, "approved": 3, "succeeded": 2, "failed": 1, "cancelled": 0 },
  "items": [
    {
      "index": 0,
      "taskId": "gen_...",
      "status": "succeeded",
      "assetIds": ["asset_..."],
      "overrides": {
        "modelId": { "from": "model-a", "to": "model-b" },
        "count": { "from": 1, "to": 2 }
      }
    },
    {
      "index": 1,
      "taskId": "gen_...",
      "status": "failed",
      "error": { "code": "generation_provider_error", "message": "...", "retryable": false }
    }
  ]
}
```

规则：

- `overrides` 只列被用户改过的字段，`from/to` 用结构化值；没有改动时省略，不发送空对象。
- 失败 item 保留错误码和可读消息；`retryable` 用 task 的实际错误分类（`GenerationTaskExecutor` 已把可重试/不可重试分开）。
- 复用命中（没有 worker 执行）也要出现在 items 里，`status=succeeded`，并注明 `reused=true`，避免模型误以为没执行。
- 全成功时 `status=succeeded`；全失败 `failed`；混合 `partial`；全部未选/拒绝 `rejected`，没有 items。
- 汇总大小控制在 8 项以内；如果未来放宽批上限，先改这个契约和 UI，不要一次性把 N 条结果塞进模型上下文。

### 3.7 计费：逐项冻结、逐项结算、批总额只做汇总

不新增 `billing_credit_ledger` 类型，也不新增第三套资金状态。批的钱仍然走现有 `gen_freeze` / `gen_settle` / `gen_refund`：

1. **报价**：preflight 对每个选中 item 按目录当前生效价求和；`count` 是同一个任务内的候选数，当前目录价是「一次调用」口径（`V10__provider_credits_admin.sql:79-80`；`GenerationBilling` 也是每个 task 冻结一次，`GenerationBilling.java:50-59`），所以 v1 不拿 `count` 再乘一次单价。如果未来要按产出计价，先给 `ai_model_pricing` 加产出维度并另立定价改造；当前 `ai_model_pricing` 是 model+operation 粒度，没有规格/产出维度（`V17__ai_provider_instance_credentials_and_routes.sql:179-184`），不能对画质/分辨率/数量做虚假加价。
2. **冻结**：在 §3.4 的事务里逐项 `freezeForNewTask`，使用现有 `gen_freeze + taskId`。任何一项失败，整个事务回滚。批的 `total_credits` 是各项冻结额之和，只用于展示/审计，不是第二笔预留。
3. **成功**：每个 task 成功时按现有 `gen_settle` 结算。
4. **失败/取消**：每个 task 按实际终态 `gen_refund` 退款；部分成功自然形成部分结算。
5. **重试**：新 task 新冻结；旧 task 已在失败时退款。不会对同一 task 重复退款，`CreditCaseImpl` 的 reservation/ledger 幂等守卫会挡住重复（`CreditCaseImpl.java:127-185`）。
6. **审批失败/回滚**：事务回滚后不应出现 `gen_freeze`；如果外部入队已发生，worker 找不到 task 会空跑，rescan 不会复活不存在的行。
7. **必需的对账**：PR0 增加一个只读扫描（或定时任务），找出 `billing_credit_reservation.status='frozen'` 且对应 `generation_task` 已终态超过宽限期的记录，按 task 终态幂等 settle/refund；同时修 `GenerationBilling` 不再吞掉异常。没有这个兜底，批量「失败不退」的概率会随 item 数线性上升。

明确不做的：

- 不在批级别做「先执行后扣」；
- 不在审批时只冻结第一项、后续边跑边扣；
- 不把未选中项算进冻结；
- 不让前端计算最终扣费；前端只展示服务端 quote。

### 3.8 生成前体检：分三层，每层只做自己能定论的事

**第 1 层：工具/审批前（host 校验，无副作用）**

在 `request_generation` 构造 wait 之前检查，失败直接作为工具结果返回模型，不 park 审批卡：

- `items` 1..8；`sum(count)` 1..16；prompt 非空且在模型声明上限内。
- `modality` 只允许 `image|video`；`modelId` 必须在目录中 enabled，模态匹配。
- BYOK 常驻模型必须 `credentialReady=true`；不静默回落平台凭据（`StudioAgentByokGuard.java:22-36`；`ByokCatalogScope.java:25-45`）。
- `spec` 必须是该模型能力声明的子集；未声明字段不猜、不默认加；`count` 1..4。
- `referenceAssetIds` 必须存在、属于当前 project、类型匹配；当前 `createFromAgentIntentWithReuse` 把 references 置空（`GenerationTaskCaseImpl.java:218-229`），所以新增引用字段时必须同时补这条校验，否则「参考图缺失」会到 provider 才报。
- 报价可算出；余额不足作为 warning，不直接拒绝（用户还可以减项/换便宜模型）。

这层要求 `createFromAgentIntentWithReuse` 从「modelId/prompt/aspectRatio」扩为接收完整的 spec/count/references（当前签名只有四个参数，且 candidateCount 固定 1，见 `GenerationTaskCaseImpl.java:195-240`）；否则批的规格和数量没有落地入口。

**第 2 层：审批提交（事务内，权威）**

用同一份 preflight 代码重新跑一遍（不要复制一套前端规则），并加：

- 当前 quote 是否过期/价格是否变化；变化则返回 `QUOTE_STALE` 让用户确认，不静默按新价扣。
- 所有选中项的总冻结是否成功；任何一项失败，整批回滚。
- 模型/凭据在提交瞬间是否仍可用；BYOK 凭据停用立即拒绝。

**第 3 层：任务执行（worker）**

- provider 路由、模型能力、参数最终校验；provider 拒绝按现有错误分类处理。
- 可重试错误退避；不可重试错误终态 + 退款。
- 参考图资产在执行前被删除、存储不可用等运行期问题，按任务失败退款；不要把这类运行期失败误报成审批卡错误。

三层的关系：第 1 层让模型有修正机会；第 2 层保证钱和审批一致；第 3 层保证运行期失败有账可退。**不要在前端做第四套校验。**

### 3.9 制作看板

**位置：Agent 侧栏内，聊天流与 composer 之间，可折叠的「本批制作」区。** 不新开画布节点，不另建一个全局任务中心。

理由：批的上下文在 Agent 会话里；用户批准后还停留在同一个侧栏。画布只负责结果节点/定位，不承担批的审批与重试。

看板内容：

- 顶部：`batchId` 短码、状态、`succeeded/total`、已用时间、本次冻结/已结算积分。
- 每个 item 一行：序号、模型、关键规格、状态、当前 taskId 短码、错误摘要、操作。
- 操作：`在画布定位`（有结果节点时）、`重试`（failed 且批未收口）、`取消`（非终态）、`查看详情`。
- 进度：只展示已知状态和已用时；provider 没有上报百分比就不画百分比，避免假进度。当前 task SSE 也没有统一百分比字段（`GenerationTaskController.java:73-109` 只发 task 快照）。
- 批结束后折叠成一行摘要；失败项保留在摘要里，用户可以从摘要重试/查看。

组件复用：

- 用现有 `Task` / `TaskItem` / `TaskTrigger` 原语（与审批卡同一家族），不引入新的任务面板库。
- 不新增第五种通知；结果仍走现有通知/生成流，看板只是批内视图。

### 3.10 审批恢复、取消与幂等

- **幂等**：`generation_batch.approval_wait_id` 唯一；`generation_batch_item (batch_id,item_index)` 唯一；重复批准先按 waitId 查 batch，返回已提交 batch，不新建 item/task/freeze（与现有 `approvalReplay` 同语义，`StudioAgentApprovalSupport.java:335-349`）。现有 replay 从 parked run 的 `result_json` 恢复，批需要在 `result_json` 里带 `batchId`，或回查 `generation_batch.approval_wait_id`；两者选其一，不能只返回 run。
- **审批取消**：用户取消挂起 run 时，现有路径会取消 harness wait 并记录 `cancelled` 决议（`StudioAgentCaseImpl.java:438-467`）。批如果已经创建任务，取消必须逐项 `cancel`，不能只关 wait。
- **审批续跑 stale**：PR0 把 `resume_approval` 加入 sweeper，复用 `runExecutionResume` 和 `latestExecutionInfo`（`StudioAgentAsyncSupport.java:182-247`）。批的 `resume_approval` 和单条同样处理。
- **批执行 stale**：`generation_batch` 定时扫描 `running` 但 current task 全终态的记录，补收口；以 task 终态为唯一事实，不用内存状态。

---

## 4. G11：批准时切换模型和规格

### 4.1 能切到哪些模型

可选集合 = 以下条件的交集：

1. 目录 `ai_model_catalog.enabled=true`。
2. 模态与 item 一致（`image` / `video`）。
3. 模型能力声明支持当前 operation 和引用槽位；能力来自 `ai_model_capability`（`V17__ai_provider_instance_credentials_and_routes.sql:149-162`），目录查询会把 `supportedOperations` / `supportedReferenceSlots` / `supportedGenerationTypes` 合并进 metadata（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/dao/IModelCatalogDao.java:80-123`）。
4. BYOK 常驻模型的全部 enabled 路由平台都被用户已启用的凭据覆盖；否则 `credentialReady=false`，选择面禁用，提交硬拒绝（`StudioAgentByokGuard.java:22-36`；`ByokCatalogScope.java:25-45`）。
5. 没有可用路由/协议运行时的模型不出现（与 `openSession` 的 `unsupportedReason` 同判据，`StudioAgentCaseImpl.java:218-229`）。

**不照搬上游的「只允许平台模型」**：知影的模型中立和 BYOK 是产品约束；只要凭据就绪、全部路由覆盖，就允许用户域模型。但不能出现「名义上 BYOK、实际有路由回落平台密钥」——`ByokCatalogScope` 的全或无判据必须在重新估价前再跑一次。

### 4.2 规格的可选范围

规格只允许模型能力声明的字段：

- 图片：`aspectRatio`（或 `size`）、`resolution`、`quality`、`count`（1..4）；具体枚举来自目录 metadata 的能力声明，不从 UI 硬编码。
- 视频：`aspectRatio`、`durationSeconds`、`resolution`/`quality`、`generateAudio`（若模型声明）、`count`（1..4）。
- 未声明字段不显示；模型不支持当前已有规格时，切换模型直接标红该字段并禁止批准，不静默重置。
- 提示词/引用/目标节点不可改（§3.2）。

现有 `request_generation` 只有 `aspectRatio`（`HostStudioToolExecutor.java:145-155`），所以 PR1 必须先扩展 `spec` 的 schema；否则 G11 的「切换规格」没有可落地的参数。

### 4.3 重新估价

每次模型/规格变更，前端调用 `POST /approvals/{waitId}/quote`；服务端：

1. 用 §4.1 重新解析模型。
2. 用模型能力重新校验 spec。
3. 按目录价（`creditCost` / `ai_model_pricing` 当前生效价，`IModelCatalogDao.java:84-90`、`:105-123`）计算每项和总额；`count` 不乘价（同 §3.7 的 per-invocation 口径）。
4. 返回逐项 `estimatedCredits`、`totalCredits`、`balance`、`warnings`、`quoteId`、`expiresAt`。

不信任前端传回的单价/总价；批准时再算一次。价格表没有规格维度时，切换分辨率/画质不改变价格，UI 要显示「按模型单价估算」，不能假装按规格计价。

### 4.4 审计记录

`agent_approval_resolution` 现有 `arguments_json` 是原始参数、`decided_by` 是决定人（`V59:19-32`、`StudioAgentApprovalSupport.java:291-327`）。G11 增加：

- `effective_arguments_json`：用户最终批准的逐项参数（含模型/spec/count）。
- `overrides_json`：`[{index, fields, from, to}]`，只存改动，不存整份 prompt 的副本。
- `batch_id`：批审计关联。
- 保留 `task_id` 指向第一个/单条任务；逐项 task 由 `generation_batch_item.current_task_id` 关联。

另外：

- 生成任务自己的 `request_payload` 保存最终请求包（已有，`GenerationTaskCaseImpl.java:153-156`），这是执行事实。
- `decided_by` 存实际批准人；v1 只允许会话 owner，所以等于 owner；如果将来允许委托审批，必须存真实 actor，不能写 session owner。
- 不在审计里写 BYOK 密钥、完整渠道凭据或私有主机；只写目录 modelId 和渠道标识（如果需要渠道，写公开的逻辑 id，不写 key）。

### 4.5 回灌给模型：要告诉它参数被改过

要告诉，而且要用结构化方式告诉：

```json
{
  "userOverrides": [
    { "index": 0, "fields": ["modelId", "count"], "from": { "modelId": "model-a", "count": 1 }, "to": { "modelId": "model-b", "count": 2 } }
  ],
  "approvedIndexes": [0, 2]
}
```

规则：

- 只在有改动时出现；没有改动不发送空对象。
- `approvedIndexes` 是选中且实际创建的 item 索引；未选中的不出现。
- 模型看到后不得再对同一 item 重发原参数；如果模型认为新模型不合适，应在下一轮用文字说明或重新请求，而不是偷偷改回。
- 不要把完整 `effective_arguments_json` 回灌给模型（会占上下文，也可能带不需要的引用）；只给 diff 和索引。

### 4.6 一个必须改的 grant 匹配点

当前 `ApprovalGrant` 只有 `toolName/arguments/approved/delivery`（`backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/agent/model/AgentTurnContext.java:70-83`），`grantFor` 要求模型重试的 arguments 与 wait 原始 arguments 完全相等（`HostStudioToolExecutor.java:433-439`）。

G11 下用户改了参数，模型重试时仍可能带原始 arguments；如果继续按「arguments 完全相等」匹配，host 会认为这不是已批准调用，重新 park 一张审批卡。**修复方式：**

- `ApprovalGrant` 增加 `callId` 和 `effectiveArguments`。
- `request_generation` 的 grant 匹配改为「`toolName` + `callId`」；实际创建任务用 grant.delivery 里的 batch/task 结果，不信任模型重试的参数。
- `workspace_propose_ops` 保持现有的「toolName + arguments 完全相等」，因为画布 ops 必须按用户看到的原始提案应用。

这是 G11 后端最容易漏、也最容易在评审里被追问的一点；PR1 必须有测试覆盖「用户改模型后，模型用原参数重试仍只执行一次、不会二次审批」。

---

## 5. 数据与接口草案

### 5.1 迁移草案

```sql
-- 1) 批
create table generation_batch (
    batch_id varchar(64) primary key,
    project_id varchar(40) not null references studio_project(id) on delete cascade,
    workspace_id varchar(40) not null,
    session_id varchar(40) not null references agent_session(id) on delete cascade,
    owner_user_id varchar(40) not null references identity_user(id) on delete cascade,
    approval_wait_id varchar(80) not null,
    status varchar(16) not null,
    item_count int not null,
    selected_count int not null,
    total_credits int not null default 0,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    constraint generation_batch_wait_uq unique (approval_wait_id),
    constraint generation_batch_status_check
        check (status in ('queued', 'running', 'succeeded', 'partial', 'failed', 'cancelled')),
    constraint generation_batch_counts_check
        check (item_count >= 0 and selected_count >= 0 and selected_count <= item_count)
);
create index generation_batch_owner_idx
    on generation_batch (owner_user_id, updated_at desc);
create index generation_batch_session_idx
    on generation_batch (session_id, updated_at desc);

-- 2) 批内逻辑项；current_task_id 指向当前尝试，旧尝试留在 generation_task
create table generation_batch_item (
    batch_id varchar(64) not null references generation_batch(batch_id) on delete cascade,
    item_index int not null,
    original_request_json jsonb not null,
    effective_request_json jsonb not null,
    overrides_json jsonb,
    selected boolean not null default true,
    status varchar(16) not null,
    current_task_id varchar(64) references generation_task(task_id) on delete set null,
    error_json jsonb,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    primary key (batch_id, item_index),
    constraint generation_batch_item_status_check
        check (status in ('pending', 'queued', 'submitted', 'running',
                          'succeeded', 'failed', 'cancelled', 'not_selected')),
    constraint generation_batch_item_index_check check (item_index >= 0)
);
create unique index generation_batch_item_task_uq
    on generation_batch_item (current_task_id)
    where current_task_id is not null;
create index generation_batch_item_status_idx
    on generation_batch_item (batch_id, status);

-- 3) 审批审计扩展（不重命名现有 arguments_json，保留原义）
alter table agent_approval_resolution
    add column if not exists batch_id varchar(64),
    add column if not exists effective_arguments_json jsonb,
    add column if not exists overrides_json jsonb;
create index if not exists agent_approval_resolution_batch_idx
    on agent_approval_resolution (batch_id);
```

不新增 `billing_credit_ledger` 类型、不新增 `gen_batch_*` 资金行。`total_credits` 仅汇总展示。

### 5.2 HTTP 接口

沿用 `/api/v1/studio` 与 `/api/v1/generation-tasks` 的现有风格：

| 方法 | 路径 | 用途 |
|---|---|---|
| `GET` | `/api/v1/studio/models?modality=video&composerCapabilities=true` | 复用现有目录接口，给 G11 选择模型和规格枚举；只返回 enabled 且凭据就绪的模型 |
| `POST` | `/api/v1/studio/agent/sessions/{sessionId}/approvals/{waitId}/quote` | 对当前 wait + 用户改动做无副作用预检/重估价；返回逐项 quote、warnings、quoteId |
| `POST` | `/api/v1/studio/agent/sessions/{sessionId}/approvals/{waitId}` | 批准/拒绝；批准 batch 时 body 增加 `items[]` 和 `quoteId` |
| `GET` | `/api/v1/generation-batches/{batchId}` | 批详情：聚合状态 + 逐项 current task 快照 |
| `POST` | `/api/v1/generation-batches/{batchId}/cancel` | 取消未完成项并退款，已成功项保留 |
| `POST` | `/api/v1/generation-batches/{batchId}/items/{index}/retry` | 批未收口时重试 failed 项；创建新 task，更新 current_task_id |
| `GET` | `/api/v1/generation-tasks/{taskId}/events` | 现有单任务 SSE，批看板仍可用它做详情 |

批准 body 草案：

```json
{
  "decision": "approve",
  "note": "第三条换模型",
  "quoteId": "quote_...",
  "items": [
    { "index": 0, "selected": true, "modelId": "model-b", "spec": { "count": 2 } },
    { "index": 1, "selected": false }
  ]
}
```

`items` 只对 `request_generation` 的批生效；`workspace_propose_ops` 继续使用现有 `workspaceSnapshot/opsApplied/...` 字段。服务端忽略客户端传来的 prompt/references/taskId。

### 5.3 SSE

复用现有 run 事件通道（`StudioAgentController.java:176-220`），新增/扩展：

| 事件 | 何时 | 载荷 |
|---|---|---|
| `approval.requested` | 批 wait 建立时 | `approval: {waitId, toolName:"request_generation", callId, arguments:{items, quote, batchMode:true}}` |
| `run.waiting_approval` | 同上 | `{waitId, batchMode:true}` |
| `batch.submitted` | 批任务创建并入队后、`run.waiting_async` 前 | `{batchId, waitId, items:[{index, taskId, status}]}` |
| `generation.submitted` | 现有 ASYNC 事件 | 单条保持 `taskId`；批用 `batch.submitted`，不把 batchId 塞进 `taskId` |
| `run.waiting_async` | 批挂起 | `{waitId, operationId:batchId, batchId}` |
| `batch.completed` | 最后一个 item 终态、汇总生成后 | `{batchId, summary, items}`；在续跑 run 上发，旧 run 的 SSE 已收线 |

这里刻意不新增 `batch.item.updated` 到旧 run 的 SSE：`run.waiting_async` 已经是终态事件，Controller 会在它之后 complete emitter（`StudioAgentController.java:223-225`），后续 item 进度发不到旧连接。**看板的权威数据源是 `GET /generation-batches/{batchId}`**：批非终态时每 2 秒轮询，终态后停止；`batch.submitted` / `batch.completed` 只做生命周期提示。不要依赖 SSE 做计费或最终状态判断。若以后要做逐项实时推送，另开 `GET /generation-batches/{batchId}/events`，不要复用已关闭的 run 流。

### 5.4 前端组件

- **审批卡**：扩展现有 `AgentPreviewTask` 为 batch 形态，复用 `Task` / `TaskItem`；新增逐项 checkbox、模型 select、规格字段、逐项错误行。不要新造一套卡片。
- **制作看板**：新增 `BatchProductionBoard`（Agent 侧栏内），复用现有 `Task` 原语；数据源 `GET /generation-batches/{batchId}` 轮询，`batch.submitted` / `batch.completed` 只做生命周期提示。
- **状态存储**：看板数据放在会话级 hook（例如 `use-agent-batch`），不复制到画布节点/全局 store；刷新后从接口重取。
- **权限**：审批卡只在会话 owner 的 session 里出现；非 owner 的 `GET/POST` 返回 404（沿用 `requireOwnedSession` 的语义，`StudioAgentCaseImpl.java:549-555`）。

---

## 6. 分期与拆包

### PR0 — 可靠性前置（建议独立，不并入功能 PR）

范围：

- 把 `resume_approval` 加入 stale sweeper（复用现有 `runExecutionResume` / `latestExecutionInfo`）。
- 修 `GenerationBilling` 的 settle/refund 吞异常；增加 frozen + terminal task 的对账扫描（幂等引用现有 settle/refund）。
- 不改变单条审批的接口。

依赖：无。

验收证据：

- 单测：`resume_approval` 停在 queued/running 被扫到后只 re-drive 一次；已终态不重复结算/退款。
- 单测：`GenerationBilling` 在结算异常时不再静默成功；对账扫描能把 frozen + 已失败 task 退掉。
- 现有 `mvn test -f backend/pom.xml` 通过。

### PR1 — 批的领域模型、预检、审批事务、G11 后端

范围：

- `request_generation` 的 `items[]` schema 与兼容折叠。
- `generation_batch` / `generation_batch_item` / `agent_approval_resolution` 迁移。
- preflight + quote（模型/规格/BYOK/引用/额度）。
- 审批事务内创建 N 个 task、逐项冻结、post-commit 入队、幂等 replay。
- G11 的 grant 匹配（callId）、effective args/overrides 审计。
- 单条路径行为不变；批的 UI 可以先用 API 测试。

依赖：PR0（退款/续跑可靠性）。

验收证据：

- 迁移在空库与既有库各跑一次（Flyway）。
- 单测：1..8 项、总数 16、模型模态不匹配、BYOK 未就绪、引用缺失、spec 不支持、额度不足。
- 集成测试：2 项批，1 项冻结失败 → 0 个 task、0 条 freeze、wait 仍 OPEN；重复批准只产生 1 个 batch/2 个 task。
- 集成测试：用户改模型后，模型用原参数重试 → 只执行一次，不再 park。
- 手工 SQL：`billing_credit_ledger` 每个 task 只有一对 freeze/settle 或 freeze/refund。
- `mvn test -f backend/pom.xml` 通过。

### PR2 — 批执行、汇总回报、取消/重试、SSE

范围：

- `GenerationBatchCase` 聚合；`GenerationTerminalEffects.wakeAgent` 按 batch item 分流，最后一个 item 终态时在批行锁内一次 `deliverAsyncOperationResult(batchId, summary)`。
- `AgentAsyncOperationException`/`StudioAgentTurnRunner` 的 batch 分支；`run.waiting_async` 带 batchId。
- 取消/重试 API；`batch.submitted` / `batch.completed` 生命周期事件（逐项进度走看板轮询）。
- `StudioAgentAsyncSupport` 批续跑 stale 收口（与 PR0 的 sweeper 衔接）。

依赖：PR1。

验收证据：

- 集成测试：2 项批，1 成功 1 失败 → 只 resume 一次，Agent 收到的 items 长度 2、summary 正确。
- 集成测试：取消 1 项 → 仅未完成项退款，成功项 settle。
- 集成测试：worker 重启/消息丢失 → rescan + batch 收口只发生一次。
- 单测：重复 `deliverAsyncOperationResult` 不产生第二个 resume run。
- `mvn test -f backend/pom.xml` 通过。

### PR3 — 审批卡、制作看板、G11 UI

范围：

- 批量审批卡（全选/逐项勾选/模型/规格/逐项错误）。
- `BatchProductionBoard` 与状态轮询/SSE 合并。
- quote 接口接入；价格变化/模型不可用的提示。
- 拒绝备注、空选择、批结束摘要。
- 不新增组件库；复用 `Task` 原语与现有 `model-picker`/表单原语。

依赖：PR1（API）+ PR2（批状态/事件）。

验收证据：

- 组件测试：全选/取消一项/改模型/改数量；提交 body 只含 selected/modelId/spec。
- 组件测试：quote 过期/模型不可用/额度不足的提示；不能提交有硬错误的项。
- 组件测试：批看板 4 种状态（running/partial/succeeded/failed）、重试、取消、定位。
- `npm run lint --prefix web`、`npm run build --prefix web` 通过。
- 手工：真实 2 项批，一项成功一项失败，看板与 Agent 汇总一致。

### 可合并/可拆边界

- PR1 的迁移和审批事务是硬依赖；不要拆成「先建表后写逻辑」两个不可独立验收的包。
- PR2 的聚合收口和 PR1 的创建可以在同一分支开发，但必须分两个可回滚 commit/PR；否则无法单独验证「只 resume 一次」。
- PR3 的审批卡和看板可以分两个前端 commit，但同一能力的两处状态必须共用一个 batch 数据源，不能各自维护一份。

---

## 7. 未决点清单

> 写法参照 `docs/design/agent-memory-reasoning-usage.md` §8：每条给选项、推荐和理由。2026-11-14 owner 裁决：19 条全部采纳推荐项，实现按 §6 PR0→PR3 推进。

| # | 问题 | 选项 | 推荐（已采纳） | 理由 |
|---|---|---|---|---|
| 1 | 批的边界 | A 同一回合连续生成调用自动归并；B 模型显式 `items[]`；C 两者都支持 | **B** | 当前 ai4j 串行控制流第一个审批就中断，自动归并不可靠；显式批可校验、可审计 |
| 2 | 工具形态 | A 扩展现有 `request_generation`；B 新增 `request_generation_batch` | **A** | 审批/计费/续跑只有一条路径，避免复制实现；单条=items.length 1 |
| 3 | 单批上限 | A 4 项；B 8 项；C 16 项 | **B（8 项，总产出 16）** | 覆盖常见分镜批，又不让一次审批把队列/冻结额打爆 |
| 4 | 审批粒度 | A 整批全有或全无；B 默认全选 + 逐项取消/改参数 | **B** | 用户需要去掉个别失败项；全有或全无会逼用户重来 |
| 5 | 选中项计费 | A 逐项 `gen_freeze`，同一事务；B 批级单次冻结 | **A** | 复用现有幂等/预留/退款路径；批总额只求和，不造第二套资金状态 |
| 6 | 并发上限 | A 只靠现有 worker（默认 2）；B 新增 batch 调度器；C 按套餐 `max_concurrent_gen` 在入队前计数 | **A（v1）**，C 作为企业版后续 | 现在没有 per-user 闸门，新增调度器会复制队列；v1 先让队列做唯一并发权威 |
| 7 | 用户级并发 | A v1 不做；B 现在就按 `max_concurrent_gen` 拒绝 | **A** | 字段尚未被执行，贸然接入会影响所有生成入口；另立任务做公平性 |
| 8 | 部分失败重试 | A 批未收口时逐项新 task；B 批结束后复活旧批 | **A** | 旧批已给 Agent 汇总，复活会让同一 ReAct 回合收到两次结果 |
| 9 | 批汇总时机 | A 每个 item 终态都唤醒；B 全部终态一次汇总 | **B** | 避免 N 个续跑回合和重复扣对话费 |
| 10 | 审批人 | A 只允许会话 owner；B 允许项目 owner/editor | **A（v1）** | 现在扣的是 session owner 的积分，session 也按 user+workspace 隔离；委托审批要同时解决共享会话和计费主体 |
| 11 | 模型范围 | A 同模态平台模型；B 平台 + BYOK 就绪的用户域模型 | **B** | 模型中立和 BYOK 是产品约束；全或无凭据判据挡住平台回落 |
| 12 | 规格范围 | A 模型能力声明字段；B 固定四字段 | **A**，缺声明时退回固定四字段 | 不同模型参数差异大；硬编码会把厂商私有字段带进核心 |
| 13 | 规格价格 | A 只按模型的一次调用单价；B 现在就做规格/产出分档价 | **A（v1）** | `ai_model_pricing` 现在没有规格或产出维度；先不编造分档价，后续另立定价改造 |
| 14 | 切换后是否告知模型 | A 不回灌；B 紧凑 diff | **B** | 模型不知道用户改过会重复原提案；整份参数又太占上下文 |
| 15 | 审批卡可改提示词 | A 可以；B 不可以，只能拒绝并写原因 | **B** | 改提示词等于换意图，审批对象失真；拒绝 note 已能表达修改方向 |
| 16 | 看板位置 | A Agent 侧栏；B 画布悬浮层；C 全局任务中心 | **A** | 批的上下文在会话里；画布只负责结果定位；全局中心是 K7 的另一件事 |
| 17 | 审批过期 | A 不自动过期，批准时重新报价；B wait 到期自动取消 | **A（v1）** | 现有 wait 没有 dueAt；自动取消会丢用户正在编辑的批；重新报价足够 |
| 18 | 空选择语义 | A 当作 reject 续跑；B 保持 wait 等待 | **A** | 不创建空批；模型收到「没有选中项」可重新规划，不会永久挂起 |
| 19 | 报价有效期 | A 2 分钟；B 5 分钟；C 不设 | **B（5 分钟）** | 给用户改多项的时间；批准时仍以服务端重算为准，TTL 只用于提示 |

---

## 8. 本文的验证边界

本文只交付设计，不写实现代码。写作时实际执行的核对：

- 本仓代码引用：`grep -n` / `Select-String` 对照工作树；逐条输出见 `closeout.md`。
- 文档引用的本仓路径：逐条 `test -f` 检查；输出见 `closeout.md`。
- 上游只读副本：`GIT_NO_LAZY_FETCH=1 git cat-file` / `git show`；可读与不可读对象见 §2.1。
- 未执行：`mvn test`、`npm run build`、`npm run lint`（本任务没有代码改动；实现 PR 各自执行）。
- 未核实：上游 E1 的批并发实现、`canvas_preflight` 的具体检查项、`canvas_build_board` 的布局；G11 的 v1.8.3 具体 diff。文中已按「未能读取」标注，不把推断写成事实。
