"use client";

import { Check, ChevronDown, FileJson, ImageIcon, Music2, Upload, Video, Workflow } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ComposerIconButton, ComposerSelectorButton } from "@/components/canvas/composer-shell";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { ComfyUIOutputKind, ComfyUIWorkflowContent } from "@/lib/zhiying/workflow-types";

type SavedWorkflow = {
  id: string;
  name: string;
  source: "saved" | "recent";
  workflowJson: string;
  inputCount?: number;
};

const OUTPUTS: Array<{ value: ComfyUIOutputKind; label: string; icon: typeof ImageIcon }> = [
  { value: "image", label: "图片", icon: ImageIcon },
  { value: "video", label: "视频", icon: Video },
  { value: "audio", label: "音频", icon: Music2 },
];

export function ComfyUIWorkflowPicker({ content, nodes, onChange }: {
  content: ComfyUIWorkflowContent;
  nodes: WorkflowNode[];
  onChange: (content: ComfyUIWorkflowContent) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedWorkflows = useMemo(() => collectSavedWorkflows(nodes), [nodes]);
  const output = OUTPUTS.find((item) => item.value === content.outputKind) ?? OUTPUTS[0];
  const OutputIcon = output.icon;

  async function importWorkflow(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = parseComfyUIWorkflowJson(await file.text());
      onChange({
        ...content,
        workflowId: undefined,
        workflowName: file.name.replace(/\.json$/iu, "") || "导入的工作流",
        workflowSource: "imported",
        workflowJson: parsed.workflowJson,
        inputCount: parsed.inputCount,
      });
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法读取 ComfyUI JSON");
    }
  }

  function selectWorkflow(workflow: SavedWorkflow) {
    onChange({
      ...content,
      workflowId: workflow.id,
      workflowName: workflow.name,
      workflowSource: workflow.source,
      workflowJson: workflow.workflowJson,
      inputCount: workflow.inputCount,
    });
    setOpen(false);
    setError(null);
  }

  return (
    <div className="space-y-2 px-3 pt-2" data-comfyui-workflow-picker>
      <div className="flex items-center gap-2">
        <Workflow className="size-3.5 shrink-0 text-[#9dcbff]" aria-hidden="true" />
        <span className="text-[11px] font-semibold text-ink-muted">工作流</span>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={<ComposerSelectorButton className="min-w-0 flex-1 justify-between border border-line-soft bg-surface-input px-2.5" aria-label="选择 ComfyUI 工作流" />}>
            <span className="min-w-0 truncate text-left">{content.workflowName || "选择已保存工作流"}</span>
            <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent side="bottom" align="start" className="w-[300px] p-1">
            <div className="border-b border-line-soft px-2.5 py-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-floor">已保存工作流</div>
            {savedWorkflows.length ? savedWorkflows.map((workflow) => (
              <button key={workflow.id} type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-surface-hover" onClick={() => selectWorkflow(workflow)}>
                <FileJson className="size-3.5 shrink-0 text-ink-floor" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-[12px] text-ink-soft">{workflow.name}</span>
                {workflow.id === content.workflowId ? <Check className="size-3.5 shrink-0 text-ink" aria-hidden="true" /> : null}
              </button>
            )) : <p className="px-2.5 py-3 text-[11px] text-ink-floor">暂无已保存工作流，请导入 API JSON。</p>}
          </PopoverContent>
        </Popover>
        <ComposerIconButton label="导入 ComfyUI JSON" className="size-8" onClick={() => fileInputRef.current?.click()}>
          <Upload className="size-3.5" aria-hidden="true" />
        </ComposerIconButton>
        <input ref={fileInputRef} type="file" accept=".json,application/json" className="sr-only" onChange={(event) => { void importWorkflow(event.target.files?.[0]); event.target.value = ""; }} aria-label="导入 ComfyUI API JSON" />
      </div>
      <div className="flex items-center gap-1.5" role="group" aria-label="ComfyUI 输出类型">
        <span className="mr-1 text-[10px] text-ink-floor">输出</span>
        {OUTPUTS.map((item) => {
          const Icon = item.icon;
          const active = output.value === item.value;
          return <button key={item.value} type="button" aria-pressed={active} className={`flex min-h-7 items-center gap-1 rounded-lg px-2 text-[11px] transition ${active ? "bg-surface-hover text-ink" : "text-ink-floor hover:bg-surface-hover hover:text-ink-muted"}`} onClick={() => onChange({ ...content, outputKind: item.value })}><Icon className="size-3" aria-hidden="true" />{item.label}</button>;
        })}
        <span className="ml-auto flex items-center gap-1 text-[10px] text-ink-floor"><OutputIcon className="size-3" aria-hidden="true" />{content.inputCount ?? 0} 个参数</span>
      </div>
      {error ? <p className="text-[10px] text-accent-error" role="alert">{error}</p> : null}
    </div>
  );
}

function collectSavedWorkflows(nodes: WorkflowNode[]): SavedWorkflow[] {
  const seen = new Set<string>();
  const result: SavedWorkflow[] = [];
  for (const node of nodes) {
    if (node.kind !== "comfyui" || node.content?.kind !== "comfyui" || !node.content.workflowJson) continue;
    const id = node.content.workflowId || node.id;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push({ id, name: node.content.workflowName || node.title, source: node.content.workflowSource === "recent" ? "recent" : "saved", workflowJson: node.content.workflowJson, inputCount: node.content.inputCount });
  }
  return result;
}

export function parseComfyUIWorkflowJson(raw: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error("文件不是有效的 ComfyUI API JSON");
  }
  if (!isWorkflowPayload(parsed)) throw new Error("文件不是有效的 ComfyUI API JSON");
  const sanitized = stripProviderSecrets(parsed);
  return { workflowJson: JSON.stringify(sanitized), inputCount: countWorkflowInputs(sanitized) };
}

function isWorkflowPayload(value: unknown): value is Record<string, unknown> | unknown[] {
  return Array.isArray(value) || Boolean(value && typeof value === "object");
}

const SECRET_KEY = /^(?:api[-_]?key|authorization|access[-_]?token|secret|headers?|base[-_]?url|server[-_]?url|endpoint)$/iu;

function stripProviderSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripProviderSecrets);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !SECRET_KEY.test(key)).map(([key, entry]) => [key, stripProviderSecrets(entry)]));
}

function countWorkflowInputs(value: unknown): number {
  if (Array.isArray(value)) return value.reduce((total, item) => total + countWorkflowInputs(item), 0);
  if (!value || typeof value !== "object") return 0;
  const record = value as Record<string, unknown>;
  const inputs = record.inputs;
  const ownCount = inputs && typeof inputs === "object" && !Array.isArray(inputs) ? Object.keys(inputs).length : 0;
  return ownCount + Object.entries(record).filter(([key]) => key !== "inputs").reduce((total, [, entry]) => total + countWorkflowInputs(entry), 0);
}
