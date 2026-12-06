"use client";

import { useState } from "react";
import { Code, Download, Eye, Pencil } from "lucide-react";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import {
  dispatchDisplayNodeContent,
  displayNodeSource,
  downloadTextFile,
  svgDataUrl,
  svgSourceError,
} from "@/lib/zhiying/display-nodes";
import { DisplayLeafShell, DisplayNodeEmpty, DisplayNodeError, SourceEditor } from "./display-node-shared";

/**
 * SVG 展示节点（kind: svg，produces:"text"——下游引用拿到的是 SVG 源码文本）。
 * 预览走 <img data:URL>（img 上下文不执行脚本、不进宿主 DOM，天然隔离）；
 * 源码可编辑、可导出 .svg 文件。
 */
export function SvgNodeLeaf({ node }: WorkflowNodeLeafProps) {
  const source = displayNodeSource(node);
  const [mode, setMode] = useState<"preview" | "source">("preview");
  const [editing, setEditing] = useState(false);
  const error = typeof source === "string" && source ? svgSourceError(source) : null;
  const commit = (next: string) => { dispatchDisplayNodeContent(node.id, { source: next }); setEditing(false); };

  const actions = [
    { key: "edit", label: "编辑", icon: Pencil, onClick: () => setEditing(true) },
    ...(source ? [
      { key: "preview", label: "预览", icon: Eye, active: mode === "preview", onClick: () => setMode("preview") },
      { key: "source", label: "源码", icon: Code, active: mode === "source", onClick: () => setMode("source") },
      {
        key: "export", label: "导出 SVG", icon: Download,
        onClick: () => downloadTextFile(`${node.title || "svg-node"}.svg`, source, "image/svg+xml"),
      },
    ] : []),
  ];

  return (
    <DisplayLeafShell node={node} actions={actions}>
      {editing ? (
        <SourceEditor
          initialValue={source ?? ""}
          placeholder="<svg xmlns=&quot;http://www.w3.org/2000/svg&quot; …>…</svg>"
          onCommit={commit}
          onCancel={() => setEditing(false)}
        />
      ) : source === null ? (
        <DisplayNodeError
          message="内容数据格式异常（source 非文本），可编辑修复或清空。"
          onFix={() => setEditing(true)}
          onReset={() => dispatchDisplayNodeContent(node.id, { source: "" })}
        />
      ) : source === "" ? (
        <DisplayNodeEmpty node={node} hint="空 SVG 源码，写入矢量图源码后可预览与导出。" onEdit={() => setEditing(true)} />
      ) : mode === "source" ? (
        <pre className="size-full overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[11px] leading-[1.6] text-ink-soft" data-svg-source>{source}</pre>
      ) : error ? (
        <DisplayNodeError
          message={`SVG 无法预览：${error}`}
          onFix={() => { setMode("source"); setEditing(true); }}
          onReset={() => dispatchDisplayNodeContent(node.id, { source: "" })}
        />
      ) : (
        <div
          className="grid size-full place-items-center overflow-hidden bg-surface-deep/40 p-2"
          style={{ backgroundImage: "repeating-conic-gradient(color-mix(in srgb, var(--color-ink) 8%, transparent) 0% 25%, transparent 0% 50%)", backgroundSize: "16px 16px" }}
          data-svg-preview
        >
          {/* dataURL 直装 SVG 源码——不走图片优化管线；img 上下文不执行脚本。 */}
          <img src={svgDataUrl(source)} alt={node.title} className="max-h-full max-w-full object-contain" draggable={false} />
        </div>
      )}
    </DisplayLeafShell>
  );
}
