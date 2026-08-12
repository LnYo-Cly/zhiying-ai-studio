"use client";

import { useMemo, type ComponentType } from "react";
import { Clapperboard, Workflow } from "lucide-react";
import type { WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { nodeKindMeta } from "./canvas-types";

// 故事板泳道顺序：按创作管线从上游到下游排列。
const STORYBOARD_LANE_ORDER = ["text", "script", "character", "scene", "image", "director", "video", "smart-clip", "frame-analysis", "audio", "shot"] as const;

export interface StoryboardViewProps {
  workflow: WorkflowDocument;
  selectedNodeId: WorkflowNodeId | null;
  onSelectNode: (nodeId: WorkflowNodeId) => void;
  onOpenDetail: (nodeId: WorkflowNodeId) => void;
  onEditInWorkflow: () => void;
}

/** 知影自有：工作流数据的泳道投影。同一批节点按类型横向分道，便于纵览。
 *  只读视图——编辑仍在「工作流」视图进行。后端无需改动（同一份 workflow 文档）。 */
export function StoryboardView({ workflow, selectedNodeId, onSelectNode, onOpenDetail, onEditInWorkflow }: StoryboardViewProps) {
  const lanes = useMemo(() => {
    const nodes = workflow.nodes.filter((node) => node.kind !== "start" && node.kind !== "end" && node.visible !== false);
    return STORYBOARD_LANE_ORDER.map((kind) => ({ kind, nodes: nodes.filter((node) => node.kind === kind) })).filter((lane) => lane.nodes.length > 0);
  }, [workflow.nodes]);

  const total = lanes.reduce((sum, lane) => sum + lane.nodes.length, 0);

  return (
    <div className="absolute inset-0 flex flex-col bg-[#141414] text-[#f2f2f3]">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#2a2c30] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Clapperboard className="size-4 text-[#9ca0a8]" />
          <span className="text-sm font-bold">故事板</span>
          <span className="text-[11px] text-[#7f838b]">按节点类型分泳道 · 共 {total} 个节点</span>
        </div>
        <button type="button" onClick={onEditInWorkflow} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#34363b] bg-[#1b1c1f] px-3 text-xs font-semibold text-[#e6e6e7] transition hover:bg-[#282a2e]">
          <Workflow className="size-3.5" />
          在工作流中编辑
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {lanes.length === 0 ? (
          <div className="grid h-full place-items-center text-center text-sm text-[#7f838b]">
            <div className="flex flex-col items-center gap-2">
              <div className="text-2xl">🎬</div>
              <div>画布还没有节点，切回工作流添加节点后即可在此纵览。</div>
              <button type="button" onClick={onEditInWorkflow} className="mt-1 rounded-lg bg-[#a8e6c1] px-4 py-2 text-xs font-bold text-[#141414] hover:bg-[#bff0d1]">去工作流创建</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {lanes.map((lane) => (
              <StoryboardLane key={lane.kind} kind={lane.kind} nodes={lane.nodes} selectedNodeId={selectedNodeId} onSelectNode={onSelectNode} onOpenDetail={onOpenDetail} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StoryboardLane({ kind, nodes, selectedNodeId, onSelectNode, onOpenDetail }: { kind: (typeof STORYBOARD_LANE_ORDER)[number]; nodes: WorkflowNode[]; selectedNodeId: WorkflowNodeId | null; onSelectNode: (nodeId: WorkflowNodeId) => void; onOpenDetail: (nodeId: WorkflowNodeId) => void }) {
  const meta = nodeKindMeta[kind];
  const Icon = meta.icon as ComponentType<{ className?: string }>;
  return (
    <section className="rounded-xl border border-[#2a2c30] bg-[#18191b]">
      <header className="flex items-center gap-2 border-b border-[#2a2c30] px-3 py-2">
        <span className={`grid size-5 place-items-center rounded ${meta.port}`}><Icon className="size-3 text-white" /></span>
        <span className="text-xs font-bold text-[#e6e6e7]">{meta.label}</span>
        <span className="text-[11px] text-[#7f838b]">{nodes.length}</span>
      </header>
      <div className="flex gap-3 overflow-x-auto p-3">
        {nodes.map((node) => (
          <StoryboardCard key={node.id} node={node} meta={meta} selected={node.id === selectedNodeId} onSelect={() => onSelectNode(node.id)} onOpen={() => onOpenDetail(node.id)} />
        ))}
      </div>
    </section>
  );
}

function StoryboardCard({ node, meta, selected, onSelect, onOpen }: { node: WorkflowNode; meta: { port: string; preview: string; label: string }; selected: boolean; onSelect: () => void; onOpen: () => void }) {
  const thumb = readThumbnail(node);
  return (
    <button type="button" onClick={onSelect} onDoubleClick={onOpen} className={`group flex w-52 shrink-0 flex-col overflow-hidden rounded-lg border bg-[#1b1d20] text-left transition hover:border-[#45484f] hover:bg-[#202225] ${selected ? "border-[#f0c65f] ring-1 ring-[#f0c65f]/40" : "border-[#2a2c30]"}`} aria-pressed={selected}>
      <div className="relative aspect-video w-full overflow-hidden bg-[#111214]">
        {thumb ? (
          <img src={thumb} alt={node.title} className="size-full object-cover" loading="lazy" />
        ) : (
          <div className={`grid size-full place-items-center bg-gradient-to-br ${meta.preview}`}><span className={`size-7 rounded ${meta.port}`} /></div>
        )}
        <span className="absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-bold text-white/90 backdrop-blur-sm">{node.status === "success" ? "✓" : node.status === "error" ? "!" : node.status === "generating" ? "…" : ""}</span>
      </div>
      <div className="flex flex-col gap-0.5 p-2.5">
        <span className="truncate text-xs font-semibold text-[#e6e6e7]">{node.title}</span>
        <span className="line-clamp-2 text-[11px] leading-[1.35] text-[#7f838b]">{node.summary || meta.label}</span>
      </div>
    </button>
  );
}

/** 取节点内容里的缩略图（图片/视频），用于泳道卡片封面。 */
function readThumbnail(node: WorkflowNode): string | undefined {
  const content = node.content;
  if (!content) return undefined;
  if (content.kind === "image") return content.url ?? content.base64 ?? content.urls?.[0];
  if (content.kind === "video") return content.thumbnailUrl;
  return undefined;
}
