package io.github.lnyocly.zhiying.domain.agent.model.entity;

import java.time.Instant;

/**
 * Terminal resolution of one durable APPROVAL wait — the queryable history row
 * written when the host delivers a decision (approve/reject), cancels the parked
 * run, or (reserved) the wait expires. Skipped/op fields carry the host-apply
 * receipt for workspace_propose_ops batches.
 */
public class AgentApprovalResolutionEntity {
    private Long id;
    private String waitId;
    private String sessionId;
    private String userId;
    /** The run that parked on the wait; null when the wait outlived its run row. */
    private String runId;
    /** The resume_approval run minted by the delivery; null for cancelled rows. */
    private String resumeRunId;
    private String toolName;
    private String callId;
    private String argumentsJson;
    /** G11: per-item parameters the user actually approved (model/spec/count). */
    private String effectiveArgumentsJson;
    /** G11: compact [{index,fields,from,to}] diff; null when nothing was overridden. */
    private String overridesJson;
    private String batchId;
    private String verdict;
    private String note;
    private String taskId;
    private Integer opsApplied;
    private Integer opsSkipped;
    private String skippedKindsJson;
    private String decidedBy;
    private Instant waitCreatedAt;
    private Instant resolvedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getWaitId() { return waitId; }
    public void setWaitId(String waitId) { this.waitId = waitId; }
    public String getSessionId() { return sessionId; }
    public void setSessionId(String sessionId) { this.sessionId = sessionId; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getRunId() { return runId; }
    public void setRunId(String runId) { this.runId = runId; }
    public String getResumeRunId() { return resumeRunId; }
    public void setResumeRunId(String resumeRunId) { this.resumeRunId = resumeRunId; }
    public String getToolName() { return toolName; }
    public void setToolName(String toolName) { this.toolName = toolName; }
    public String getCallId() { return callId; }
    public void setCallId(String callId) { this.callId = callId; }
    public String getArgumentsJson() { return argumentsJson; }
    public void setArgumentsJson(String argumentsJson) { this.argumentsJson = argumentsJson; }
    public String getEffectiveArgumentsJson() { return effectiveArgumentsJson; }
    public void setEffectiveArgumentsJson(String value) { this.effectiveArgumentsJson = value; }
    public String getOverridesJson() { return overridesJson; }
    public void setOverridesJson(String overridesJson) { this.overridesJson = overridesJson; }
    public String getBatchId() { return batchId; }
    public void setBatchId(String batchId) { this.batchId = batchId; }
    public String getVerdict() { return verdict; }
    public void setVerdict(String verdict) { this.verdict = verdict; }
    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }
    public String getTaskId() { return taskId; }
    public void setTaskId(String taskId) { this.taskId = taskId; }
    public Integer getOpsApplied() { return opsApplied; }
    public void setOpsApplied(Integer opsApplied) { this.opsApplied = opsApplied; }
    public Integer getOpsSkipped() { return opsSkipped; }
    public void setOpsSkipped(Integer opsSkipped) { this.opsSkipped = opsSkipped; }
    public String getSkippedKindsJson() { return skippedKindsJson; }
    public void setSkippedKindsJson(String skippedKindsJson) { this.skippedKindsJson = skippedKindsJson; }
    public String getDecidedBy() { return decidedBy; }
    public void setDecidedBy(String decidedBy) { this.decidedBy = decidedBy; }
    public Instant getWaitCreatedAt() { return waitCreatedAt; }
    public void setWaitCreatedAt(Instant waitCreatedAt) { this.waitCreatedAt = waitCreatedAt; }
    public Instant getResolvedAt() { return resolvedAt; }
    public void setResolvedAt(Instant resolvedAt) { this.resolvedAt = resolvedAt; }
}
