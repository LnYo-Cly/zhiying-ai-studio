"use client";

import { Check, CornerDownLeft, RotateCcw, Sparkles, X } from "lucide-react";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";

export function AgentPanel({ messages, preview, canUndo, onSubmit, onApply, onCancel, onUndo }: {
  messages: AgentMessage[];
  preview: AgentOperationPreview | null;
  canUndo: boolean;
  onSubmit: (text: string) => void;
  onApply: () => void;
  onCancel: () => void;
  onUndo: () => void;
}) {
  return (
    <div className="flex size-full min-h-0 flex-col bg-[#18191b] text-[#f1f1f2]">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#2a2c30] px-4"><div className="flex items-center gap-2"><span className="grid size-7 place-items-center rounded-md bg-[#e9e9ea] text-[#18191b]"><Sparkles className="size-3.5" /></span><span className="text-xs font-black text-[#f1f1f2]">新对话</span></div><button type="button" className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold text-[#858a93] hover:bg-[#25272b] hover:text-white disabled:opacity-40" onClick={onUndo} disabled={!canUndo}><RotateCcw className="size-3" />撤销</button></div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
        <div className="space-y-3 py-3">{messages.length === 0 ? <div className="py-8"><div className="text-center text-xs leading-5 text-[#777c85]">描述你要调整的画布动作。<br />Agent 会先给出预览。</div><div className="mt-5 grid gap-2">{[{ label: "补一个角色节点", prompt: "添加一个角色节点" }, { label: "接入 3D 导演台", prompt: "把当前场景接入 3D 导演台" }, { label: "生成视频候选", prompt: "生成视频候选" }].map((item) => <button key={item.label} type="button" className="flex items-center justify-between rounded-lg border border-[#303237] bg-[#202225] px-3 py-2 text-left text-xs font-bold text-[#c7cad0] transition hover:border-[#555a63] hover:bg-[#272a2e] hover:text-white" onClick={() => onSubmit(item.prompt)}><span>{item.label}</span><span className="text-[#777c85]">↗</span></button>)}</div></div> : messages.map((message) => <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}><div className={`max-w-[92%] px-2.5 py-2 text-xs leading-5 ${message.role === "user" ? "rounded-[12px] rounded-br-sm bg-[#f1f1f2] text-[#18191b]" : "border-l-2 border-[#45484f] text-[#afb2b8]"}`}>{message.text}</div></div>)}</div>
        {preview ? <div className="border-y border-[#35383e] py-3" data-agent-preview><div className="flex items-center justify-between gap-2"><span className="text-xs font-black text-[#f1f1f2]">操作预览</span><span className="text-[10px] font-bold text-[#e8bd5b]">应用前不改画布</span></div><div className="mt-2 space-y-2">{preview.operations.map((operation) => <div key={operation.id} className="border border-[#35383e] bg-[#202225] px-2.5 py-2"><div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-[#e0e1e4]">{operation.title}</span>{operation.confirmRequired ? <span className="shrink-0 rounded bg-[#4a3516] px-1.5 py-0.5 text-[10px] font-bold text-[#f0cc78]">需确认</span> : null}</div><div className="mt-1 text-[11px] leading-5 text-[#9ca0a8]">{operation.summary}</div></div>)}</div><div className="mt-3 flex gap-2"><button type="button" className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md bg-[#f1f1f2] text-xs font-bold text-[#18191b] hover:bg-white" onClick={onApply}><Check className="size-3.5" />{preview.operations.some((operation) => operation.confirmRequired) ? "确认并应用" : "应用"}</button><button type="button" className="grid size-8 place-items-center rounded-md border border-[#35383e] text-[#858a93] hover:bg-[#2a2c30] hover:text-white" onClick={onCancel} aria-label="取消预览" title="取消"><X className="size-3.5" /></button></div></div> : null}
      </div>
      <form className="shrink-0 border-t border-[#2a2c30] p-4" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const input = form.elements.namedItem("agent-prompt"); if (input instanceof HTMLInputElement && input.value.trim()) { onSubmit(input.value.trim()); input.value = ""; } }}><div className="flex items-center gap-2 rounded-lg border border-[#3b3e44] bg-[#202225] px-2.5 py-2 focus-within:border-[#858a93]"><input name="agent-prompt" autoComplete="off" placeholder="告诉 Agent 下一步…" className="min-w-0 flex-1 bg-transparent text-xs text-[#e0e1e4] outline-none placeholder:text-[#777c85]" /><button type="submit" className="grid size-7 place-items-center rounded-md bg-[#f1f1f2] text-[#18191b] hover:bg-white" aria-label="发送给 Agent" title="发送"><CornerDownLeft className="size-3.5" /></button></div><div className="mt-1.5 text-[10px] text-[#777c85]">可输入 @ 引用世界书条目</div></form>
    </div>
  );
}
