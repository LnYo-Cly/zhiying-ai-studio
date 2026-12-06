"use client";

// Y7-PR3 批量审批卡的一行：勾选框、模型选择、规格字段、逐项错误。
// 提示词/引用只读（裁决 #15）：本组件不提供编辑入口，提交体也不含它们。

import { ModelPicker } from "@/components/model-picker/model-picker";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TaskItem } from "@/components/ai-elements/task";
import {
  BATCH_MAX_COUNT, BATCH_MIN_COUNT, batchSpecFields, type BatchSpecField, type BatchWaitItem,
} from "@/lib/zhiying/studio-agent/batch-approval";
import type { BatchApprovalItemEdit, BatchQuoteItem, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { cn } from "@/lib/utils";

export type BatchApprovalItemRowProps = {
  item: BatchWaitItem;
  edit: BatchApprovalItemEdit;
  models: ModelCatalogItem[];
  quote?: BatchQuoteItem;
  error?: string;
  disabled?: boolean;
  onToggle: (selected: boolean) => void;
  onChangeModel: (modelId: string) => void;
  onChangeSpec: (key: string, value: string | number) => void;
};

export function BatchApprovalItemRow({
  item, edit, models, quote, error, disabled, onToggle, onChangeModel, onChangeSpec,
}: BatchApprovalItemRowProps) {
  const model = models.find((candidate) => candidate.id === edit.modelId);
  const fields = batchSpecFields(edit.spec, model, item.modality);
  const counts = Array.from({ length: BATCH_MAX_COUNT - BATCH_MIN_COUNT + 1 }, (_, offset) => BATCH_MIN_COUNT + offset);
  return (
    <TaskItem
      data-batch-item={edit.index}
      className={cn("py-2.5", !edit.selected && "opacity-60")}
    >
      <div className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5 size-3.5 shrink-0 accent-accent-info"
          data-batch-select={edit.index}
          checked={edit.selected}
          disabled={disabled}
          aria-label={`选择第 ${edit.index + 1} 项`}
          onChange={(event) => onToggle(event.target.checked)}
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-bold text-ink-soft">
              #{edit.index + 1} {item.modality === "image" ? "图片" : "视频"}
            </span>
            {quote ? <span className="shrink-0 text-[11px] tabular-nums text-ink-muted">≈ {quote.estimatedCredits} 积分</span> : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <ModelPicker models={models} currentModel={edit.modelId} onSelect={onChangeModel} disabled={disabled} />
            {fields.map((field) => (
              <SpecField
                key={field.key}
                field={field}
                counts={counts}
                disabled={disabled || !edit.selected}
                onChange={(value) => onChangeSpec(field.key, value)}
              />
            ))}
          </div>
          <p className="line-clamp-2 text-[11px] leading-4 text-ink-muted">{item.prompt}</p>
          {item.referenceAssetIds.length ? (
            <p className="text-[11px] leading-4 text-ink-floor">引用 {item.referenceAssetIds.length} 项（由 Agent 提案持有，审批中不可修改）</p>
          ) : null}
          {error ? <p role="alert" data-batch-item-error={edit.index} className="text-[11px] leading-4 text-destructive">{error}</p> : null}
        </div>
      </div>
    </TaskItem>
  );
}

/** count 用分段按钮（1..4），枚举走 Select，整数走 Input；模型未声明的字段只读标红。 */
function SpecField({ field, counts, disabled, onChange }: {
  field: BatchSpecField;
  counts: number[];
  disabled?: boolean;
  onChange: (value: string | number) => void;
}) {
  if (field.key === "count") {
    return (
      <span role="group" aria-label="数量" className="inline-flex items-center gap-0.5 rounded-lg border border-line-soft px-1 py-0.5">
        {counts.map((count) => (
          <button
            key={count}
            type="button"
            data-batch-count={count}
            aria-pressed={Number(field.value) === count}
            disabled={disabled}
            className={cn("size-5 rounded text-[11px] font-bold transition", Number(field.value) === count ? "bg-ink/10 text-ink ring-1 ring-line" : "text-ink-muted hover:bg-surface-hover hover:text-ink")}
            onClick={() => onChange(count)}
          >{count}</button>
        ))}
      </span>
    );
  }
  if (!field.supported) {
    return (
      <span className="rounded-full border border-destructive/40 px-2 py-0.5 text-[11px] text-destructive" title="当前模型未声明该规格，批准会被服务端拒绝">
        {field.label} {field.value}（模型不支持）
      </span>
    );
  }
  if (field.kind === "enum" && field.options?.length) {
    return (
      <Select value={String(field.value)} onValueChange={(next) => { if (next) onChange(next); }} disabled={disabled}>
        <SelectTrigger size="sm" aria-label={field.label} className="h-6 w-auto gap-1 rounded-lg px-1.5 py-0 text-[11px]">
          <span className="text-ink-muted">{field.label}</span>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {field.options.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}
        </SelectContent>
      </Select>
    );
  }
  if (field.kind === "integer") {
    return (
      <label className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
        {field.label}
        <Input
          type="number"
          aria-label={field.label}
          className="h-6 w-14 px-1 py-0 text-[11px]"
          min={field.min}
          max={field.max}
          value={field.value}
          disabled={disabled}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next)) onChange(next);
          }}
        />
      </label>
    );
  }
  return <span className="text-[11px] text-ink-muted">{field.label} {field.value}</span>;
}
