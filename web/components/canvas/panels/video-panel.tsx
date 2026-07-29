"use client";

import { useState, useEffect, useRef } from "react";
import type { WorkflowNode, NodeContent } from "@/lib/zhiying/workflow-model";
import { MentionInput, type MentionItem, type NodeRef } from "@/components/canvas/mention-input";
import { api } from "@/lib/auth/auth-client";

export interface VideoPanelProps {
  node: WorkflowNode;
  projectId: string;
  onContentChange: (content: NodeContent) => void;
  mentionItems?: MentionItem[];
  upstreamDirectorVideo?: WorkflowNode["directorReferenceVideo"];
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

export function VideoPanel({ node, projectId, onContentChange, mentionItems, upstreamDirectorVideo }: VideoPanelProps) {
  const videoContent = node.content?.kind === "video" ? node.content : undefined;

  const [prompt, setPrompt] = useState(videoContent?.prompt ?? "");
  const [refs, setRefs] = useState<NodeRef[]>([]);
  const [model, setModel] = useState<string>(VIDEO_MODELS[0].value);
  const [duration, setDuration] = useState<number>(DURATIONS[0]);
  const [ratio, setRatio] = useState<string>(RATIOS[0]);
  /** Reference type assignment per @ mentioned node (nodeId → refType). */
  const [refAssignments, setRefAssignments] = useState<Record<string, string>>({});
  const [directGenerating, setDirectGenerating] = useState(false);
  const [directGenError, setDirectGenError] = useState<string | null>(null);

  const videoUrl = videoContent?.videoUrl;
  const directorVideo = upstreamDirectorVideo || node.directorReferenceVideo;

  // Track previous director video URL for cleanup
  const prevDirectorVideoUrlRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    setPrompt(videoContent?.prompt ?? "");
  }, [node.id, videoContent?.prompt]);

  // Cleanup old director video blob URLs when they change
  useEffect(() => {
    const currentUrl = directorVideo?.videoUrl;
    const prevUrl = prevDirectorVideoUrlRef.current;

    // If director video URL changed and previous URL was a blob URL, revoke it
    if (currentUrl !== prevUrl && prevUrl && prevUrl.startsWith('blob:')) {
      URL.revokeObjectURL(prevUrl);
    }

    prevDirectorVideoUrlRef.current = currentUrl;

    // Cleanup on component unmount
    return () => {
      if (currentUrl && currentUrl.startsWith('blob:')) {
        URL.revokeObjectURL(currentUrl);
      }
    };
  }, [directorVideo?.videoUrl]);

  /** Image/video nodes from mentionItems that have content (can be used as references). */
  const refCandidates = (mentionItems ?? []).filter(
    (item) => item.kind === "image" || item.kind === "video",
  );

  // Direct generation handler (bypasses Agent confirmation gate)
  const handleDirectGenerate = async () => {
    if (!prompt.trim() || directGenerating) return;

    setDirectGenerating(true);
    setDirectGenError(null);

    try {
      // Build the generation request according to M1 data contract
      const activeRefs = Object.entries(refAssignments)
        .filter(([, type]) => type !== "none")
        .map(([nodeId, type]) => ({ nodeId, refType: type }));

      const requestBody = {
        schemaVersion: "generation-request.v1",
        projectId,
        idempotencyKey: `video_node_${node.id}:${Date.now()}`,
        model: model.includes("seedance") ? "seedance" : "kling",
        candidateCount: 1,
        referencePackage: {
          shot: {
            id: node.id,
            index: 0,
            title: node.title,
            prompt: prompt.trim(),
            targetSeconds: duration,
            modelPreference: model.includes("seedance") ? "seedance" : "kling"
          },
          characters: [],
          scene: {},
          looseReferences: activeRefs.map(ref => ({
            id: ref.nodeId,
            type: ref.refType,
            uri: refs.find(r => r.nodeId === ref.nodeId)?.kind === "image"
              ? (mentionItems?.find(m => m.id === ref.nodeId)?.thumbnail || "")
              : ""
          })),
          continuity: {},
          missingReferenceIds: []
        }
      };

      const result = await api<{
        taskId: string;
        status: string;
        model?: string;
      }>("/api/v1/generation-tasks", {
        method: "POST",
        body: requestBody
      });

      // Update node content with task info
      onContentChange({
        kind: "video",
        taskId: result.taskId,
        status: result.status,
        videoUrl: videoContent?.videoUrl,
        thumbnailUrl: videoContent?.thumbnailUrl,
        prompt,
      });

    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "生成任务创建失败，请稍后重试。";
      setDirectGenError(errorMsg);
    } finally {
      setDirectGenerating(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* preview */}
      {videoUrl ? (
        <video
          src={videoUrl}
          controls
          className="w-full max-h-64 rounded-lg border border-[#303237] bg-[#191b1e]"
        />
      ) : directorVideo?.videoUrl ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 rounded-lg bg-[#1d2024] p-2 border border-[#303237]">
            <div className="grid size-8 place-items-center rounded-md bg-[#25262a]">
              <span className="text-lg">🎬</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-[#e0e1e4]">导演台参考视频</div>
              <div className="text-[10px] text-[#6b7079]">
                {Math.round(directorVideo.durationMs / 100) / 10}s · {directorVideo.width}×{directorVideo.height} · {directorVideo.fps}fps
              </div>
            </div>
            <div className="rounded bg-[#4a3516] px-2 py-0.5 text-[10px] font-bold text-[#f0cc78]">
              可用
            </div>
          </div>
          <video
            src={directorVideo.videoUrl}
            controls
            className="w-full max-h-48 rounded-lg border border-[#303237] bg-[#191b1e]"
          />
          <div className="text-center text-[10px] text-[#6b7079]">
            导演台运镜视频，可基于此参数生成最终视频
          </div>
        </div>
      ) : directorVideo ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 rounded-lg bg-[#1d2024] p-3 border border-[#303237]">
            <div className="grid size-8 place-items-center rounded-md bg-[#25262a]">
              <span className="text-lg">🎬</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-[#e0e1e4]">导演台参考视频</div>
              <div className="text-[10px] text-[#6b7079]">
                {Math.round(directorVideo.durationMs / 100) / 10}s · {directorVideo.width}×{directorVideo.height} · {directorVideo.fps}fps
              </div>
            </div>
            <div className="rounded bg-[#4a3516] px-2 py-0.5 text-[10px] font-bold text-[#f0cc78]">
              元数据已就绪
            </div>
          </div>
          <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-[#303237] bg-[#191b1e] text-xs text-[#6b7079]">
            导演台视频元数据已接收，视频URL在当前会话中不可用
          </div>
        </div>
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

      {/* cost hint */}
      <div className="text-[10px] font-semibold text-[#6b7079]">50 积分/次</div>

      {/* direct generation error */}
      {directGenError ? (
        <div className="rounded-md border border-red-900/60 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-300">
          {directGenError}
        </div>
      ) : null}

      {/* action buttons */}
      <div className="flex items-center gap-2">
        {directorVideo ? (
          <>
            <button
              type="button"
              className="rounded-md bg-[#4a3516] px-3 py-1.5 text-xs font-bold text-[#f0cc78] transition hover:bg-[#5c4119] disabled:cursor-not-allowed disabled:opacity-60"
              onClick={() => {
                // Use director video parameters for generation
                const directorDuration = Math.round(directorVideo.durationMs / 1000);
                const closestDuration = DURATIONS.find(d => Math.abs(d - directorDuration) <= 2) || DURATIONS[0];
                setDuration(closestDuration);

                // Auto-fill prompt based on director reference
                if (!prompt.trim()) {
                  setPrompt(`基于导演台运镜生成视频，时长${closestDuration}秒`);
                }

                // Show success feedback
                alert(`已应用导演台参数：时长${closestDuration}秒，分辨率${directorVideo.width}×${directorVideo.height}`);
              }}
            >
              🎬 应用导演台运镜
            </button>
            <button
              type="button"
              className="rounded-md border border-[#35383e] px-3 py-1.5 text-xs text-[#9ca0a8] transition hover:bg-[#2a2c30] disabled:cursor-not-allowed disabled:opacity-60"
              onClick={handleDirectGenerate}
              disabled={!prompt.trim() || directGenerating}
            >
              {directGenerating ? "生成中…" : "⚡ 直接生成"}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="rounded-md bg-[#f1f1f2] px-3 py-1.5 text-xs font-bold text-[#18191b] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
              onClick={handleDirectGenerate}
              disabled={!prompt.trim() || directGenerating}
            >
              {directGenerating ? "生成中…" : "⚡ 直接生成"}
            </button>
            <button
              type="button"
              className="rounded-md border border-[#35383e] px-3 py-1.5 text-xs text-[#9ca0a8] transition hover:bg-[#2a2c30] disabled:cursor-not-allowed disabled:opacity-60"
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
                  prompt,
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
              Agent 生成
            </button>
          </>
        )}
      </div>
    </div>
  );
}
