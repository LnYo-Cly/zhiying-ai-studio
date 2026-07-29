"use client";

import { RichTextEditor } from "@/components/canvas/rich-text-editor";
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

  return (
    <div className="h-full p-4">
      <RichTextEditor
        compact
        content={getRichTextDocument(textContent)}
        onChange={(document) => onContentChange(createTextNodeContent(document))}
      />
    </div>
  );
}
