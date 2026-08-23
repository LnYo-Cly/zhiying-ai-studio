"use client";

import { useMemo, type ComponentType } from "react";
import { Clapperboard, Workflow } from "lucide-react";
import type { WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getPreviewUrl } from "@/components/canvas/composer-reference-utils";
import { nodeKindMeta } from "./canvas-types";

// 故事板泳道顺序：按创作管线从上游到下游排列。
const STORYBOARD_LANE_ORDER = ["text", "script", "character", "scene", "image", "director", "video", "smart-clip", "frame-analysis", "audio", "shot"] as const;

export interface StoryboardViewProps {
  workflow: WorkflowDocument;
  selectedNodeId: WorkflowNodeId | null;
  onSelectNode: (nodeId: WorkflowNodeId) => void;
  /** 在工作流视图中打开并定位到某节点（切视图 + 选中 + 居中）。 */
  onEditNode: (nodeId: WorkflowNodeId) => void;
  onEditInWorkflow: () => void;
}

/** 知影自有：工作流数据的泳道投影。同一批节点按类型横向分道，便于纵览。
 *  只读视图——编辑仍在「工作流」视图进行。后端无需改动（同一份 workflow 文档）。 */
export function StoryboardView({ workflow, selectedNodeId, onSelectNode, onEditNode, onEditInWorkflow }: StoryboardViewProps) {
  const lanes = useMemo(() => {
    const nodes = workflow.nodes.filter((node) => node.kind !== "start" && node.kind !== "end" && node.visible !== false);
    return STORYBOARD_LANE_ORDER.map((kind) => ({ kind, nodes: nodes.filter((node) => node.kind === kind) })).filter((lane) => lane.nodes.length > 0);
  }, [workflow.nodes]);

  const total = lanes.reduce((sum, lane) => sum + lane.nodes.length, 0);

  return (
    <div className="absolute inset-0 flex flex-col bg-surface-canvas text-ink-bright">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line-soft px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Clapperboard className="size-4 text-ink-muted" />
          <span className="text-sm font-bold">故事板</span>
          <span className="text-[11px] text-ink-floor">按节点类型分泳道 · 共 {total} 个节点</span>
        </div>
        <button type="button" onClick={onEditInWorkflow} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-surface-card px-3 text-xs font-semibold text-ink-bright transition hover:bg-surface-hover">
          <Workflow className="size-3.5" />
          在工作流中编辑
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {lanes.length === 0 ? (
          <div className="grid h-full place-items-center text-center text-sm text-ink-floor">
            <div className="flex flex-col items-center gap-2">
              <div className="text-2xl">🎬</div>
              <div>画布还没有节点，切回工作流添加节点后即可在此纵览。</div>
              <button type="button" onClick={onEditInWorkflow} className="mt-1 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition hover:opacity-90">去工作流创建</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {lanes.map((lane) => (
              <StoryboardLane key={lane.kind} kind={lane.kind} nodes={lane.nodes} selectedNodeId={selectedNodeId} onSelectNode={onSelectNode} onEditNode={onEditNode} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StoryboardLane({ kind, nodes, selectedNodeId, onSelectNode, onEditNode }: { kind: (typeof STORYBOARD_LANE_ORDER)[number]; nodes: WorkflowNode[]; selectedNodeId: WorkflowNodeId | null; onSelectNode: (nodeId: WorkflowNodeId) => void; onEditNode: (nodeId: WorkflowNodeId) => void }) {
  const meta = nodeKindMeta[kind];
  const Icon = meta.icon as ComponentType<{ className?: string }>;
  return (
    <section className="rounded-xl border border-line-soft bg-surface-panel">
      <header className="flex items-center gap-2 border-b border-line-soft px-3 py-2">
        <span className={`grid size-5 place-items-center rounded ${meta.port}`}><Icon className="size-3 text-white" /></span>
        <span className="text-xs font-bold text-ink-bright">{meta.label}</span>
        <span className="text-[11px] text-ink-floor">{nodes.length}</span>
      </header>
      <div className="flex gap-3 overflow-x-auto p-3">
        {nodes.map((node) => (
          <StoryboardCard key={node.id} node={node} meta={meta} selected={node.id === selectedNodeId} onSelect={() => onSelectNode(node.id)} onEdit={() => onEditNode(node.id)} />
        ))}
      </div>
    </section>
  );
}

function StoryboardCard({ node, meta, selected, onSelect, onEdit }: { node: WorkflowNode; meta: { port: string; preview: string; label: string }; selected: boolean; onSelect: () => void; onEdit: () => void }) {
  const thumb = getPreviewUrl(node);
  return (
    <button type="button" onClick={onSelect} onDoubleClick={onEdit} title="单击选中，双击到工作流编辑" className={`group flex w-52 shrink-0 flex-col overflow-hidden rounded-lg border bg-surface-popover text-left transition hover:border-line-strong hover:bg-surface-node ${selected ? "border-[#f0c65f] ring-1 ring-[#f0c65f]/40" : "border-line-soft"}`} aria-pressed={selected}>
      <div className="relative aspect-video w-full overflow-hidden bg-surface-deep">
        {thumb ? (
          <img src={thumb} alt={node.title} className="size-full object-cover" loading="lazy" />
        ) : (
          <div className={`grid size-full place-items-center bg-gradient-to-br ${meta.preview}`}><span className={`size-7 rounded ${meta.port}`} /></div>
        )}
        <span className="absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-bold text-white/90 backdrop-blur-sm">{node.status === "success" ? "✓" : node.status === "error" ? "!" : node.status === "generating" ? "…" : ""}</span>
      </div>
      <div className="flex flex-col gap-0.5 p-2.5">
        <span className="truncate text-xs font-semibold text-ink-bright">{node.title}</span>
        <span className="line-clamp-2 text-[11px] leading-[1.35] text-ink-floor">{node.summary || meta.label}</span>
      </div>
    </button>
  );
}
