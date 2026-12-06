"use client";

// 单条 tool part 的卡片渲染：独立成行与折叠组内共用同一实现。

import { LocateFixedIcon } from "lucide-react";
import {
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "@/components/ai-elements/tool";
import { Button } from "@/components/ui/button";
import { extractLocatableNodeId } from "@/lib/zhiying/studio-agent/batch-locate";
import type { AgentMessagePart } from "@/lib/zhiying/studio-agent/types";
import type { ToolUIPartState } from "ai";

export type AgentToolPart = Extract<AgentMessagePart, { type: "tool" }>;

/** 审批门控的拒绝/策略拦截（契约 §12.7）：拒绝是工具的正常输出，不能只看 ok 布尔。 */
function denialOf(part: AgentToolPart): Record<string, unknown> | null {
  const result = part.result;
  if (!result) return null;
  return result.status === "denied" || result.status === "blocked" ? result : null;
}

export function toolPartState(part: AgentToolPart): ToolUIPartState {
  if (part.state === "running") return "input-available";
  if (part.interrupted) return "output-error";
  if (denialOf(part)) return "output-denied";
  return part.ok === false ? "output-error" : "output-available";
}

function denialText(part: AgentToolPart): string {
  const denial = denialOf(part)?.denial;
  const note = denial && typeof denial === "object" && typeof (denial as Record<string, unknown>).note === "string"
    ? String((denial as Record<string, unknown>).note).trim()
    : "";
  if (note) return `已拒绝：${note}`;
  return denialOf(part)?.status === "blocked" ? "只读会话不允许该操作" : "用户拒绝了该操作";
}

function toolErrorText(part: AgentToolPart): string {
  // 运行挂起/终止导致该次调用没有返回结果：不是失败，而是「已中断」（契约 §10.1）。
  if (part.interrupted) return "运行已中断：该工具没有返回结果";
  const result = part.result ?? {};
  const candidates = [result.error, result.message, result.detail, result.reason]
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter(Boolean);
  if (candidates[0]) return candidates[0].slice(0, 240);
  return `工具「${part.toolName}」执行失败`;
}

export function AgentToolCard({ part, compact = false, canvasNodeIds, onLocateNode }: {
  part: AgentToolPart;
  compact?: boolean;
  /** 当前画布节点 id：结果里的节点已被删掉时不出定位按钮。 */
  canvasNodeIds?: ReadonlySet<string>;
  onLocateNode?: (nodeId: string) => void;
}) {
  // 只有成功完成的调用才有落点：running / 失败 / 拒绝都不该给「在画布定位」。
  const locateNodeId = onLocateNode && toolPartState(part) === "output-available"
    ? extractLocatableNodeId(part.result, canvasNodeIds)
    : null;
  return (
    <Tool className={compact ? "mb-0" : "mb-2"}>
      <ToolHeader className="p-2" type="dynamic-tool" state={toolPartState(part)} toolName={part.toolName} title={part.toolName} />
      <ToolContent className="p-3 text-[11px]">
        {part.args ? <ToolInput input={part.args} /> : null}
        {denialOf(part) ? (
          <p className="text-[11px] text-accent-warning">{denialText(part)}</p>
        ) : part.interrupted ? (
          <p role="alert" className="text-[11px] text-accent-danger">{toolErrorText(part)}</p>
        ) : part.result || part.ok === false ? (
          <ToolOutput
            output={part.result ?? { ok: part.ok }}
            errorText={part.ok === false ? toolErrorText(part) : undefined}
          />
        ) : null}
        {locateNodeId ? (
          <Button
            type="button" size="sm" variant="outline"
            className="mt-1.5 h-6 gap-1 px-1.5 text-[10px] text-ink-muted hover:text-ink"
            data-tool-locate-node={locateNodeId}
            onClick={() => onLocateNode?.(locateNodeId)}
          >
            <LocateFixedIcon className="size-3" />在画布定位
          </Button>
        ) : null}
      </ToolContent>
    </Tool>
  );
}
