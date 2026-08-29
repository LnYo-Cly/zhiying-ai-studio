"use client";

import { useCallback, useState, useRef } from "react";
import { X } from "lucide-react";
import type {
  WorkflowDocument,
  WorkflowNode,
  WorkflowNodeId,
  NodeContent,
} from "@/lib/zhiying/workflow-model";
import { getWorkflowNode } from "@/lib/zhiying/workflow-model";
import { dispatchScriptSpawn } from "@/components/create/hooks/canvas-script-spawn";
import type { ShotQueueControls } from "@/components/create/hooks/use-shot-queue";
import { ScriptPanel } from "@/components/canvas/script/script-panel";
import { TextPanel } from "@/components/canvas/panels/text-panel";
import { ImagePanel } from "@/components/canvas/panels/image-panel";
import { VideoPanel } from "@/components/canvas/panels/video-panel";
import { AudioPanel } from "@/components/canvas/panels/audio-panel";
import { CharacterPanel } from "@/components/canvas/panels/character-panel";
import { ScenePanel } from "@/components/canvas/panels/scene-panel";
import { RoutePanel } from "@/components/canvas/panels/route-panel";
import { NodePlaceholderPanel } from "@/components/canvas/panels/node-placeholder-panel";
import type { MentionItem } from "@/components/canvas/mention-input";
import type { Route } from "@/lib/zhiying/route-editor";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { collectHardConstraints, type WorldbookDocument } from "@/lib/zhiying/worldbook-model";

/** Expanded node details, opened only from an explicit detail action. */
export interface NodeDetailDrawerProps {
  node: WorkflowNode;
  workflow: WorkflowDocument;
  /** 分镜批量队列（workspace 层挂载，关抽屉继续）。 */
  shotQueue?: ShotQueueControls;
  /** 世界书（G8：style/tone 注入 script 生成的风格段与拆镜上下文）。 */
  worldbook?: WorldbookDocument;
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

/** script 面板生成 spawn 接线：dispatchScriptSpawn 事件往返（批量队列共用）。 */
function makeScriptSpawn(scriptNodeId: WorkflowNodeId) {
  return async (input: Parameters<typeof dispatchScriptSpawn>[1] & { prompt: string }) =>
    (await dispatchScriptSpawn(scriptNodeId, input)).nodeId;
}

/** shotId → result 边指向的画布媒体节点（卡片候选缩略条数据）。 */
function scriptShotMedia(workflow: WorkflowDocument, scriptNodeId: WorkflowNodeId, shotId: string): { nodeId: string; url?: string; kind: string; status: string }[] {
  return workflow.edges
    .filter((e) => e.source.nodeId === scriptNodeId && e.kind === "result" && (e.note ?? "").includes(shotId))
    .map((e) => workflow.nodes.find((n) => n.id === e.target.nodeId))
    .filter((n): n is WorkflowNode => Boolean(n))
    .map((n): { nodeId: string; url?: string; kind: string; status: string } => ({
      nodeId: n.id,
      url: n.content?.kind === "image" ? n.content.url : n.content?.kind === "video" ? n.content.videoUrl : undefined,
      kind: n.kind,
      status: n.status ?? "default",
    }));
}

/** 画布节点 → 首个 assetId（image 源图 / video 成片资产解析）。 */
function assetIdOfNode(workflow: WorkflowDocument): (nodeId: string) => string | undefined {
  return (nodeId: string) => {
    const n = workflow.nodes.find((item) => item.id === nodeId);
    const c = n?.content;
    return (c?.kind === "image" || c?.kind === "video") ? c.assetIds?.[0] : undefined;
  };
}

/** 各导演台节点截图（config.referenceFrames 与 preview.assets 对位）→ 构图参考候选。 */
function directorCaptureOptions(workflow: WorkflowDocument): { directorNodeId: string; directorTitle: string; fileName: string; url: string }[] {
  return workflow.nodes
    .filter((n) => n.kind === "director")
    .flatMap((n) => {
      const files = Array.isArray(n.config?.referenceFrames) ? n.config.referenceFrames as string[] : [];
      const assets = n.preview?.assets ?? [];
      return files.flatMap((fileName, i) => assets[i] ? [{ directorNodeId: n.id as string, directorTitle: n.title, fileName, url: assets[i] }] : []);
    });
}

/** 风格/地点引用候选：画布 image（有 content）与 scene 节点。 */
function referenceOptions(workflow: WorkflowDocument): { id: string; label: string; url?: string; prompt?: string }[] {
  return workflow.nodes
    .filter((n) => n.kind === "scene" || (n.kind === "image" && n.content?.kind === "image"))
    .map((n) => ({
      id: n.id,
      label: n.title,
      url: n.content?.kind === "image" ? n.content.url : undefined,
      prompt: n.content?.kind === "image" ? n.content.prompt : undefined,
    }));
}

export function NodeDetailDrawer({ node, workflow, shotQueue, worldbook, onClose, onContentChange, onLocateNode, onDirectorRouteChange, onOpenDirectorDesk }: NodeDetailDrawerProps) {
  const [height, setHeight] = useState(360);
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);

  // Sheet 自带退场动画；不再需要 closing state + setTimeout 猜时长。
  const handleClose = useCallback(() => onClose(), [onClose]);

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
    <Sheet open onOpenChange={(next) => { if (!next) handleClose(); }} data-node-detail-drawer>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="flex flex-col gap-0 rounded-t-xl border-t border-line-soft bg-surface-popover p-0 shadow-pop"
        style={{ height, maxHeight: "70vh" }}
      >
      <SheetTitle className="sr-only">节点详情 · {node.title}</SheetTitle>
      {/* resize handle */}
      <div
        className="flex h-1.5 cursor-row-resize touch-none items-center justify-center bg-transparent hover:bg-surface-hover"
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
          <h3 className="truncate text-sm font-bold text-ink">{node.title}</h3>
        </div>
        <button
          type="button"
          className="grid size-6 place-items-center rounded-md text-ink-floor transition hover:bg-surface-hover hover:text-ink"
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
              className="flex shrink-0 items-center gap-1 rounded bg-surface-card px-2 py-0.5 text-[11px] font-semibold text-ink-muted transition hover:bg-surface-hover hover:text-ink"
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
        {renderPanel(node, workflow, shotQueue, worldbook, onContentChange, mentionItems, upstreamContent, onDirectorRouteChange, onOpenDirectorDesk)}
      </div>
      </SheetContent>
    </Sheet>
  );
}

/** Dispatch to the correct type-specific panel component. */
function renderPanel(
  node: WorkflowNode,
  workflow: WorkflowDocument,
  shotQueue: ShotQueueControls | undefined,
  worldbook: WorldbookDocument | undefined,
  onContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void,
  mentionItems: MentionItem[],
  upstreamContent: Array<{ kind: string; title: string; content?: NodeContent }>,
  onDirectorRouteChange: (nodeId: WorkflowNodeId, route: Route) => void,
  onOpenDirectorDesk: (nodeId: WorkflowNodeId) => void,
) {
  const handleChange = (content: NodeContent) => onContentChange(node.id, content);
  // G8：世界书 style + tone 拼一句风格描述（空世界书不注入）
  const worldbookStyle = [worldbook?.style, worldbook?.tone, worldbook ? collectHardConstraints(worldbook) : ""].filter(Boolean).join("；") || undefined;

  // Check for upstream director node with reference video for video nodes
  const upstream = workflow.edges
    .filter((edge) => edge.target.nodeId === node.id)
    .map((edge) => getWorkflowNode(workflow, edge.source.nodeId))
    .filter((n): n is WorkflowNode => Boolean(n));

  const upstreamDirector = upstream.find((n) => n.kind === "director" && n.directorReferenceVideo?.availableInSession);

  switch (node.kind) {
    case "text":
      return <TextPanel node={node} onContentChange={handleChange} />;
    case "script": {
      // 候选污染防御：本 script 已 spawn 的 result 媒体节点不进角色/构图候选
      // （compositionImages 由 characterNodes 的 image 子集派生，同源排除）。
      const spawnedIds = new Set(workflow.edges
        .filter((e) => e.kind === "result" && e.source.nodeId === node.id)
        .map((e) => e.target.nodeId));
      return <ScriptPanel node={node} projectId={workflow.projectId} shotQueue={shotQueue} worldbookStyle={worldbookStyle} onContentChange={(c: unknown) => handleChange(c as Parameters<typeof handleChange>[0])} onSpawnMedia={makeScriptSpawn(node.id)} shotMedia={(shotId: string) => scriptShotMedia(workflow, node.id, shotId)} characterNodes={workflow.nodes.filter((n) => (n.kind === "character" || (n.kind === "image" && n.content?.kind === "image")) && !spawnedIds.has(n.id))} directorCaptures={directorCaptureOptions(workflow)} referenceOptions={referenceOptions(workflow).filter((o) => !(spawnedIds as Set<string>).has(o.id))} assetIdOfNode={assetIdOfNode(workflow)} audioNodes={workflow.nodes.filter((n) => n.kind === "audio").map((n) => ({ nodeId: n.id, label: n.title, assetId: assetIdOfNode(workflow)(n.id) }))}
        videoNodes={workflow.nodes.filter((n) => n.kind === "video" && n.content?.kind === "video" && Boolean(n.content.videoUrl)).map((n) => ({ nodeId: n.id, url: n.content?.kind === "video" ? n.content.videoUrl : undefined }))}
        hasDerivedImage={(nodeId) => workflow.edges.some((e) => e.kind === "reference" && e.target.nodeId === nodeId
          && workflow.nodes.some((src) => src.id === e.source.nodeId && (src.content?.kind === "image" && Boolean(src.content.url || src.content.assetIds?.length))))} />;
    }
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
      return <NodePlaceholderPanel title="分镜" description="把一段剧情拆成可执行镜头，再把首尾帧串起来。分镜能力已并入脚本节点：打开脚本节点即可拆镜并生成首帧。" actionLabel="生成分镜" hint="先连接角色、场景与脚本节点作为分镜上下文。" />;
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