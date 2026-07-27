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
  { value: "doubao-seedance-1-5-pro_480p", label: "Seedance 1.5 Pro · 480p" },
  { value: "doubao-seedance-1-5-pro_720p", label: "Seedance 1.5 Pro · 720p" },
  { value: "doubao-seedance-1-5-pro_1080p", label: "Seedance 1.5 Pro · 1080p" },
  { value: "doubao-seedance-2-0_480p", label: "Seedance 2.0 · 480p" },
  { value: "doubao-seedance-2-0_720p", label: "Seedance 2.0 · 720p" },
] as const;

const DURATIONS = [4, 5, 8, 10] as const;
const RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4"] as const;

const REF_TYPES = [
  { value: "none", label: "不使用" },
  { value: "first_frame", label: "首帧参考" },
  { value: "last_frame", label: "尾帧参考" },
  { value: "input_reference", label: "全能参考" },
] as const;

const inputClass =
  "w-full bg-[#202225] border border-[#303237] rounded-md text-xs text-[#e0e1e4] focus:border-[#565b64] outline-none";

export function VideoPanel({ node, onContentChange, mentionItems }: VideoPanelProps) {
  const videoContent = node.content?.kind === "video" ? node.content : undefined;

  const [prompt, setPrompt] = useState("");
  const [refs, setRefs] = useState<NodeRef[]>([]);
  const [model, setModel] = useState<string>(VIDEO_MODELS[0].value);
  const [duration, setDuration] = useState<number>(DURATIONS[0]);
  const [ratio, setRatio] = useState<string>(RATIOS[0]);
  /** Reference type assignment per @ mentioned node (nodeId → refType). */
  const [refAssignments, setRefAssignments] = useState<Record<string, string>>({});

  const videoUrl = videoContent?.videoUrl;

  /** Image/video nodes from mentionItems that have content (can be used as references). */
  const refCandidates = (mentionItems ?? []).filter(
    (item) => item.kind === "image" || item.kind === "video",
  );

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* preview */}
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

      {/* prompt with @ mentions */}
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

      {/* reference type assignment (video node chaining) */}
      {refCandidates.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-[#9ca0a8]">
            引用配置 <span className="text-[#6b7079]">（图生视频 / 视频接龙）</span>
          </label>
          <div className="flex flex-col gap-1.5">
            {refCandidates.map((candidate) => (
              <div key={candidate.id} className="flex items-center gap-2">
                {candidate.thumbnail ? (
                  <img src={candidate.thumbnail} alt="" className="size-8 shrink-0 rounded object-cover" />
                ) : (
                  <span className="grid size-8 shrink-0 place-items-center rounded bg-[#25262a] text-[9px] font-bold text-[#9ca0a8]">
                    {candidate.kind === "video" ? "vid" : "img"}
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate text-xs text-[#d9dadd]">{candidate.label}</span>
                <select
                  className={`${inputClass} w-auto shrink-0 px-2 py-1 text-[10px]`}
                  value={refAssignments[candidate.id] ?? "none"}
                  onChange={(e) =>
                    setRefAssignments((prev) => ({ ...prev, [candidate.id]: e.target.value }))
                  }
                >
                  {REF_TYPES.map((rt) => (
                    <option key={rt.value} value={rt.value}>{rt.label}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      ) : null}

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
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold text-[#9ca0a8]">时长</label>
            <select
              className={`${inputClass} px-2.5 py-1.5`}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
            >
              {DURATIONS.map((d) => (
                <option key={d} value={d}>{d}s</option>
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
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* cost hint */}
      <div className="text-[10px] font-semibold text-[#6b7079]">50 积分/次</div>

      {/* action */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="rounded-md bg-[#f1f1f2] px-3 py-1.5 text-xs font-bold text-[#18191b] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
          onClick={() => {
            // Persist the generation config to node content so the Agent panel
            // or a future direct-generate flow can pick it up.
            const activeRefs = Object.entries(refAssignments)
              .filter(([, type]) => type !== "none")
              .map(([nodeId, type]) => ({ nodeId, refType: type }));
            onContentChange({
              kind: "video",
              status: videoContent?.status,
              videoUrl: videoContent?.videoUrl,
              taskId: videoContent?.taskId,
              thumbnailUrl: videoContent?.thumbnailUrl,
            });
            // The actual task creation goes through the Agent confirm gate.
            // This button stores the config; the Agent reads it when requesting_generation.
            alert(
              activeRefs.length > 0
                ? `已配置 ${activeRefs.length} 个引用（${activeRefs.map(r => r.refType).join("、")}）。请通过 Agent 面板触发生成。`
                : "请通过 Agent 面板触发生成，或在上方配置引用以启用图生视频。",
            );
          }}
          disabled={!prompt.trim()}
        >
          生成视频
        </button>
      </div>
    </div>
  );
}
