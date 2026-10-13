"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertCircle, Check, Loader2, Play } from "lucide-react";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import { nodeKindMeta } from "@/components/create/canvas/canvas-types";
import { useComposerGeneration } from "@/components/canvas/use-composer-generation";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft } from "@/lib/zhiying/studio-agent/types";
import {
  buildConfigNodeDraft,
  configModalityLabel,
  configRunBlockReason,
  configSettingsLabel,
  dispatchConfigNodeSubmission,
  readConfigParams,
} from "@/lib/zhiying/skill-config-nodes";

const ConfigIcon = nodeKindMeta.config.icon;

/** 无模态时的惰性占位草稿：enabled=false 时 hook 不铸草稿、不报价、不提交。 */
const INERT_DRAFT: Omit<ComposerDraft, "clientRequestId"> = {
  schemaVersion: "1",
  projectId: "local-canvas",
  nodeId: "",
  nodeKind: "text",
  modality: "text",
  operation: "generate",
  references: [],
  parameters: {},
};

/**
 * config 节点叶子（shared-contract §4）：模式/模型/引用/参数摘要 + 运行状态。
 * 运行走 Composer 既有链路（useComposerGeneration：报价 → 确认 → 提交 → 轮询），
 * 草稿由 buildComposerDraft 单点组装；不自造第二套提交。
 * 提交状态经 onSubmissionChange → zhiying:config-submission 派发，宿主写回
 * content.data.lastSubmission（刷新后仍可见）与节点 status。
 * 已知接线缺口（留给整合层）：连线派生引用需宿主把 edges 解析进 content.data
 * 的 references。
 */
export function ConfigNodeLeaf({ node, projectId }: WorkflowNodeLeafProps) {
  const params = useMemo(() => readConfigParams(node), [node]);
  const blockReason = configRunBlockReason(params);
  const [resolvedModelId, setResolvedModelId] = useState<string | undefined>(params.modelId);

  // 模型缺省兜底：同 runSelectionGeneration 语义（目录该模式首个启用模型）。
  useEffect(() => {
    setResolvedModelId(params.modelId);
    if (params.modelId || !params.modality) return;
    let cancelled = false;
    void listComposerModels(params.modality)
      .then((models) => {
        if (!cancelled) setResolvedModelId(models.find((model) => model.enabled)?.id);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [params.modality, params.modelId]);

  const draft = useMemo(
    () => buildConfigNodeDraft(node, { ...params, modelId: resolvedModelId }, projectId),
    [node, params, resolvedModelId, projectId],
  );

  const { pendingConfirm, submission, canSubmit, submit, confirmPendingGeneration, cancelPendingGeneration } =
    useComposerGeneration({
      draft: draft ?? INERT_DRAFT,
      enabled: draft !== null && blockReason === null,
      onSubmissionChange: (next) => dispatchConfigNodeSubmission(node.id, next),
    });

  const isEmpty = !params.modality && !params.prompt.trim() && params.references.length === 0
    && Object.keys(params.image).length === 0 && Object.keys(params.video).length === 0;

  if (isEmpty) {
    return (
      <div
        className="flex size-full flex-col items-center justify-center gap-3 bg-surface-app px-5 py-4"
        data-node-empty
        data-config-node-leaf="empty"
      >
        <ConfigIcon className="size-10 shrink-0 text-ink/10" aria-hidden="true" />
        <p className="text-center text-[13px] leading-5 text-ink-muted">
          配置生成模式、模型与参数后运行；连线素材作为生成输入
        </p>
      </div>
    );
  }

  const running = submission.status === "queued" || submission.status === "running";
  let statusRow: ReactNode = null;
  if (running || submission.status === "succeeded" || submission.status === "failed" || submission.status === "cancelled") {
    statusRow = <ConfigRunStatus status={submission.status} submission={submission.data} error={submission.error} onRetry={() => void submit()} />;
  } else if (node.status === "generating") {
    statusRow = (
      <div className="flex items-center gap-1.5 rounded-lg border border-line-soft bg-surface-deep px-2 py-1 text-[10px] text-ink-muted" data-config-node-status="generating">
        <Loader2 className="size-3 shrink-0 animate-spin text-accent-info" aria-hidden="true" />
        <span className="truncate">生成中…</span>
      </div>
    );
  } else if (params.lastSubmission?.status === "failed" || params.lastSubmission?.error) {
    statusRow = (
      <div className="flex items-center gap-1.5 rounded-lg border border-accent-danger/40 bg-accent-danger/10 px-2 py-1 text-[10px] text-accent-danger" data-config-node-status="failed">
        <AlertCircle className="size-3 shrink-0" aria-hidden="true" />
        <span className="truncate">{params.lastSubmission.error ?? "上次运行失败"}</span>
      </div>
    );
  } else if (params.lastSubmission?.status === "succeeded") {
    // 刷新后恢复：会话内 submission 已丢，用持久化 lastSubmission 展示上次结果。
    const assets = params.lastSubmission.assetIds?.length ?? 0;
    statusRow = (
      <div className="flex items-center gap-1.5 rounded-lg border border-accent-success/40 bg-accent-success/10 px-2 py-1 text-[10px] text-accent-success" data-config-node-status="succeeded">
        <Check className="size-3 shrink-0" aria-hidden="true" />
        <span className="truncate">
          {params.lastSubmission.outputNodeId ? "已产出结果节点" : assets ? `已产出 ${assets} 个资产` : "生成完成"}
        </span>
      </div>
    );
  }

  return (
    <div className="flex size-full flex-col gap-1.5 overflow-hidden bg-surface-app p-3" data-config-node-leaf="ready">
      <div className="flex items-center gap-1.5">
        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-hover">
          <ConfigIcon className="size-3.5 text-ink-muted" aria-hidden="true" />
        </span>
        <span className="shrink-0 text-[12px] font-semibold text-ink">{configModalityLabel(params.modality)}</span>
        <span className="min-w-0 truncate text-[10px] text-ink-floor" data-config-node-model>
          {params.modelId ?? (params.modality ? "默认模型" : "未选模型")}
        </span>
      </div>

      <p className="text-[11px] leading-4 text-ink-soft" data-config-node-summary>
        引用 {params.references.length} · {configSettingsLabel(params)}
      </p>

      {params.prompt.trim() ? (
        <p className="line-clamp-2 rounded-md bg-surface-deep px-2 py-1 text-[10px] leading-4 text-ink-floor">
          {params.prompt}
        </p>
      ) : null}

      {statusRow}

      {pendingConfirm ? (
        <div className="mt-auto flex items-center gap-1.5 rounded-lg border border-accent-warning/40 bg-accent-warning/10 px-2 py-1" data-config-node-confirm>
          <span className="min-w-0 flex-1 truncate text-[10px] text-accent-warning">
            预计 {pendingConfirm.quote.estimatedCredits} 积分
          </span>
          <button
            type="button"
            className="shrink-0 rounded-md bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground"
            onClick={() => void confirmPendingGeneration()}
          >
            确认
          </button>
          <button
            type="button"
            className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] text-ink-muted transition hover:bg-surface-hover hover:text-ink"
            onClick={cancelPendingGeneration}
          >
            取消
          </button>
        </div>
      ) : (
        <div className="mt-auto flex items-center gap-1.5">
          <button
            type="button"
            data-config-node-run
            disabled={Boolean(blockReason) || !canSubmit || running}
            title={blockReason ?? "按当前配置提交生成"}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-ink px-2.5 text-[11px] font-semibold text-surface-panel transition enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            onClick={() => void submit()}
          >
            {running ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : <Play className="size-3" aria-hidden="true" />}
            {running ? "生成中" : "运行"}
          </button>
          {blockReason ? (
            <span className="min-w-0 flex-1 truncate text-[10px] text-ink-floor" data-config-node-blocked>
              {blockReason}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** 本会话提交的运行状态行（轮询中/成功/失败可重试/已取消）。 */
function ConfigRunStatus({
  status,
  submission,
  error,
  onRetry,
}: {
  status: string;
  submission: { result?: { assetIds?: string[]; outputNodeId?: string }; error?: { message: string } } | null;
  error?: string;
  onRetry: () => void;
}) {
  if (status === "queued" || status === "running") {
    return (
      <div className="flex items-center gap-1.5 rounded-lg border border-line-soft bg-surface-deep px-2 py-1 text-[10px] text-ink-muted" data-config-node-status={status}>
        <Loader2 className="size-3 shrink-0 animate-spin text-accent-info" aria-hidden="true" />
        <span className="truncate">{status === "queued" ? "排队中…" : "生成中…"}</span>
      </div>
    );
  }
  if (status === "succeeded") {
    const assets = submission?.result?.assetIds?.length ?? 0;
    const landed = submission?.result?.outputNodeId;
    return (
      <div className="flex items-center gap-1.5 rounded-lg border border-accent-success/40 bg-accent-success/10 px-2 py-1 text-[10px] text-accent-success" data-config-node-status="succeeded">
        <Check className="size-3 shrink-0" aria-hidden="true" />
        <span className="truncate">
          {landed ? "已产出结果节点" : assets ? `已产出 ${assets} 个资产` : "生成完成"}
        </span>
      </div>
    );
  }
  if (status === "failed") {
    return (
      <div className="flex items-center gap-1.5 rounded-lg border border-accent-danger/40 bg-accent-danger/10 px-2 py-1 text-[10px] text-accent-danger" data-config-node-status="failed">
        <AlertCircle className="size-3 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{submission?.error?.message ?? error ?? "生成失败"}</span>
        <button type="button" className="shrink-0 rounded px-1 py-0.5 transition hover:bg-surface-hover hover:text-ink" onClick={onRetry}>
          重试
        </button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-line-soft bg-surface-deep px-2 py-1 text-[10px] text-ink-muted" data-config-node-status="cancelled">
      <span>已取消</span>
    </div>
  );
}
