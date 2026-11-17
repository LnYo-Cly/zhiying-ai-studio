"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CreativeCatalogItem } from "@/lib/zhiying/creative-catalog-api";
import {
  countWorkbenchMedia,
  describeWorkbenchInputGap,
  readWorkbenchToolPayload,
  type WorkbenchToolPayload,
} from "@/lib/zhiying/workbench-tool";

type PendingSwitch = { item: CreativeCatalogItem; payload: WorkbenchToolPayload };

/**
 * Composer 的「工具」选择状态：
 * - 干净提示词：直接替换为新工具模板并套用 defaultSettings；
 * - 用户改过提示词：先挂起 pendingSwitch，由确认条决定替换/追加/取消；
 * - 清除：只在模板仍完整位于开头时剥离，恢复选中前的文字；用户改过模板则只取消选中；
 * - 换节点：工具选择与挂起切换一起复位。
 */
export function useWorkbenchTool({
  nodeId,
  prompt,
  references,
  setPrompt,
  onPromptCommit,
  onApplyPreset,
}: {
  nodeId: string;
  prompt: string;
  references: Array<{ sourceNodeKind: string }>;
  setPrompt: (value: string) => void;
  onPromptCommit?: (value: string) => void;
  onApplyPreset?: (settings: WorkbenchToolPayload["defaultSettings"]) => void;
}) {
  const [selected, setSelected] = useState<CreativeCatalogItem | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch | null>(null);
  const insertedTemplate = useRef<string | null>(null);

  useEffect(() => {
    setSelected(null);
    setPendingSwitch(null);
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

  const replaceWith = (next: PendingSwitch) => {
    applyPrompt(next.payload.promptTemplate);
    insertedTemplate.current = next.payload.promptTemplate;
    setSelected(next.item);
    setPendingSwitch(null);
    onApplyPreset?.(next.payload.defaultSettings);
  };

  const isClean = () => !prompt.trim() || (insertedTemplate.current !== null && prompt.trim() === insertedTemplate.current.trim());

  const select = (item: CreativeCatalogItem) => {
    const nextPayload = readWorkbenchToolPayload(item);
    if (!nextPayload) return;
    const next = { item, payload: nextPayload };
    if (isClean()) replaceWith(next);
    else setPendingSwitch(next);
  };

  const confirmReplace = () => {
    if (pendingSwitch) replaceWith(pendingSwitch);
  };

  const confirmAppend = () => {
    if (!pendingSwitch) return;
    const previous = insertedTemplate.current;
    const base = previous && prompt.startsWith(previous) ? stripInserted(prompt, previous) : prompt;
    const next = base.trim() ? `${pendingSwitch.payload.promptTemplate}\n\n${base.trim()}` : pendingSwitch.payload.promptTemplate;
    applyPrompt(next);
    insertedTemplate.current = pendingSwitch.payload.promptTemplate;
    setSelected(pendingSwitch.item);
    setPendingSwitch(null);
    onApplyPreset?.(pendingSwitch.payload.defaultSettings);
  };

  const cancelSwitch = () => setPendingSwitch(null);

  const clear = () => {
    const previous = insertedTemplate.current;
    if (previous && prompt.startsWith(previous)) applyPrompt(stripInserted(prompt, previous));
    insertedTemplate.current = null;
    setSelected(null);
    setPendingSwitch(null);
  };

  return { selected, gap, pendingSwitch, select, clear, confirmReplace, confirmAppend, cancelSwitch };
}

function stripInserted(prompt: string, template: string): string {
  return prompt.slice(template.length).replace(/^\n{0,2}/, "");
}
