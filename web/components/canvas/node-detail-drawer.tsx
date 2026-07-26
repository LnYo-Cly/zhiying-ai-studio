"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import type {
  WorkflowDocument,
  WorkflowNode,
  WorkflowNodeId,
  NodeContent,
} from "@/lib/zhiying/workflow-model";
import { getWorkflowNode } from "@/lib/zhiying/workflow-model";

/**
 * Bottom drawer that opens when a node is double-clicked.
 *
 * Structure: input REF bar → type-specific panel → action bar.
 * The type panels are separate components under panels/*.tsx; while they
 * don't exist yet this drawer renders a placeholder. When a panel is created,
 * add it to the switch in {@link renderPanel}.
 */
export interface NodeDetailDrawerProps {
  node: WorkflowNode;
  workflow: WorkflowDocument;
  onClose: () => void;
  onContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
}

const NODE_KIND_LABELS: Record<string, string> = {
  character: "角色卡",
  scene: "场景卡",
  director: "3D 导演台",
  shot: "分镜",
  image: "图片",
  video: "视频",
  script: "脚本",
};

export function NodeDetailDrawer({ node, workflow, onClose, onContentChange, onLocateNode }: NodeDetailDrawerProps) {
  const [height, setHeight] = useState(360);
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);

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
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // --- compute upstream nodes for REF bar ---
  const upstream = workflow.edges
    .filter((edge) => edge.target.nodeId === node.id)
    .map((edge) => getWorkflowNode(workflow, edge.source.nodeId))
    .filter((n): n is WorkflowNode => Boolean(n));

  return (
    <div
      className="absolute inset-x-0 bottom-0 z-40 flex flex-col rounded-t-xl border-t border-[#2a2c30] bg-[#1a1b1e] shadow-[0_-8px_30px_rgba(0,0,0,0.35)]"
      style={{ height }}
    >
      {/* resize handle */}
      <div
        className="flex h-1.5 cursor-row-resize items-center justify-center bg-transparent hover:bg-[#2a2c30]"
        onPointerDown={onResizeStart}
      >
        <div className="h-0.5 w-10 rounded-full bg-[#3a3d44]" />
      </div>

      {/* header: node title + close */}
      <div className="flex shrink-0 items-center justify-between px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="rounded bg-[#25262a] px-1.5 py-0.5 text-[10px] font-bold text-[#9ca0a8]">
            {NODE_KIND_LABELS[node.kind] || node.kind}
          </span>
          <h3 className="truncate text-sm font-bold text-[#e4e5e7]">{node.title}</h3>
        </div>
        <button
          type="button"
          className="grid size-6 place-items-center rounded-md text-[#777c85] transition hover:bg-[#2a2c30] hover:text-white"
          onClick={onClose}
          aria-label="关闭面板"
        >
          ✕
        </button>
      </div>

      {/* input REF bar */}
      {upstream.length > 0 ? (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[#2a2c30] bg-[#1d2024] px-4 py-1.5">
          <span className="shrink-0 text-[10px] font-bold text-[#6b7079]">输入节点</span>
          {upstream.map((up) => (
            <button
              key={up.id}
              type="button"
              className="flex shrink-0 items-center gap-1 rounded bg-[#25262a] px-2 py-0.5 text-[10px] font-semibold text-[#9ca0a8] transition hover:bg-[#303237] hover:text-white"
              onClick={() => onLocateNode(up.id)}
            >
              {NODE_KIND_LABELS[up.kind] || up.kind} · {up.title}
            </button>
          ))}
        </div>
      ) : null}

      {/* type-specific panel content */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {renderPanel(node, workflow, onContentChange)}
      </div>
    </div>
  );
}

/**
 * Dispatch to the correct type-specific panel. While panels are being built
 * (Phase 2), each case renders a styled placeholder.
 */
function renderPanel(
  node: WorkflowNode,
  _workflow: WorkflowDocument,
  _onContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void,
) {
  const placeholder = (label: string, desc: string) => (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
      <div className="text-2xl">🚧</div>
      <div className="text-sm font-bold text-[#9ca0a8]">{label}面板</div>
      <div className="max-w-xs text-xs text-[#6b7079]">{desc}</div>
    </div>
  );

  switch (node.kind) {
    case "text":
      return placeholder("文本", "多行文本编辑器，即将上线");
    case "script":
      return placeholder("脚本生成器", "结构化分镜编辑器 + AI 生成分镜，即将上线");
    case "image":
      return placeholder("图片生成", "文生图 / 图生图 + 工具条，即将上线");
    case "video":
      return placeholder("视频生成", "参数选择 + 生成 + 预览，即将上线");
    case "shot":
      return placeholder("分镜", "分镜参数与候选生成，即将上线");
    case "audio":
      return placeholder("音频合成", "TTS 语音合成 + 播放，即将上线");
    case "character":
      return placeholder("角色卡", "角色档案编辑器，即将上线");
    case "scene":
      return placeholder("场景卡", "场景描述编辑器，即将上线");
    case "director":
      return placeholder("3D 导演台", "进入 3D 导演台，即将上线");
    default:
      return placeholder("未知节点", "此节点类型暂不支持");
  }
}
