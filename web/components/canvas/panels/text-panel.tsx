"use client";

import { useState } from "react";

import { RichTextEditor } from "@/components/canvas/rich-text-editor";
import { RichTextEditorDialog } from "@/components/canvas/rich-text-editor-dialog";
import {
  createTextNodeContent,
  getRichTextDocument,
  type NodeContent,
  type WorkflowNode,
} from "@/lib/zhiying/workflow-model";

export interface TextPanelProps {
  node: WorkflowNode;
  onContentChange: (content: NodeContent) => void;
}

export function TextPanel({ node, onContentChange }: TextPanelProps) {
  const textContent = node.content?.kind === "text" ? node.content : undefined;
  const document = getRichTextDocument(textContent);
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="h-full p-4">
      <RichTextEditor
        compact
        content={document}
        onChange={(document) => onContentChange(createTextNodeContent(document))}
        onExpand={() => setExpanded(true)}
      />
      {expanded ? (
        <RichTextEditorDialog
          title={node.title}
          content={document}
          onChange={(nextDocument) => onContentChange(createTextNodeContent(nextDocument))}
          onClose={() => setExpanded(false)}
        />
      ) : null}
    </div>
  );
}
