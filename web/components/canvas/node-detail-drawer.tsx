"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { X } from "lucide-react";
import type {
  WorkflowDocument,
  WorkflowNode,
  WorkflowNodeId,
  NodeContent,
} from "@/lib/zhiying/workflow-model";
import { getWorkflowNode } from "@/lib/zhiying/workflow-model";
import { TextPanel } from "@/components/canvas/panels/text-panel";
import { ScriptPanel } from "@/components/canvas/panels/script-panel";
import { ImagePanel } from "@/components/canvas/panels/image-panel";
import { VideoPanel } from "@/components/canvas/panels/video-panel";
import { AudioPanel } from "@/components/canvas/panels/audio-panel";
import { CharacterPanel } from "@/components/canvas/panels/character-panel";
import { ScenePanel } from "@/components/canvas/panels/scene-panel";
import { RoutePanel } from "@/components/canvas/panels/route-panel";
import { NodePlaceholderPanel } from "@/components/canvas/panels/node-placeholder-panel";
import type { MentionItem } from "@/components/canvas/mention-input";
import type { Route } from "@/lib/zhiying/route-editor";

/** Expanded node details, opened only from an explicit detail action. */
export interface NodeDetailDrawerProps {
  node: WorkflowNode;
  workflow: WorkflowDocument;
  onClose: () => void;
  onContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
  onDirectorRouteChange: (nodeId: WorkflowNodeId, route: Route) => void;
  onOpenDirectorDesk: (nodeId: WorkflowNodeId) => void;
}

const NODE_KIND_LABELS: Record<string, string> = {
  character: "角色卡",
  scene: "场景卡",
  director: "3D 导演台",
  shot: "分镜",
  image: "图片",
  video: "视频",
  script: "脚本",
  audio: "音频",
  text: "文本",
  "smart-clip": "智能剪辑",
  "frame-analysis": "逐帧拉片",
};

export function NodeDetailDrawer({ node, workflow, onClose, onContentChange, onLocateNode, onDirectorRouteChange, onOpenDirectorDesk }: NodeDetailDrawerProps) {
  const [height, setHeight] = useState(360);
  const [closing, setClosing] = useState(false);
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);

  const handleClose = useCallback(() => {
    setClosing(true);
    setTimeout(() => onClose(), 250);
  }, [onClose]);

  // --- resize by dragging the top edge ---
  const onResizeStart = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    dragRef.current = { startY: e.clientY, startH: height };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const delta = dragRef.current.startY - ev.clientY;
      setHeight(Math.max(200, Math.min(window.innerHeight * 0.7, dragRef.current.startH + delta)));
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, [height]);

  // --- Esc to close ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") handleClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleClose]);

  // --- compute upstream nodes for REF bar ---
  const upstream = workflow.edges
    .filter((edge) => edge.target.nodeId === node.id)
    .map((edge) => getWorkflowNode(workflow, edge.source.nodeId))
    .filter((n): n is WorkflowNode => Boolean(n));

  const upstreamContent = upstream.map((n) => ({ kind: n.kind, title: n.title, content: n.content }));
  const upstreamReadyCount = upstreamContent.filter((n) => n.content != null).length;

  // Build mention items from all visible canvas nodes (for @ references in panels)
  const mentionItems: MentionItem[] = workflow.nodes
    .filter((n) => n.visible !== false && n.kind !== "start" && n.kind !== "end" && n.id !== node.id)
    .map((n) => ({
      id: n.id,
      label: n.title,
      kind: n.kind,
      thumbnail: n.content?.kind === "image" ? (n.content.url ?? n.content.base64) : undefined,
    }));

  return (
    <>
    <style>{`
      @keyframes drawer-slide-up { from { transform: translateY(100%); opacity: 0.6; } to { transform: translateY(0); opacity: 1; } }
      @keyframes drawer-slide-down { from { transform: translateY(0); opacity: 1; } to { transform: translateY(100%); opacity: 0.6; } }
    `}</style>
    <div
      className="absolute inset-x-0 bottom-0 z-40 flex flex-col rounded-t-xl border-t border-line-soft bg-[#1a1b1e] shadow-[0_-8px_30px_rgba(0,0,0,0.35)] max-md:inset-0 max-md:rounded-none"
      style={{ height, animation: closing ? "drawer-slide-down 0.25s ease-in forwards" : "drawer-slide-up 0.25s ease-out" }}
    >
      {/* resize handle */}
      <div
        className="flex h-1.5 cursor-row-resize items-center justify-center bg-transparent hover:bg-surface-hover"
        onPointerDown={onResizeStart}
      >
        <div className="h-0.5 w-10 rounded-full bg-[#3a3d44]" />
      </div>

      {/* header: node title + close */}
      <div className="flex shrink-0 items-center justify-between px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="rounded bg-surface-card px-1.5 py-0.5 text-[10px] font-bold text-ink-muted">
            {NODE_KIND_LABELS[node.kind] || node.kind}
          </span>
          <h3 className="truncate text-sm font-bold text-[#e4e5e7]">{node.title}</h3>
        </div>
        <button
          type="button"
          className="grid size-6 place-items-center rounded-md text-ink-floor transition hover:bg-surface-hover hover:text-white"
          onClick={handleClose}
          aria-label="关闭面板"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* input REF bar */}
      {upstream.length > 0 ? (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-line-soft bg-surface-deep px-4 py-1.5">
          <span className="shrink-0 text-[10px] font-bold text-ink-floor">
            输入节点{upstreamReadyCount > 0 ? ` · ${upstreamReadyCount}/${upstreamContent.length} 已就绪` : ""}
          </span>
          {upstream.map((up) => (
            <button
              key={up.id}
              type="button"
              className="flex shrink-0 items-center gap-1 rounded bg-surface-card px-2 py-0.5 text-[11px] font-semibold text-ink-muted transition hover:bg-surface-hover hover:text-white"
              onClick={() => onLocateNode(up.id)}
            >
              {NODE_KIND_LABELS[up.kind] || up.kind} · {up.title}
              {up.content ? <span className="ml-0.5 size-1.5 shrink-0 rounded-full bg-[#4ac994]" title="已有内容" /> : null}
            </button>
          ))}
        </div>
      ) : null}

      {/* type-specific panel content */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {renderPanel(node, workflow, onContentChange, mentionItems, upstreamContent, onDirectorRouteChange, onOpenDirectorDesk)}
      </div>
    </div>
    </>
  );
}

/** Dispatch to the correct type-specific panel component. */
function renderPanel(
  node: WorkflowNode,
  workflow: WorkflowDocument,
  onContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void,
  mentionItems: MentionItem[],
  upstreamContent: Array<{ kind: string; title: string; content?: NodeContent }>,
  onDirectorRouteChange: (nodeId: WorkflowNodeId, route: Route) => void,
  onOpenDirectorDesk: (nodeId: WorkflowNodeId) => void,
) {
  const handleChange = (content: NodeContent) => onContentChange(node.id, content);

  // Check for upstream director node with reference video for video nodes
  const upstream = workflow.edges
    .filter((edge) => edge.target.nodeId === node.id)
    .map((edge) => getWorkflowNode(workflow, edge.source.nodeId))
    .filter((n): n is WorkflowNode => Boolean(n));

  const upstreamDirector = upstream.find((n) => n.kind === "director" && n.directorReferenceVideo?.availableInSession);

  switch (node.kind) {
    case "text":
      return <TextPanel node={node} onContentChange={handleChange} />;
    case "script":
      return <ScriptPanel node={node} onContentChange={handleChange} mentionItems={mentionItems} upstreamContent={upstreamContent} />;
    case "image":
      return <ImagePanel node={node} projectId={workflow.projectId} onContentChange={handleChange} mentionItems={mentionItems} />;
    case "video":
      return <VideoPanel node={node} projectId={workflow.projectId} onContentChange={handleChange} mentionItems={mentionItems} upstreamDirectorVideo={upstreamDirector?.directorReferenceVideo} />;
    case "audio":
      return <AudioPanel node={node} onContentChange={handleChange} />;
    case "character":
      return <CharacterPanel node={node} onContentChange={handleChange} />;
    case "scene":
      return <ScenePanel node={node} onContentChange={handleChange} />;
    case "director":
      return <RoutePanel node={node} onRouteChange={(route) => onDirectorRouteChange(node.id, route)} onOpenDirectorDesk={() => onOpenDirectorDesk(node.id)} />;
    case "shot":
      return <NodePlaceholderPanel title="分镜" description="把一段剧情拆成可执行镜头，再把首尾帧串起来。分镜面板将在故事板模式中完整提供。" actionLabel="生成分镜" hint="先连接角色、场景与脚本节点作为分镜上下文。" />;
    case "smart-clip":
      return <NodePlaceholderPanel title="智能剪辑" description="把多段视频素材按节奏与转场自动拼成一条片子，适合讲解视频与素材混剪。" actionLabel="一键成片" hint="先把多个视频节点连接到本节点的输入口。" />;
    case "frame-analysis":
      return <NodePlaceholderPanel title="逐帧拉片" description="逐帧拆解一段视频，提取关键帧与镜头亮点，输出可复用的镜头清单。" actionLabel="提取关键帧" hint="先把一个视频节点连接到本节点的输入口。" />;
    default:
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
          <div className="text-sm font-bold text-ink-muted">此节点类型暂不支持</div>
        </div>
      );
  }
}
