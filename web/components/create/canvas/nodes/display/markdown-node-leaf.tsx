"use client";

import { useState } from "react";
import { Code, Eye, Pencil } from "lucide-react";
import { MessageResponse } from "@/components/ai-elements/message";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import { dispatchDisplayNodeContent, displayNodeSource } from "@/lib/zhiying/display-nodes";
import { DisplayLeafShell, DisplayNodeEmpty, DisplayNodeError, SourceEditor } from "./display-node-shared";

/**
 * Markdown 展示节点（契约 kind: markdown，produces:"text"）。
 * 空态/预览（streamdown 渲染）/源码/卡内编辑四态；写回走 display-node-content
 * 事件（监听器由整合任务挂载，见 display-nodes.ts 头注）。
 */
export function MarkdownNodeLeaf({ node }: WorkflowNodeLeafProps) {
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
          placeholder="# 输入 Markdown 内容"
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
        <DisplayNodeEmpty node={node} hint="空 Markdown 文档，写入后可作为文本上下文引用给下游节点。" onEdit={() => setEditing(true)} />
      ) : mode === "source" ? (
        <pre className="size-full overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[11px] leading-[1.6] text-ink-soft" data-md-source>{source}</pre>
      ) : (
        <div className="size-full overflow-auto px-3 py-2" data-md-preview>
          <MessageResponse className="text-[12px] leading-[1.7] text-ink">{source}</MessageResponse>
        </div>
      )}
    </DisplayLeafShell>
  );
}
