"use client";

import { useState } from "react";
import { Code, Eye, Pencil } from "lucide-react";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import { dispatchDisplayNodeContent, displayNodeSource, htmlPreviewDocument } from "@/lib/zhiying/display-nodes";
import { DisplayLeafShell, DisplayNodeEmpty, DisplayNodeError, SourceEditor } from "./display-node-shared";

/**
 * HTML 展示节点（kind: html，produces:"text"——下游引用拿到的是 HTML 源码文本）。
 * 预览必须隔离：iframe 裸 sandbox（无 token）→ 脚本/表单/弹窗/同源全禁，
 * srcDoc 注入片段文档，宿主 DOM 零接触。
 */
export function HtmlNodeLeaf({ node }: WorkflowNodeLeafProps) {
  const source = displayNodeSource(node);
  const [mode, setMode] = useState<"preview" | "source">("preview");
  const [editing, setEditing] = useState(false);
  const commit = (next: string) => { dispatchDisplayNodeContent(node.id, { source: next }); setEditing(false); };

  const actions = [
    { key: "edit", label: "编辑", icon: Pencil, onClick: () => setEditing(true) },
    ...(source ? [
      { key: "preview", label: "预览", icon: Eye, active: mode === "preview", onClick: () => setMode("preview") },
      { key: "source", label: "源码", icon: Code, active: mode === "source", onClick: () => setMode("source") },
    ] : []),
  ];

  return (
    <DisplayLeafShell node={node} actions={actions}>
      {editing ? (
        <SourceEditor
          initialValue={source ?? ""}
          placeholder="<section>…HTML 片段…</section>"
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
        <DisplayNodeEmpty node={node} hint="空 HTML 片段，写入后在隔离沙箱中预览，不注入画布宿主。" onEdit={() => setEditing(true)} />
      ) : mode === "source" ? (
        <pre className="size-full overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[11px] leading-[1.6] text-ink-soft" data-html-source>{source}</pre>
      ) : (
        <iframe
          title={`HTML 预览 · ${node.title}`}
          sandbox=""
          srcDoc={htmlPreviewDocument(source)}
          className="size-full border-0 bg-white"
          data-html-preview
        />
      )}
    </DisplayLeafShell>
  );
}
