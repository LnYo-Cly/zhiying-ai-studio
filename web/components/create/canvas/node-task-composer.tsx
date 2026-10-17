"use client";

import { AlertCircle, Check, Loader2, X } from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";
import { ComposerReferenceCards } from "@/components/canvas/composer-reference-cards";
import { referenceEdgeTokens } from "@/components/canvas/composer-reference-utils";
import { ComposerRichInput } from "@/components/canvas/composer-rich-input";
import { ComposerControls, ComposerIconButton, ComposerSendButton, ComposerSurface } from "@/components/canvas/composer-shell";
import { ComposerPresetChips } from "@/components/canvas/composer-preset-chips";
import { getComposerPrompt } from "@/components/canvas/node-local-composer-types";
import { useComposerMentions } from "@/components/canvas/use-composer-mentions";
import { COMPOSER_SCREEN_WIDTH } from "@/components/canvas/composer-geometry";
import { nodeKindMeta } from "./canvas-types";
import { TIMELINE_OPEN_EVENT } from "./timeline-events";
import { NODE_TASK_META, type NodeTaskMeta } from "@/components/canvas/node-task-composer-types";
import { useNodeTask, type NodeTaskSubmitFn, type NodeTaskView } from "@/components/canvas/use-node-task";

/**
 * 节点任务条（原 NodeInstructionComposer 推倒重写）：
 * smart-clip / director 节点的业务任务提交面——指令进节点自己的业务执行
 * （harness durable run），不预填全局 Agent 聊天。状态区覆盖
 * queued / running / waiting 系 / succeeded / failed 全生命周期；waiting 态提供
 * 最小回答/审批输入，不渲染消息流。
 */
export function NodeTaskComposer({
  node,
  references = [],
  pickableNodes = [],
  assetLibrary,
  projectId,
  screenWidth = COMPOSER_SCREEN_WIDTH,
  onClose,
  onPromptCommit,
  onSubmitTask,
  onOpenDirector,
  onRemoveReference,
  onAddReferenceFromNode,
  onAddReferenceFromAsset,
  onTokenFocus,
  style,
}: {
  node: WorkflowNode;
  references?: ComposerReferenceCard[];
  pickableNodes?: WorkflowNode[];
  assetLibrary?: AssetLibrary | null;
  projectId?: string;
  screenWidth?: number;
  onClose: () => void;
  onPromptCommit: (prompt: string) => void;
  onSubmitTask: NodeTaskSubmitFn;
  onOpenDirector?: (nodeId: WorkflowNodeId) => void;
  onRemoveReference?: (edgeId: string) => void;
  onAddReferenceFromNode?: (sourceNodeId: WorkflowNodeId) => void;
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
  /** I 引用语法：点引用卡/行内 token → 高亮对应上游节点与边。 */
  onTokenFocus?: (token: { nodeId?: string; edgeId?: string }) => void;
  style?: CSSProperties;
}) {
  const meta = NODE_TASK_META[node.kind as keyof typeof NODE_TASK_META];
  const KindIcon = nodeKindMeta[node.kind]?.icon;
  const [prompt, setPrompt] = useState(() => getComposerPrompt(node));
  const [answer, setAnswer] = useState("");
  const { mentionItems, onPickMention } = useComposerMentions({ pickableNodes, assetLibrary, onAddReferenceFromNode, onAddReferenceFromAsset });
  // I 引用语法：每条入边 → 一个行内 @token（按类型编号，与引用卡一一对应）。
  const edgeTokens = useMemo(() => referenceEdgeTokens(references), [references]);
  const task = useNodeTask({ projectId, node, submit: onSubmitTask });

  const savedPrompt = getComposerPrompt(node);
  useEffect(() => { setPrompt(savedPrompt); }, [node.id, savedPrompt]);

  function changePrompt(value: string) {
    setPrompt(value);
    onPromptCommit(value);
  }

  function submit() {
    const value = prompt.trim();
    if (!value || task.busy) return;
    onPromptCommit(value);
    void task.submitInstruction(value);
  }

  function openWorkspace() {
    if (node.kind === "director") onOpenDirector?.(node.id);
    else window.dispatchEvent(new CustomEvent(TIMELINE_OPEN_EVENT, { detail: { nodeId: node.id } }));
  }

  return (
    <ComposerSurface
      data-node-task-composer
      data-node-id={node.id}
      style={{ width: screenWidth, minWidth: screenWidth, maxWidth: screenWidth, ...style }}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="flex min-h-10 items-center gap-2 border-b border-line-soft px-3">
        {KindIcon ? <KindIcon className="size-3.5 text-ink-muted" aria-hidden="true" /> : null}
        <span className="text-[11px] font-semibold text-ink-muted">{meta.taskLabel}</span>
        <span className="truncate text-[10px] text-ink-floor">{node.title}</span>
        <div className="ml-auto flex items-center gap-0.5">
          {meta.workspaceLabel ? (
            <ComposerIconButton label={meta.workspaceLabel} className="size-8" onClick={openWorkspace}>
              {KindIcon ? <KindIcon className="size-3.5" /> : null}
            </ComposerIconButton>
          ) : null}
          <ComposerIconButton label="关闭任务条" className="size-8" onClick={onClose}><X className="size-3.5" /></ComposerIconButton>
        </div>
      </div>

      <ComposerReferenceCards references={references} projectId={projectId} onRemove={(edgeId) => onRemoveReference?.(edgeId)} onFocus={(reference) => onTokenFocus?.({ nodeId: reference.sourceNodeId, edgeId: reference.edgeId })} />

      <div className="min-h-[64px] flex-1 px-2 pt-1">
        <ComposerRichInput
          key={node.id}
          initialPrompt={prompt}
          placeholder={meta.placeholder}
          mentionItems={mentionItems}
          edgeTokens={edgeTokens}
          autoFocus
          className="relative min-h-[60px] flex-1 overflow-hidden"
          ariaLabel={`${node.title} 任务指令`}
          onPromptChange={changePrompt}
          onSubmit={submit}
          onPickMention={onPickMention}
          onTokenClick={onTokenFocus}
        />
      </div>

      <ComposerPresetChips prompt={prompt} presets={meta.presets} onPrefill={(text) => { setPrompt(text); onPromptCommit(text); }} />

      <NodeTaskStatusBar view={task.view} meta={meta} answer={answer} onAnswerChange={setAnswer} onAnswerSubmit={() => { void task.answerAsk(answer); setAnswer(""); }} onApproval={task.decideApproval} onCancel={() => void task.cancel()} onRetry={task.retry} />

      <ComposerControls className="border-t border-line-soft px-2" data-node-task-controls>
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-ink-floor">在本节点执行 · ⌘↵</span>
        <span className="min-w-0 flex-1" />
        <ComposerSendButton label={meta.submitLabel} disabled={!prompt.trim() || task.busy} onClick={submit} />
      </ComposerControls>
    </ComposerSurface>
  );
}

/** 任务状态条：唯一新增视觉区；非 null status 才渲染，不进消息流。 */
function NodeTaskStatusBar({
  view, meta, answer, onAnswerChange, onAnswerSubmit, onApproval, onCancel, onRetry,
}: {
  view: NodeTaskView;
  meta: NodeTaskMeta;
  answer: string;
  onAnswerChange: (value: string) => void;
  onAnswerSubmit: () => void;
  onApproval: (decision: "approve" | "reject", note?: string) => void;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const { status } = view;
  // 拒绝备注：与聊天流审批卡一致，拒绝可留一句原因，续跑的 Agent 会读到（契约 §12.7）。
  const [rejecting, setRejecting] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  if (!status && !view.submitting) return null;

  const row = "flex items-center gap-2 text-[11px]";

  if (view.submitting || status === "queued" || status === "running") {
    return (
      <div className={`${row} mx-2 mb-1 rounded-lg border border-line-soft bg-surface-deep px-2.5 py-2 text-ink-muted`} data-node-task-status="active">
        <Loader2 className="size-3.5 shrink-0 animate-spin text-accent-info" aria-hidden="true" />
        <span className="truncate">{view.submitting ? "提交中…" : status === "queued" ? "排队中…" : `${meta.taskLabel}执行中…`}</span>
        <button type="button" className="ml-auto shrink-0 rounded-md px-2 py-0.5 text-ink-floor transition hover:bg-surface-hover hover:text-ink" onClick={onCancel}>取消</button>
      </div>
    );
  }

  if (status === "waiting_user") {
    const question = view.askUser?.request?.question ?? view.askUser?.request?.questions?.[0]?.question;
    return (
      <div className="mx-2 mb-1 flex flex-col gap-1.5 rounded-lg border border-accent-info/40 bg-accent-info/10 px-2.5 py-2" data-node-task-status="waiting_user">
        <span className="text-[11px] font-semibold text-accent-info">等待你的补充</span>
        {question ? <p className="text-[12px] leading-4 text-ink-soft">{question}</p> : null}
        <div className="flex items-center gap-1.5">
          <input
            value={answer}
            onChange={(event) => onAnswerChange(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); onAnswerSubmit(); } }}
            placeholder="补充说明后回复"
            aria-label="回复任务提问"
            className="min-w-0 flex-1 rounded-lg border border-line-soft bg-surface-node px-2 py-1 text-[12px] text-ink outline-none placeholder:text-ink-floor focus-visible:ring-2 focus-visible:ring-line-strong"
          />
          <button type="button" disabled={!answer.trim()} className="shrink-0 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground disabled:opacity-50" onClick={onAnswerSubmit}>回复</button>
        </div>
      </div>
    );
  }

  if (status === "waiting_approval") {
    const toolName = view.approval?.toolName;
    return (
      <div className="mx-2 mb-1 flex flex-col gap-1.5 rounded-lg border border-accent-warning/40 bg-accent-warning/10 px-2.5 py-2" data-node-task-status="waiting_approval">
        <span className="text-[11px] font-semibold text-accent-warning">等待审批{toolName ? ` · ${toolName}` : ""}</span>
        {rejecting ? (
          <div className="flex flex-col gap-1.5" data-node-task-reject-note>
            <textarea
              autoFocus
              rows={2}
              maxLength={500}
              value={rejectNote}
              onChange={(event) => setRejectNote(event.target.value)}
              placeholder="拒绝原因（可选）：告诉 Agent 哪里要改，续跑时它会读到…"
              aria-label="拒绝原因"
              className="w-full resize-none rounded-lg border border-line-soft bg-surface-node px-2 py-1 text-[12px] text-ink outline-none placeholder:text-ink-floor focus-visible:ring-2 focus-visible:ring-line-strong"
            />
            <div className="flex items-center gap-1.5">
              <button type="button" className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground" onClick={() => { onApproval("reject", rejectNote.trim() || undefined); setRejecting(false); setRejectNote(""); }}>确认拒绝</button>
              <button type="button" className="rounded-lg border border-line-soft px-2.5 py-1 text-[11px] text-ink-muted transition hover:bg-surface-hover hover:text-ink" onClick={() => { setRejecting(false); setRejectNote(""); }}>取消</button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <button type="button" className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground" onClick={() => onApproval("approve")}>批准</button>
            <button type="button" className="rounded-lg border border-line-soft px-2.5 py-1 text-[11px] text-ink-muted transition hover:bg-surface-hover hover:text-ink" onClick={() => setRejecting(true)}>拒绝</button>
            <button type="button" className="ml-auto px-2 py-0.5 text-ink-floor transition hover:text-ink" onClick={onCancel}>取消任务</button>
          </div>
        )}
      </div>
    );
  }

  if (status === "waiting_async") {
    return (
      <div className={`${row} mx-2 mb-1 rounded-lg border border-line-soft bg-surface-deep px-2.5 py-2 text-ink-muted`} data-node-task-status="waiting_async">
        <Loader2 className="size-3.5 shrink-0 animate-spin text-accent-info" aria-hidden="true" />
        <span className="truncate">外部生成进行中，完成后自动继续</span>
      </div>
    );
  }

  if (status === "succeeded") {
    return (
      <div className={`${row} mx-2 mb-1 rounded-lg border border-accent-success/40 bg-accent-success/10 px-2.5 py-2 text-accent-success`} data-node-task-status="succeeded">
        <Check className="size-3.5 shrink-0" aria-hidden="true" />
        <span>任务已完成</span>
      </div>
    );
  }

  if (status === "failed") {
    return (
      <div className={`${row} mx-2 mb-1 rounded-lg border border-accent-danger/40 bg-accent-danger/10 px-2.5 py-2 text-accent-danger`} data-node-task-status="failed">
        <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{view.error ?? "任务失败"}</span>
        <button type="button" className="ml-auto shrink-0 rounded-md px-2 py-0.5 transition hover:bg-surface-hover hover:text-ink" onClick={onRetry}>重试</button>
        <button type="button" className="shrink-0 rounded-md px-2 py-0.5 transition hover:bg-surface-hover hover:text-ink" onClick={onCancel}>关闭</button>
      </div>
    );
  }

  if (status === "cancelled") {
    return (
      <div className={`${row} mx-2 mb-1 rounded-lg border border-line-soft bg-surface-deep px-2.5 py-2 text-ink-muted`} data-node-task-status="cancelled">
        <span>已取消</span>
      </div>
    );
  }

  return null;
}
