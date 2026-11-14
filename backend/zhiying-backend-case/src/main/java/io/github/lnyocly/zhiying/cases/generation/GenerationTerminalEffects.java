package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.cases.agent.serial.ISerialTaskCase;
import io.github.lnyocly.zhiying.domain.composer.adapter.port.ComposerSubmissionFinalizerPort;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

/**
 * 任务终态的下游通知副作用:composer 提交收尾(成功登记/失败退款)与 agent 唤醒。
 * 所有入口都以「实际落库的任务行」为准——调用方必须传保存/回读后的行,绝不能
 * 用内存中假定的状态伪造通知。worker 终态面与取消入口共用,保证同一终态
 * 只产生同一套下游动作。
 */
@Component
public class GenerationTerminalEffects {

    private static final Logger log = LoggerFactory.getLogger(GenerationTerminalEffects.class);

    private final ComposerSubmissionFinalizerPort composerFinalizer;
    private final IStudioAgentCase agentCase;
    private final ObjectMapper objectMapper;
    private ISerialTaskCase serialTasks;
    /** Y7-PR2 batch rollup; null in hand-built unit shapes (single path only). */
    private io.github.lnyocly.zhiying.cases.generation.batch.GenerationBatchCompletion batchCompletion;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setBatchCompletion(
            @org.springframework.context.annotation.Lazy
            io.github.lnyocly.zhiying.cases.generation.batch.GenerationBatchCompletion batchCompletion) {
        this.batchCompletion = batchCompletion;
    }

    public GenerationTerminalEffects(@Lazy ComposerSubmissionFinalizerPort composerFinalizer,
                                     @Lazy IStudioAgentCase agentCase, ObjectMapper objectMapper) {
        this.composerFinalizer = composerFinalizer;
        this.agentCase = agentCase;
        this.objectMapper = objectMapper;
    }

    /**
     * Setter injection (never constructor): the serial case needs generation
     * reads, so a constructor edge would close a bean cycle. The lazy proxy
     * defers resolution past startup; null in unit tests that build this class
     * by hand — the rollup is skipped there.
     */
    @Autowired(required = false)
    public void setSerialTasks(@Lazy ISerialTaskCase serialTasks) {
        this.serialTasks = serialTasks;
    }

    /**
     * 取消终态的下游动作:composer 提交推进失败并退其自身 composer_freeze
     * (one billing owner —— gen_* 与 composer_* 资金行永不交叉),agent 收到
     * 真实 cancelled 快照唤醒。
     */
    public void notifyCancelled(GenerationTask task) {
        notifyComposerFailure(task, "generation_cancelled", "任务在完成前被取消");
        wakeAgent(task, taskResult(task, task.status(), task.candidates(), task.error()));
    }

    /** Agent 唤醒:终态任务可能挂有 ASYNC_OPERATION wait;失败只记日志,恢复交给扫尾。 */
    public void wakeAgent(GenerationTask task, Map<String, Object> result) {
        rollupEpisode(task);
        if (agentCase == null) {
            return;
        }
        try {
            // Y7-PR2: a batch item never wakes on its own taskId; the batch rollup wakes once.
            if (batchCompletion != null && batchCompletion.onItemTerminal(task)) {
                return;
            }
            agentCase.deliverAsyncOperationResult(task.taskId(), result);
        } catch (Exception exception) {
            log.warn("generation executor: agent wake failed for {}: {}", task.taskId(), exception.toString());
        }
    }

    /**
     * Episode rollup: every terminal task funnels through wakeAgent (success,
     * failure and cancel paths), so a full-episode terminal check here moves
     * the episode to REVIEW exactly once. Best-effort like the agent wake.
     */
    private void rollupEpisode(GenerationTask task) {
        if (serialTasks == null || task == null || !task.status().isTerminal()) {
            return;
        }
        try {
            serialTasks.rollupOnTerminal(task.projectId(), task.idempotencyKey());
        } catch (Exception exception) {
            log.warn("generation executor: episode rollup failed for {}: {}", task.taskId(), exception.toString());
        }
    }

    /** Agent 终态交付载荷:与 REST/SSE 快照同源,复用命中时工具也用同一形状同步收尾。 */
    public Map<String, Object> taskResult(GenerationTask task, GenerationTaskStatus status,
                                          List<GenerationCandidate> candidates, GenerationError error) {
        return GenerationTaskViews.agentResult(GenerationTaskViews.toResponse(task, status, candidates, error));
    }

    /** 视频产物已转存:通知 composer 提交成功收尾;转存失败时按失败路径退费。 */
    public void notifyComposerSuccess(GenerationTask task, StorageService.StoredFile stored) {
        String submissionId = composerSubmissionId(task);
        if (submissionId == null || composerFinalizer == null) {
            return;
        }
        try {
            if (stored == null) {
                composerFinalizer.onVideoTaskFailed(submissionId, "video_storage_failed",
                        "生成视频转存失败，已退还积分。");
            } else {
                composerFinalizer.onVideoTaskSucceeded(submissionId, stored);
            }
        } catch (Exception exception) {
            log.warn("generation executor: composer finalize failed for {}: {}", task.taskId(), exception.toString());
        }
    }

    /** 失败/取消终态:通知 composer 提交收尾(其内部幂等推进 + 退还 composer_freeze)。 */
    public void notifyComposerFailure(GenerationTask task, String code, String message) {
        String submissionId = composerSubmissionId(task);
        if (submissionId == null || composerFinalizer == null) {
            return;
        }
        try {
            composerFinalizer.onVideoTaskFailed(submissionId, code, message);
        } catch (Exception exception) {
            log.warn("generation executor: composer finalize failed for {}: {}", task.taskId(), exception.toString());
        }
    }

    /** composer 提交身份藏在任务请求包内:无提交链路的任务(HTTP/MCP/agent)返回 null。 */
    private String composerSubmissionId(GenerationTask task) {
        try {
            JsonNode node = objectMapper.readTree(task.requestPayloadJson())
                    .path("referencePackage").path("composerSubmissionId");
            return node.isTextual() && !node.asText().isBlank() ? node.asText() : null;
        } catch (Exception exception) {
            return null;
        }
    }
}
