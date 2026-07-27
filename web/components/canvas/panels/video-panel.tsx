"use client";

import { useState } from "react";
import type { WorkflowNode, NodeContent } from "@/lib/zhiying/workflow-model";
import { MentionInput, type MentionItem, type NodeRef } from "@/components/canvas/mention-input";

export interface VideoPanelProps {
  node: WorkflowNode;
  onContentChange: (content: NodeContent) => void;
  mentionItems?: MentionItem[];
}

const VIDEO_MODELS = [
  { value: "seedance-2.0", label: "Seedance 2.0" },
] as const;

const DURATIONS = ["4s", "5s", "10s"] as const;
const RATIOS = ["16:9", "9:16", "1:1"] as const;

const inputClass =
  "w-full bg-[#202225] border border-[#303237] rounded-md text-xs text-[#e0e1e4] focus:border-[#565b64] outline-none";

export function VideoPanel({ node, onContentChange, mentionItems }: VideoPanelProps) {
  const videoContent =
    node.content?.kind === "video" ? node.content : undefined;

  // prompt is intentionally local-only — the M1 generate button is a
  // placeholder (alert) and never persists content.
  const [prompt, setPrompt] = useState("");
  const [refs, setRefs] = useState<NodeRef[]>([]);
  const [model, setModel] = useState<string>(VIDEO_MODELS[0].value);
  const [duration, setDuration] = useState<string>(DURATIONS[0]);
  const [ratio, setRatio] = useState<string>(RATIOS[0]);

  // Suppress unused warning for onContentChange — the generate button is
  // intentionally a placeholder (alert) for M1; wiring happens in a later phase.
  void onContentChange;

  const videoUrl = videoContent?.kind === "video" ? videoContent.videoUrl : undefined;

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* preview / placeholder */}
      {videoUrl ? (
        <video
          src={videoUrl}
          controls
          className="w-full max-h-64 rounded-lg border border-[#303237] bg-[#191b1e]"
        />
      ) : (
        <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-[#303237] bg-[#191b1e] text-xs text-[#6b7079]">
          生成视频后在此预览
        </div>
      )}

      {/* prompt */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-semibold text-[#9ca0a8]">提示词</label>
        <MentionInput
          value={prompt}
          onChange={(text, newRefs) => { setPrompt(text); setRefs(newRefs); }}
          items={mentionItems ?? []}
          refs={refs}
          placeholder="描述你想生成的视频画面… 输入 @ 引用画布节点"
        />
      </div>

      {/* model + duration + ratio */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-[#9ca0a8]">模型</label>
          <select
            className={`${inputClass} px-2.5 py-1.5`}
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            {VIDEO_MODELS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold text-[#9ca0a8]">时长</label>
            <select
              className={`${inputClass} px-2.5 py-1.5`}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            >
              {DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold text-[#9ca0a8]">比例</label>
            <select
              className={`${inputClass} px-2.5 py-1.5`}
              value={ratio}
              onChange={(e) => setRatio(e.target.value)}
            >
              {RATIOS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* cost hint */}
      <div className="text-[10px] font-semibold text-[#6b7079]">
        50 积分/次
      </div>

      {/* action */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="rounded-md bg-[#f1f1f2] px-3 py-1.5 text-xs font-bold text-[#18191b] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
          onClick={() =>
            alert("即将上线，请通过 Agent 面板触发生成")
          }
          disabled={!prompt.trim()}
        >
          生成视频
        </button>
      </div>
    </div>
  );
}
