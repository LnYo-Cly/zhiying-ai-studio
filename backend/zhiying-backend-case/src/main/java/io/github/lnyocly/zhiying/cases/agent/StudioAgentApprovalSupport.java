package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalQuoteRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.billing.ByokCatalogScope;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.GenerationCreation;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskViews;
import io.github.lnyocly.zhiying.cases.generation.batch.GenerationBatchCase;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentApprovalResolutionRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.domain.agent.serial.SerialTaskPolicy;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentApprovalResolutionEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

/**
 * H3 durable APPROVAL wait handling: list/find waits for the approval cards and deliver
 * the host decision back into the harness so the same execution resumes. Extracted from
 * {@link StudioAgentCaseImpl} to keep that orchestrator within the source-size budget.
 */
final class StudioAgentApprovalSupport {

    /** Mirror of HostStudioToolExecutor.REQUEST_GENERATION (tool-name contract). */
    private static final String TOOL_REQUEST_GENERATION = "request_generation";

    private final AgentMessageRepository messages;
    private final AgentRunRepository runs;
    /** Terminal resolution ledger; null only on the no-persistence compat wiring. */
    private final AgentApprovalResolutionRepository resolutions;
    private final AgentRuntimePort reactGateway;
    private final GenerationTaskCaseImpl generationTaskService;
    private final CreditCaseImpl creditService;
    private final ModelCatalogRepository modelCatalog;
    private final UserProviderCredentialRepository userCredentials;
    private final StudioAgentSkillSelection skillSelection;
    private final StudioAgentPayloadMapper payloads;
    private final StudioAgentTurnRunner turnRunner;
    /** Post-commit turn submission owned by the case impl (executor + tx sync). */
    private final Consumer<Runnable> turnSubmitter;
    /** Null only on the pre-batch compatibility wiring used by older tests. */
    private final GenerationBatchCase batchApproval;
    /** C3 project action policy; null only on the compatibility wiring without persistence. */
    private final StudioAgentActionPolicy actionPolicy;

    StudioAgentApprovalSupport(AgentMessageRepository messages,
                               AgentRunRepository runs,
                               AgentApprovalResolutionRepository resolutions,
                               AgentRuntimePort reactGateway,
                               GenerationTaskCaseImpl generationTaskService,
                               CreditCaseImpl creditService,
                               ModelCatalogRepository modelCatalog,
                               UserProviderCredentialRepository userCredentials,
                               StudioAgentSkillSelection skillSelection,
                               StudioAgentPayloadMapper payloads,
                               StudioAgentTurnRunner turnRunner,
                               Consumer<Runnable> turnSubmitter) {
        this(messages, runs, resolutions, reactGateway, generationTaskService, creditService, modelCatalog,
                userCredentials, skillSelection, payloads, turnRunner, turnSubmitter, null, null);
    }

    StudioAgentApprovalSupport(AgentMessageRepository messages,
                               AgentRunRepository runs,
                               AgentApprovalResolutionRepository resolutions,
                               AgentRuntimePort reactGateway,
                               GenerationTaskCaseImpl generationTaskService,
                               CreditCaseImpl creditService,
                               ModelCatalogRepository modelCatalog,
                               UserProviderCredentialRepository userCredentials,
                               StudioAgentSkillSelection skillSelection,
                               StudioAgentPayloadMapper payloads,
                               StudioAgentTurnRunner turnRunner,
                               Consumer<Runnable> turnSubmitter,
                               GenerationBatchCase batchApproval,
                               StudioAgentActionPolicy actionPolicy) {
        this.batchApproval = batchApproval;
        this.actionPolicy = actionPolicy;
        this.messages = messages;
        this.runs = runs;
        this.resolutions = resolutions;
        this.reactGateway = reactGateway;
        this.generationTaskService = generationTaskService;
        this.creditService = creditService;
        this.modelCatalog = modelCatalog;
        this.userCredentials = userCredentials;
        this.skillSelection = skillSelection;
        this.payloads = payloads;
        this.turnRunner = turnRunner;
        this.turnSubmitter = turnSubmitter;
    }

    List<Map<String, Object>> listPendingApprovals(AgentSessionEntity session) {
        return reactGateway.listPendingApprovals(session.getId()).stream()
                .map(this::withParsedArguments)
                .toList();
    }

    /** One open approval view with parsed arguments, or null when absent/resolved/foreign. */
    Map<String, Object> approvalView(String sessionId, String waitId) {
        Map<String, Object> wait = reactGateway.findApprovalWait(sessionId, waitId);
        return wait == null ? null : withParsedArguments(wait);
    }

    Map<String, Object> quoteApproval(AgentSessionEntity session, String waitId,
                                      ApprovalQuoteRequestDTO request) {
        Map<String, Object> wait = reactGateway.findApprovalWait(session.getId(), waitId);
        if (wait == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "APPROVAL_NOT_FOUND",
                    "approval wait not found or already resolved", false);
        }
        if (!TOOL_REQUEST_GENERATION.equals(String.valueOf(wait.get("toolName")))) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "APPROVAL_NOT_GENERATION",
                    "quote is only available for request_generation approvals", false);
        }
        if (batchApproval == null) {
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "GENERATION_BATCH_UNAVAILABLE",
                    "generation batch support is not wired", false);
        }
        Map<String, Object> arguments = wait.get("arguments") == null ? Map.of()
                : payloads.readJson(String.valueOf(wait.get("arguments")));
        return batchApproval.quote(session, waitId, arguments, request);
    }

    private Map<String, Object> withParsedArguments(Map<String, Object> wait) {
        Map<String, Object> view = new HashMap<>(wait);
        view.put("arguments", wait.get("arguments") == null ? Map.of()
                : payloads.readJson(String.valueOf(wait.get("arguments"))));
        return view;
    }

    /**
     * Deliver the user's decision into a durable APPROVAL wait. The wait — not the request —
     * carries the tool call; an approved request_generation creates exactly one task
     * (idempotent on waitId) and freezes credits, then the same execution resumes.
     */
    Map<String, Object> deliverApproval(AgentSessionEntity session, String waitId,
                                        ApprovalDecisionRequestDTO request) {
        String decision = request == null ? null : request.decision();
        boolean approved = "approve".equals(decision);
        if (!approved && !"reject".equals(decision)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "APPROVAL_DECISION_INVALID",
                    "decision must be approve or reject", false);
        }
        // Idempotency: a second decision for a wait whose parked run already resolved
        // replays the recorded outcome instead of double-creating tasks/runs.
        AgentRunEntity parked = runs.findByWaitId(session.getId(), session.getUserId(), waitId);
        if (parked != null && !"waiting_approval".equals(parked.getStatus())) {
            return approvalReplay(waitId, parked);
        }
        Map<String, Object> wait = reactGateway.findApprovalWait(session.getId(), waitId);
        if (wait == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "APPROVAL_NOT_FOUND",
                    "approval wait not found or already resolved", false);
        }
        String toolName = String.valueOf(wait.get("toolName"));
        Map<String, Object> arguments = wait.get("arguments") == null ? Map.of()
                : payloads.readJson(String.valueOf(wait.get("arguments")));
        // C3：项目级高成本动作策略。reject 恒放行（会话属主必须能清理自己的挂起等待）。
        if (actionPolicy != null) actionPolicy.requireApprovalAllowed(session, toolName, arguments, request);

        Map<String, Object> delivery = new HashMap<>();
        delivery.put("waitId", waitId);
        delivery.put("approved", approved);
        delivery.put("decision", approved ? "approve" : "reject");
        if (request.note() != null && !request.note().isBlank()) {
            delivery.put("note", request.note());
        }
        // Host-apply receipt for ops batches: the frontend counted skipped ops at apply
        // time; the delivery carries it back so the resumed tool output records it.
        if (request.opsApplied() != null) {
            delivery.put("opsApplied", request.opsApplied());
        }
        if (request.opsSkipped() != null) {
            delivery.put("opsSkipped", request.opsSkipped());
        }
        if (request.skippedKinds() != null && !request.skippedKinds().isEmpty()) {
            delivery.put("skippedKinds", request.skippedKinds());
        }
        delivery.put("decidedBy", session.getUserId());
        delivery.put("decidedAtEpochMs", Instant.now().toEpochMilli());

        // BYOK 常驻条目凭据未就绪 → 恢复回合不得回落平台计费。
        StudioAgentByokGuard.requireReady(session.getUserId(), session.getModelId(), modelCatalog, userCredentials);
        int chatCost = modelCreditCost(session.getUserId(), session.getModelId());
        if (chatCost > 0 && creditService.balance(session.getUserId()) < chatCost) {
            throw new ApiProblem(HttpStatus.PAYMENT_REQUIRED, "INSUFFICIENT_CREDITS",
                    "积分不足，当前余额 " + creditService.balance(session.getUserId()) + "，需要 " + chatCost, false);
        }
        String modelId = null;
        String prompt = null;
        if (approved && TOOL_REQUEST_GENERATION.equals(toolName) && batchApproval == null) {
            modelId = textOrNull(arguments.get("modelId"));
            prompt = textOrNull(arguments.get("prompt"));
            if (prompt == null) {
                throw new ApiProblem(HttpStatus.BAD_REQUEST, "APPROVAL_PAYLOAD_INVALID",
                        "approval payload has no prompt", false);
            }
        }

        // The parked run's outcome is the delivered decision. Closing it is this
        // transaction's FIRST write: the status='waiting_approval' guard makes a
        // concurrent duplicate block on the row lock, observe 0 rows after the
        // winner commits, and replay the committed result — before it has staged
        // any message/run/task writes of its own.
        Instant now = Instant.now();
        String resumeRunId = payloads.id("run");
        if (parked != null) {
            int closed = runs.closeWaitingRun(parked.getId(), parked.getUserId(), "waiting_approval",
                    payloads.writeJson(Map.of(
                            "waitId", waitId, "decision", delivery.get("decision"),
                            "resumedByRunId", resumeRunId)), now);
            if (closed == 0) {
                AgentRunEntity committed = runs.findByWaitId(
                        session.getId(), session.getUserId(), waitId);
                return approvalReplay(waitId, committed == null ? parked : committed);
            }
        }

        String taskId = null;
        GenerationBatchCase.Outcome batchOutcome = null;
        if (approved && TOOL_REQUEST_GENERATION.equals(toolName)) {
            if (batchApproval != null) {
                batchOutcome = batchApproval.execute(session, waitId, arguments, request,
                        intentKey(session.getId(), waitId, arguments.get(SerialTaskPolicy.EPISODE_INDEX_ARG)));
                approved = batchOutcome.approved();
                taskId = batchOutcome.firstTaskId();
                delivery.put("approved", approved);
                delivery.put("decision", approved ? "approve" : "reject");
                delivery.putAll(batchOutcome.deliveryExtras());
                if (batchOutcome.taskResult() != null) {
                    delivery.put("taskResult", batchOutcome.taskResult());
                }
                if (!approved && !delivery.containsKey("note")) {
                    delivery.put("note", "用户没有选择任何生成项");
                }
            } else {
                GenerationCreation creation = generationTaskService.createFromAgentIntentWithReuse(
                        session.getWorkspaceId(), modelId, prompt, textOrNull(arguments.get("aspectRatio")),
                        intentKey(session.getId(), waitId, arguments.get(SerialTaskPolicy.EPISODE_INDEX_ARG)));
                taskId = creation.task().taskId();
                delivery.put("taskId", taskId);
                if (creation.reused()) {
                    delivery.put("taskResult", GenerationTaskViews.agentResult(creation.task()));
                }
            }
        }

        Map<String, Object> userContent = new HashMap<>();
        userContent.put("text", decisionText(approved, toolName, arguments,
                delivery.get("note") == null ? request.note() : String.valueOf(delivery.get("note"))));
        userContent.put("approval", Map.of(
                "waitId", waitId, "decision", delivery.get("decision"), "toolName", toolName));
        insertMessage(session, "user", userContent, null, null, now);

        AgentRunEntity run = new AgentRunEntity();
        run.setId(resumeRunId);
        run.setSessionId(session.getId());
        run.setUserId(session.getUserId());
        run.setStatus("queued");
        run.setTriggerKind("resume_approval");
        Map<String, Object> runRequest = new HashMap<>();
        runRequest.put("waitId", waitId);
        runRequest.put("decision", delivery.get("decision"));
        runRequest.put("toolName", toolName);
        if (taskId != null) runRequest.put("taskId", taskId);
        run.setRequestJson(payloads.writeJson(runRequest));
        run.setResultJson("{}");
        run.setStartedAt(now);
        runs.insert(run);

        // Terminal decision history in the same tx as the parked-run close: a failed write keeps it retryable.
        recordResolution(session, waitId, parked == null ? null : parked.getId(), resumeRunId,
                wait, approved ? "approved" : "rejected", request, taskId, now, batchOutcome);

        List<String> runtimeSkillNames = skillSelection == null
                ? List.of() : skillSelection.runtimeNames(readSelectedSkillIds(session));
        AgentTurnContext.ApprovalGrant grant = new AgentTurnContext.ApprovalGrant(
                toolName, arguments, approved, delivery, textOrNull(wait.get("callId")),
                batchOutcome == null ? payloads.writeJson(arguments) : batchOutcome.effectiveArgumentsJson());
        Map<String, Object> snapshot = request.workspaceSnapshot();
        turnSubmitter.accept(() -> turnRunner.runApproval(session, run, grant, snapshot,
                chatCost, runtimeSkillNames));

        Map<String, Object> result = new HashMap<>();
        result.put("ok", true);
        result.put("waitId", waitId);
        result.put("decision", delivery.get("decision"));
        result.put("run", payloads.toRun(run));
        result.put("streamUrl", "/api/v1/studio/agent/runs/" + run.getId() + "/events");
        if (taskId != null) result.put("taskId", taskId);
        if (batchOutcome != null && batchOutcome.batchId() != null) {
            result.put("batchId", batchOutcome.batchId());
            result.put("taskIds", batchOutcome.taskIds());
        }
        return result;
    }

    /**
     * User-cancelled approval wait (the parked run was cancelled, which cascades the
     * harness wait). {@code waitView} is the open-wait view captured before the
     * harness-side cancel; it may be null when the wait was already gone.
     */
    void recordCancellation(AgentRunEntity run, String waitId, Map<String, Object> waitView) {
        recordResolution(run, waitId, run.getId(), null, waitView, "cancelled", null, null,
                Instant.now());
    }

    /** Run cancel on a parked batch: cancel the item tasks, not only the durable wait (§3.10). */
    void cancelBatchForRun(Map<String, Object> parked) {
        Object batchId = parked == null ? null : parked.get("batchId");
        if (batchId != null && batchApproval != null) batchApproval.cancelBatch(String.valueOf(batchId));
    }

    private void recordResolution(AgentSessionEntity session, String waitId, String parkedRunId,
                                  String resumeRunId, Map<String, Object> wait, String verdict,
                                  ApprovalDecisionRequestDTO request, String taskId, Instant now,
                                  GenerationBatchCase.Outcome batchOutcome) {
        AgentApprovalResolutionEntity row = baseRow(waitId, session.getId(), session.getUserId(),
                parkedRunId, resumeRunId, wait, verdict, session.getUserId(), now);
        if (request != null) {
            row.setNote(request.note());
            row.setOpsApplied(request.opsApplied());
            row.setOpsSkipped(request.opsSkipped());
            if (request.skippedKinds() != null && !request.skippedKinds().isEmpty()) {
                row.setSkippedKindsJson(payloads.writeJson(request.skippedKinds()));
            }
        }
        if (batchOutcome != null) {
            row.setBatchId(batchOutcome.batchId());
            row.setEffectiveArgumentsJson(batchOutcome.effectiveArgumentsJson());
            row.setOverridesJson(batchOutcome.overridesJson());
        }
        row.setTaskId(taskId);
        insertResolution(row);
    }

    private void recordResolution(AgentRunEntity run, String waitId, String parkedRunId,
                                  String resumeRunId, Map<String, Object> wait, String verdict,
                                  String note, String taskId, Instant now) {
        AgentApprovalResolutionEntity row = baseRow(waitId, run.getSessionId(), run.getUserId(),
                parkedRunId, resumeRunId, wait, verdict, run.getUserId(), now);
        row.setNote(note);
        row.setTaskId(taskId);
        insertResolution(row);
    }

    private AgentApprovalResolutionEntity baseRow(String waitId, String sessionId, String userId,
                                                  String runId, String resumeRunId,
                                                  Map<String, Object> wait, String verdict,
                                                  String decidedBy, Instant resolvedAt) {
        AgentApprovalResolutionEntity row = new AgentApprovalResolutionEntity();
        row.setWaitId(waitId);
        row.setSessionId(sessionId);
        row.setUserId(userId);
        row.setRunId(runId);
        row.setResumeRunId(resumeRunId);
        if (wait != null) {
            row.setToolName(textOrNull(wait.get("toolName")));
            row.setCallId(textOrNull(wait.get("callId")));
            // approvalView carries the raw arguments JSON string; the parsed view
            // (cancel path) carries a Map — both must serialize back to JSONB.
            Object arguments = wait.get("arguments");
            if (arguments instanceof String raw) {
                row.setArgumentsJson(raw.isBlank() ? null : raw);
            } else if (arguments != null) {
                row.setArgumentsJson(payloads.writeJson(arguments));
            }
            Object createdAt = wait.get("createdAtEpochMs");
            if (createdAt instanceof Number number) {
                row.setWaitCreatedAt(Instant.ofEpochMilli(number.longValue()));
            }
        }
        row.setVerdict(verdict);
        row.setDecidedBy(decidedBy);
        row.setResolvedAt(resolvedAt);
        return row;
    }

    private void insertResolution(AgentApprovalResolutionEntity row) {
        // resolutions is null only on the compat wiring used by non-DB hosts/tests.
        if (resolutions != null) {
            resolutions.insertIfAbsent(row);
        }
    }

    /**
     * Replay the committed outcome of an already-decided wait. When the parked run
     * recorded which run resumed it, surface that run and its stream so a repeated
     * click can still attach to the live continuation.
     */
    private Map<String, Object> approvalReplay(String waitId, AgentRunEntity parked) {
        Map<String, Object> replay = new HashMap<>(payloads.readJson(parked.getResultJson()));
        replay.put("ok", true);
        replay.put("waitId", waitId);
        replay.put("idempotent", true);
        Object resumedId = replay.get("resumedByRunId");
        AgentRunEntity shown = parked;
        if (resumedId != null) {
            AgentRunEntity resumed = runs.findById(String.valueOf(resumedId));
            if (resumed != null) shown = resumed;
        }
        replay.put("run", payloads.toRun(shown));
        replay.put("streamUrl", "/api/v1/studio/agent/runs/" + shown.getId() + "/events");
        return replay;
    }

    /** Transcript-visible text for the user's decision (also feeds fallback history). */
    private static String decisionText(boolean approved, String toolName, Map<String, Object> arguments, String note) {
        String label = TOOL_REQUEST_GENERATION.equals(toolName) ? generationLabel(arguments)
                : "画布操作「" + (arguments.get("summary") == null ? toolName : String.valueOf(arguments.get("summary"))) + "」";
        if (approved) return "已批准 " + label;
        String reason = note == null || note.isBlank() ? null : note.strip();
        return reason == null ? "已拒绝 " + label : "已拒绝 " + label + "：" + reason;
    }

    private static String generationLabel(Map<String, Object> arguments) {
        String modelId = textOrNull(arguments.get("modelId"));
        if (modelId != null) return "生成请求「" + modelId + "」";
        return arguments.get("items") instanceof List<?> items && !items.isEmpty()
                ? "批量生成请求（" + items.size() + " 项）" : "生成请求";
    }

    private AgentMessageEntity insertMessage(AgentSessionEntity session, String role, Map<String, Object> content,
                                             Integer tokenIn, Integer tokenOut, Instant createdAt) {
        AgentMessageEntity entity = new AgentMessageEntity();
        entity.setId(payloads.id("msg"));
        entity.setSessionId(session.getId());
        entity.setUserId(session.getUserId());
        entity.setRole(role);
        entity.setContentJson(payloads.writeJson(content));
        entity.setTokenInput(tokenIn);
        entity.setTokenOutput(tokenOut);
        entity.setCreatedAt(createdAt);
        messages.insert(entity);
        return entity;
    }

    private int modelCreditCost(String userId, String catalogModelId) {
        if (catalogModelId == null || catalogModelId.isBlank()) return 1;
        Map<String, Object> model = modelCatalog.findById(catalogModelId);
        if (model == null) return 1;
        // BYOK：模型全部可服务渠道走用户密钥 → 平台侧不计积分。
        Set<String> covered = userCredentials == null
                ? Set.of() : userCredentials.enabledPlatformCodes(userId);
        if (ByokCatalogScope.userScoped(catalogModelId, modelCatalog.enabledRoutePlatformCodes(), covered)) {
            return 0;
        }
        Object cost = model.get("creditCost");
        return cost instanceof Number n ? n.intValue() : 1;
    }

    private List<String> readSelectedSkillIds(AgentSessionEntity session) {
        return skillSelection == null ? List.of() : skillSelection.read(session);
    }

    private static String textOrNull(Object value) {
        return value == null || String.valueOf(value).isBlank() ? null : String.valueOf(value);
    }

    /**
     * Agent intent key: episode generations are namespaced ({@code ep3:ses:wait})
     * so admin can group them; everything else keeps the legacy session:wait shape.
     */
    private static String intentKey(String sessionId, String waitId, Object episodeIndex) {
        Integer index = null;
        if (episodeIndex instanceof Number number) {
            index = number.intValue();
        } else if (episodeIndex instanceof String text && !text.isBlank()) {
            try {
                index = Integer.parseInt(text.strip());
            } catch (NumberFormatException notAnIndex) {
                index = null;
            }
        }
        if (index != null && index >= 1) {
            return SerialTaskPolicy.episodeIntentKey(index, sessionId, waitId);
        }
        return sessionId + ":" + waitId;
    }
}
