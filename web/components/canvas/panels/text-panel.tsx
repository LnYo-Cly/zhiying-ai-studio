"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { WorkflowNode, NodeContent } from "@/lib/zhiying/workflow-model";

export interface TextPanelProps {
  node: WorkflowNode;
  onContentChange: (content: NodeContent) => void;
}

/**
 * Text node panel: auto-saving multi-line textarea.
 * Debounces 500ms after the last keystroke, then calls onContentChange.
 */
export function TextPanel({ node, onContentChange }: TextPanelProps) {
  const initialBody = node.content?.kind === "text" ? node.content.body : "";
  const [text, setText] = useState(initialBody);
  const [saved, setSaved] = useState(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset text when the node changes (prevents cross-node data bleed)
  useEffect(() => {
    setText(node.content?.kind === "text" ? node.content.body : "");
    setSaved(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id]);

  const handleTextChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const value = e.target.value;
      setText(value);
      setSaved(false);

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        onContentChange({ kind: "text", body: value });
        setSaved(true);
      }, 500);
    },
    [onContentChange],
  );

  // Clear pending timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <div className="flex h-full flex-col p-4">
      <label className="mb-2 block text-[10px] font-semibold text-[#9ca0a8]">
        文本内容
      </label>
      <textarea
        value={text}
        onChange={handleTextChange}
        placeholder="在这里输入文本内容…"
        className="min-h-[120px] flex-1 resize-none rounded-md border border-[#303237] bg-[#202225] p-3 text-xs text-[#e0e1e4] outline-none focus:border-[#565b64]"
      />
      <div className="mt-2 text-[10px] font-semibold text-[#6b7079]">
        {saved ? "已自动保存" : "编辑中…"}
      </div>
    </div>
  );
}
