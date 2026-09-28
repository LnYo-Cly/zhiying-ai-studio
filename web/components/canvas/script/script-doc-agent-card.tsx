"use client";

import { useState } from "react";
import { Loader2, SendHorizonal, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { assistantPlainText, type DocPendingRequest, type ScriptAgentBridge } from "@/lib/zhiying/script-doc";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";

/**
 * 剧本就地确认卡（LibTV 1.5 Agent 卡片对齐）：
 * 挂在设定文档编辑器右侧，与画布 Agent 坞同一条会话（ScriptAgentBridge.send → handleAgentSubmit）。
 * - 「确认，开始写第 1 集剧本」→ 发送第 1 集生成 prompt（kind=episode，回复落预审浮层进场次）。
 * - 「先调整大纲或人物」→ 继续在同一会话里改写整篇文档（kind=doc）。
 * - 段选改写发送后也在这里展示回复与「应用到选区」。
 * 回复定位：发送时记录消息栈 baseline，之后第一条 assistant 消息即本次回复。
 */

export interface ScriptDocAgentCardProps {
  /** 画布 Agent 会话桥；缺省（非画布上下文）时只显示提示。 */
  bridge?: ScriptAgentBridge;
  /** 在途请求（已发送、等待/收到回复）；null = 空闲。 */
  request: DocPendingRequest | null;
  /** 本次请求的 assistant 回复（request.baseline 之后最近一条）。 */
  reply: AgentMessage | null;
  /** 文档为空时禁用「开始写第 1 集」。 */
  docEmpty: boolean;
  onStartEpisode: () => void;
  onStartAdjust: (feedback: string) => void;
  onApplyReply: () => void;
  onDiscardRequest: () => void;
}

const APPLY_LABEL: Record<DocPendingRequest["kind"], string> = {
  doc: "应用为整篇文档",
  episode: "应用为剧本场次并预审",
  section: "替换选中段落",
};

const WAIT_LABEL: Record<DocPendingRequest["kind"], string> = {
  doc: "正在生成/调整设定文档…",
  episode: "正在写第 1 集剧本…",
  section: "正在改写选中片段…",
};

export function ScriptDocAgentCard({
  bridge, request, reply, docEmpty, onStartEpisode, onStartAdjust, onApplyReply, onDiscardRequest,
}: ScriptDocAgentCardProps) {
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const locked = Boolean(bridge?.locked);
  const replyText = reply ? assistantPlainText(reply) : "";

  return (
    <aside className="flex w-64 shrink-0 flex-col gap-2.5 overflow-y-auto border-l border-line-soft p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-soft">
        <Sparkles className="size-3.5 text-accent-primary" />
        剧本 Agent
        {locked ? <Loader2 className="size-3 animate-spin text-ink-muted" /> : null}
      </div>

      {!bridge ? (
        <p className="text-[11px] leading-5 text-ink-muted">Agent 会话未连接；在画布中打开本节点即可就地使用。</p>
      ) : request && !reply ? (
        <div className="flex flex-col gap-2">
          <p className="text-[11px] leading-5 text-ink-muted">{WAIT_LABEL[request.kind]}回复会出现在 Agent 坞，也可在这里直接应用。</p>
          {bridge.liveText?.trim() ? (
            <p className="line-clamp-6 whitespace-pre-wrap rounded-md bg-surface-hover/50 p-2 text-[11px] leading-5 text-ink-soft">{bridge.liveText}</p>
          ) : null}
          <Button variant="ghost" size="sm" className="self-start text-ink-muted" onClick={onDiscardRequest}>不再等待</Button>
        </div>
      ) : reply ? (
        <div className="flex flex-col gap-2">
          <p className="text-[11px] text-ink-muted">Agent 回复（节选）：</p>
          <p className="line-clamp-8 whitespace-pre-wrap rounded-md bg-surface-hover/50 p-2 text-[11px] leading-5 text-ink-soft">{replyText.slice(0, 600)}</p>
          <div className="flex items-center gap-1.5">
            <Button size="sm" onClick={onApplyReply}>{APPLY_LABEL[request?.kind ?? "doc"]}</Button>
            <Button variant="ghost" size="sm" className="text-ink-muted" onClick={onDiscardRequest}>放弃</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          <p className="text-[11px] leading-5 text-ink-muted">
            设定文档就绪后：确认开始写第 1 集剧本；或先让 Agent 调整大纲/人物再继续。
          </p>
          <Button size="sm" disabled={locked || docEmpty} onClick={onStartEpisode}>确认，开始写第 1 集剧本</Button>
          <Button
            variant="outline"
            size="sm"
            disabled={locked}
            onClick={() => setAdjustOpen((open) => !open)}
          >
            先调整大纲或人物
          </Button>
          {adjustOpen ? (
            <div className="flex flex-col gap-1.5">
              <Textarea
                value={feedback}
                onChange={(event) => setFeedback(event.target.value)}
                placeholder="例如：把主角动机改成复仇、结局留悬念…"
                className="min-h-16 text-xs"
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={locked || !feedback.trim()}
                onClick={() => { onStartAdjust(feedback.trim()); setFeedback(""); setAdjustOpen(false); }}
              >
                <SendHorizonal className="size-3.5" />
                发送给 Agent
              </Button>
            </div>
          ) : null}
          <p className="text-[10px] leading-4 text-ink-floor">回复到达后可一键写回文档 / 落场次；随时在 Agent 坞继续对话。</p>
        </div>
      )}
    </aside>
  );
}
