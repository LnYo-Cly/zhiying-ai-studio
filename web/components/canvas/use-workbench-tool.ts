"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CreativeCatalogItem } from "@/lib/zhiying/creative-catalog-api";
import {
  countWorkbenchMedia,
  describeWorkbenchInputGap,
  readWorkbenchToolPayload,
} from "@/lib/zhiying/workbench-tool";

/**
 * Composer 的「工具」选择状态：
 * - 选中：把 promptTemplate 前置到当前提示词（用户后续补充留在其后）；
 * - 清除：只在模板仍完整位于开头时剥离，恢复选中前的文字；用户改过模板则只取消选中；
 * - 缺件：由 workbench-tool 的纯函数判定，hook 只透传结果；
 * - 换节点：工具选择自动复位（提示词由宿主既有 effect 复位）。
 */
export function useWorkbenchTool({
  nodeId,
  prompt,
  references,
  setPrompt,
  onPromptCommit,
}: {
  nodeId: string;
  prompt: string;
  references: Array<{ sourceNodeKind: string }>;
  setPrompt: (value: string) => void;
  onPromptCommit?: (value: string) => void;
}) {
  const [selected, setSelected] = useState<CreativeCatalogItem | null>(null);
  const insertedTemplate = useRef<string | null>(null);

  useEffect(() => {
    setSelected(null);
    insertedTemplate.current = null;
  }, [nodeId]);

  const payload = readWorkbenchToolPayload(selected);
  const gap = useMemo(
    () => describeWorkbenchInputGap(payload, prompt, countWorkbenchMedia(references)),
    [payload, prompt, references],
  );

  const applyPrompt = (next: string) => {
    setPrompt(next);
    onPromptCommit?.(next);
  };

  const select = (item: CreativeCatalogItem) => {
    const nextPayload = readWorkbenchToolPayload(item);
    if (!nextPayload) return;
    const previous = insertedTemplate.current;
    const base = previous && prompt.startsWith(previous) ? stripInserted(prompt, previous) : prompt;
    applyPrompt(base.trim() ? `${nextPayload.promptTemplate}\n\n${base}` : nextPayload.promptTemplate);
    insertedTemplate.current = nextPayload.promptTemplate;
    setSelected(item);
  };

  const clear = () => {
    const previous = insertedTemplate.current;
    if (previous && prompt.startsWith(previous)) applyPrompt(stripInserted(prompt, previous));
    insertedTemplate.current = null;
    setSelected(null);
  };

  return { selected, gap, select, clear };
}

function stripInserted(prompt: string, template: string): string {
  return prompt.slice(template.length).replace(/^\n{0,2}/, "");
}
