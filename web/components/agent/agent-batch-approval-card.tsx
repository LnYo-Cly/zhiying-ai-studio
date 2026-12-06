"use client";

// Y7-PR3 批量审批卡（设计 §5.4）：复用 Task/TaskItem 原语与现有 model-picker。
// 默认全选、逐项可取消/改模型/改规格；提示词与引用只读；提交体只带 index/selected/modelId/spec + quoteId。
// 全不选等同拒绝（裁决 #18）；报价 TTL、硬错误、余额 warning 全部由服务端 quote 决定。

import { useEffect, useMemo, useState } from "react";
import { Check, Loader2Icon, RefreshCwIcon, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Task, TaskContent, TaskTrigger } from "@/components/ai-elements/task";
import { Textarea } from "@/components/ui/textarea";
import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import { modelCredentialReady } from "@/lib/zhiying/studio-agent/model-catalog";
import { batchWaitItems, initialBatchEdits, selectedCount } from "@/lib/zhiying/studio-agent/batch-approval";
import type {
  BatchApprovalDecisionBody, BatchApprovalItemEdit, ModelCatalogItem,
} from "@/lib/zhiying/studio-agent/types";
import { BatchApprovalItemRow } from "./agent-batch-approval-item";
import { useBatchQuote } from "./use-batch-quote";

const EMPTY_SELECTION_NOTE = "用户没有选择任何生成项";

export type AgentBatchApprovalCardProps = {
  preview: AgentOperationPreview;
  sessionId?: string | null;
  /** 由宿主投递决议（批准带 quoteId + items；拒绝带 note）；失败时抛错，卡片保留状态可重试。 */
  onSubmit?: (body: BatchApprovalDecisionBody) => Promise<void>;
};

export function AgentBatchApprovalCard({ preview, sessionId, onSubmit }: AgentBatchApprovalCardProps) {
  const items = useMemo(() => batchWaitItems(preview.operations[0]?.payload), [preview]);
  const [edits, setEdits] = useState<BatchApprovalItemEdit[]>(() => (items ? initialBatchEdits(items) : []));
  const [catalog, setCatalog] = useState<Record<string, ModelCatalogItem[]>>({});
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => { setEdits(items ? initialBatchEdits(items) : []); setNote(""); setRejecting(false); }, [items]);

  // 可选项 = 同模态 + 目录 enabled + BYOK 凭据就绪（裁决 #11）；目录接口本身已只返回 enabled。
  const modalities = useMemo(() => [...new Set((items ?? []).map((item) => item.modality))], [items]);
  const modalityKey = modalities.join(",");
  useEffect(() => {
    let cancelled = false;
    if (!modalityKey) return;
    void Promise.all(modalityKey.split(",").map(async (modality) => {
      const models = await listComposerModels(modality as "image" | "video").catch(() => [] as ModelCatalogItem[]);
      return [modality, models.filter((model) => model.enabled && modelCredentialReady(model) && model.modality === modality)] as const;
    })).then((entries) => { if (!cancelled) setCatalog(Object.fromEntries(entries)); });
    return () => { cancelled = true; };
  }, [modalityKey]);

  const selected = selectedCount(edits);
  const quote = useBatchQuote({ sessionId, waitId: preview.waitId, edits, enabled: selected > 0 });
  const hardErrors = Object.keys(quote.errorsByIndex).length;
  const blocked = quote.loading || !quote.quote || quote.expired || hardErrors > 0;
  const quotedByIndex = useMemo(
    () => new Map((quote.quote?.items ?? []).map((entry) => [entry.index, entry])),
    [quote.quote],
  );

  function update(index: number, patch: Partial<BatchApprovalItemEdit>) {
    setEdits((current) => current.map((edit) => (edit.index === index ? { ...edit, ...patch } : edit)));
  }

  async function deliver(body: BatchApprovalDecisionBody) {
    if (!onSubmit || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit(body);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "投递失败，请重试。");
    } finally {
      setSubmitting(false);
    }
  }

  function approve() {
    if (blocked || !quote.quote) return;
    void deliver({ decision: "approve", quoteId: quote.quote.quoteId, items: edits });
  }

  function reject(noteText = note) {
    const trimmed = noteText.trim();
    void deliver({ decision: "reject", ...(trimmed ? { note: trimmed } : {}) });
  }

  if (!items) return null;

  return (
    <Task className="rounded-2xl border border-line bg-surface-popover p-3" data-batch-approval>
      <div className="flex items-start justify-between gap-3">
        <TaskTrigger title="批量生成审批" />
        <Badge variant="secondary">待批准</Badge>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
        <label className="flex cursor-pointer items-center gap-1.5 select-none">
          <input
            type="checkbox"
            className="size-3 accent-accent-info"
            data-batch-select-all
            checked={selected === edits.length}
            disabled={submitting}
            onChange={(event) => setEdits((current) => current.map((edit) => ({ ...edit, selected: event.target.checked })))}
          />
          全选
        </label>
        <span>已选 {selected}/{edits.length}</span>
      </div>
      <TaskContent className="mt-2">
        <div className="divide-y divide-line-soft/70 border-y border-line-soft/70">
          {items.map((item) => {
            const edit = edits.find((candidate) => candidate.index === item.index)
              ?? { index: item.index, selected: true, modelId: item.modelId, spec: item.spec };
            return (
              <BatchApprovalItemRow
                key={item.index}
                item={item}
                edit={edit}
                models={catalog[item.modality] ?? []}
                quote={quotedByIndex.get(item.index)}
                error={quote.errorsByIndex[item.index]}
                disabled={submitting}
                onToggle={(next) => update(item.index, { selected: next })}
                onChangeModel={(modelId) => update(item.index, { modelId })}
                onChangeSpec={(key, value) => update(item.index, { spec: { ...edit.spec, [key]: value } })}
              />
            );
          })}
        </div>

        {selected === 0 ? (
          <div className="space-y-1.5 pt-2.5" data-batch-empty-selection>
            <p className="text-[11px] leading-5 text-ink-muted">
              没有选中任何生成项，提交将按拒绝处理；Agent 会收到「用户没有选择任何生成项」，可重新规划。
            </p>
            <Textarea
              rows={2}
              maxLength={500}
              value={note}
              data-batch-note
              onChange={(event) => setNote(event.target.value)}
              placeholder="拒绝原因（可选）：告诉 Agent 哪里要改…"
              className="min-h-[44px] text-[11px]"
            />
          </div>
        ) : (
          <div className="space-y-1.5 pt-2.5 text-[11px] leading-5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-ink" data-batch-total>
                {quote.quote ? `≈ ${quote.quote.totalCredits} 积分` : quote.loading ? "正在报价…" : "尚未报价"}
              </span>
              <span className="text-ink-muted">按模型单价估算{quote.quote ? ` · 余额 ${quote.quote.balance}` : ""}</span>
            </div>
            {quote.warnings.map((warning) => (
              <p key={warning} data-batch-warning className="text-accent-warning">{warning}</p>
            ))}
            {quote.expired ? (
              <p data-batch-quote-expired className="flex items-center gap-1.5 text-accent-warning">
                报价已过期（5 分钟有效），请重新报价后再批准。
                <Button size="sm" variant="outline" className="h-6 px-1.5 text-[11px]" data-batch-requote onClick={quote.requote}>
                  <RefreshCwIcon data-icon="inline-start" />重新报价
                </Button>
              </p>
            ) : null}
            {quote.quoteError ? <p role="alert" data-batch-quote-error className="text-destructive">{quote.quoteError}</p> : null}
          </div>
        )}
        {submitError ? <p role="alert" data-batch-submit-error className="mt-2 text-[11px] leading-5 text-destructive">{submitError}</p> : null}

        {rejecting ? (
          <div className="mt-3 space-y-1.5" data-batch-reject-note>
            <Textarea
              autoFocus
              rows={2}
              maxLength={500}
              value={note}
              data-batch-note
              onChange={(event) => setNote(event.target.value)}
              placeholder="拒绝原因（可选）：告诉 Agent 哪里要改…"
              className="min-h-[44px] text-[11px]"
            />
            <div className="flex gap-2">
              <Button size="sm" className="h-8 flex-1 justify-center text-xs font-bold" data-batch-reject-confirm onClick={() => reject()} disabled={submitting}>
                {submitting ? <Loader2Icon data-icon="inline-start" className="animate-spin" /> : <X data-icon="inline-start" />}确认拒绝
              </Button>
              <Button size="sm" variant="ghost" className="h-8 text-xs font-bold" disabled={submitting} onClick={() => { setRejecting(false); setNote(""); }}>
                取消
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              className="h-8 flex-1 justify-center text-xs font-bold"
              data-batch-submit
              disabled={submitting || (selected > 0 && blocked)}
              onClick={() => (selected === 0 ? reject(note || EMPTY_SELECTION_NOTE) : approve())}
            >
              {submitting || (quote.loading && selected > 0)
                ? <Loader2Icon data-icon="inline-start" className="animate-spin" />
                : <Check data-icon="inline-start" />}
              {selected === 0 ? "全部不选，按拒绝提交" : `批准选中 ${selected} 项`}
            </Button>
            {selected > 0 ? (
              <Button size="sm" variant="outline" className="h-8 text-xs font-bold" data-batch-reject disabled={submitting} onClick={() => setRejecting(true)}>
                <X data-icon="inline-start" />拒绝
              </Button>
            ) : null}
          </div>
        )}
      </TaskContent>
    </Task>
  );
}
