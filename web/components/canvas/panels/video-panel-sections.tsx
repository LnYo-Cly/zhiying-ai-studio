"use client";

import { Clapperboard, Zap } from "lucide-react";

import type { Dispatch, SetStateAction } from "react";
import type { NodeContent, VideoReference, WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { MentionItem } from "@/components/canvas/mention-input";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";
import { DeliveryImage, DeliveryVideo } from "@/components/canvas/asset-delivery-media";

type VideoReferenceRole = VideoReference["role"];
import { DURATIONS, RATIOS, REF_TYPES, VIDEO_MODELS } from "./video-panel-types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";

export function VideoPreview({ videoUrl, assetId, projectId, directorVideo }: { videoUrl?: string; assetId?: string; projectId?: string; directorVideo?: WorkflowNode["directorReferenceVideo"] }) {
  if (videoUrl) return <DeliveryVideo src={videoUrl} assetId={assetId} projectId={projectId} controls className="w-full max-h-64 rounded-lg border border-line-soft bg-surface-deep" />;
  if (directorVideo?.videoUrl) return <div className="flex flex-col gap-2"><DirectorVideoMeta directorVideo={directorVideo} label="可用" /><video src={directorVideo.videoUrl} controls className="w-full max-h-48 rounded-lg border border-line-soft bg-surface-deep" /><div className="text-center text-[10px] text-ink-floor">导演台运镜视频，可基于此参数生成最终视频</div></div>;
  if (directorVideo) return <div className="flex flex-col gap-2"><DirectorVideoMeta directorVideo={directorVideo} label="元数据已就绪" /><div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-line-soft bg-surface-deep text-xs text-ink-floor">导演台视频元数据已接收，视频URL在当前会话中不可用</div></div>;
  return <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-line-soft bg-surface-deep text-xs text-ink-floor">生成视频后在此预览</div>;
}

function DirectorVideoMeta({ directorVideo, label }: { directorVideo: NonNullable<WorkflowNode["directorReferenceVideo"]>; label: string }) {
  return <div className="flex items-center gap-2 rounded-lg border border-line-soft bg-surface-deep p-2"><div className="grid size-8 place-items-center rounded-md bg-surface-card"><Clapperboard className="size-4 text-accent-warning" aria-hidden="true" /></div><div className="min-w-0 flex-1"><div className="text-xs font-bold text-ink-soft">导演台参考视频</div><div className="text-[10px] text-ink-floor">{Math.round(directorVideo.durationMs / 100) / 10}s · {directorVideo.width}×{directorVideo.height} · {directorVideo.fps}fps</div></div><div className="rounded bg-accent-warning/15 px-2 py-0.5 text-[10px] font-bold text-accent-warning">{label}</div></div>;
}

export function VideoReferenceAssignments({ candidates, assignments, setAssignments, projectId }: { candidates: MentionItem[]; assignments: Record<string, string>; setAssignments: Dispatch<SetStateAction<Record<string, string>>>; projectId?: string }) {
  if (!candidates.length) return null;
  return <div className="flex flex-col gap-1.5"><label className="text-[11px] font-semibold text-ink-muted">引用配置 <span className="text-ink-floor">（图生视频 / 视频接龙）</span></label><div className="flex flex-col gap-1.5">{candidates.map((candidate) => <div key={candidate.id} className="flex items-center gap-2">{candidate.thumbnail ? <DeliveryImage src={candidate.thumbnail} projectId={projectId} alt="" className="size-8 shrink-0 rounded object-cover" /> : <span className="grid size-8 shrink-0 place-items-center rounded bg-surface-card text-[10px] font-bold text-ink-muted">{candidate.kind === "video" ? "vid" : "img"}</span>}<span className="min-w-0 flex-1 truncate text-xs text-ink-soft">{candidate.label}</span><Select value={assignments[candidate.id] ?? "none"} onValueChange={(next) => { if (next) setAssignments((current) => ({ ...current, [candidate.id]: next })); }}><SelectTrigger className="h-7 w-auto shrink-0 px-2 py-1 text-[10px]"><SelectValue /></SelectTrigger><SelectContent>{REF_TYPES.map((type) => <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>)}</SelectContent></Select></div>)}</div></div>;
}

/** 参考槽位 → VideoReference.role（content.references 持久化用）。 */
export function videoReferenceRoleOf(slot: string): VideoReferenceRole {
  if (slot === "first-frame") return "first-frame";
  if (slot === "last-frame") return "last-frame";
  if (slot === "style") return "style";
  return "reference";
}

/**
 * LibTV1.5 素材职责：入边图片参考逐张标注（「定义身材比例与服饰结构」…）。
 * 写回 content.references（VideoReference.note），blur/Enter 提交；
 * 已标注的职责经素材摘要进生成 prompt（composer-reference-utils.withMaterialSummary）。
 */
export function VideoReferenceNotes({ references, videoContent, projectId, onContentChange }: {
  references: ComposerReferenceCard[];
  videoContent?: Extract<NodeContent, { kind: "video" }>;
  projectId?: string;
  onContentChange: (content: NodeContent) => void;
}) {
  const imageRefs = references.filter((ref) => ref.sourceNodeKind === "image");
  if (!imageRefs.length) return null;
  const commit = (sourceNodeId: string, note: string) => {
    const trimmed = note.trim();
    const current = videoContent?.references ?? [];
    if ((current.find((ref) => ref.nodeId === sourceNodeId)?.note ?? "") === trimmed) return;
    const next: VideoReference[] = imageRefs.map((ref) => ({
      role: videoReferenceRoleOf(ref.slot),
      nodeId: ref.sourceNodeId,
      assetId: ref.assetId,
      note: (ref.sourceNodeId === sourceNodeId ? trimmed : current.find((item) => item.nodeId === ref.sourceNodeId)?.note) || undefined,
    }));
    onContentChange({ ...(videoContent ?? { kind: "video" }), kind: "video", references: next });
  };
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[11px] font-semibold text-ink-muted">参考职责 <span className="text-ink-floor">（每张参考图管什么，进生成提示）</span></label>
      <div className="flex flex-col gap-1.5">
        {imageRefs.map((ref, index) => (
          <div key={ref.sourceNodeId} className="flex items-center gap-2">
            {ref.previewUrl ? <DeliveryImage src={ref.previewUrl} assetId={ref.previewAssetId} projectId={projectId} alt="" className="size-8 shrink-0 rounded object-cover" /> : <span className="grid size-8 shrink-0 place-items-center rounded bg-surface-card text-[10px] font-bold text-ink-muted">img</span>}
            <span className="w-24 shrink-0 truncate text-xs text-ink-soft" title={ref.sourceTitle}>图片{index + 1} · {ref.sourceTitle}</span>
            <input
              key={`${ref.sourceNodeId}:${ref.note ?? ""}`}
              defaultValue={ref.note ?? ""}
              placeholder="如：定义面部特征"
              aria-label={`图片${index + 1} 职责`}
              className="h-7 min-w-0 flex-1 rounded-md border border-line bg-surface-node px-2 text-[11px] text-ink outline-none placeholder:text-ink-floor focus:border-line-strong"
              onBlur={(event) => commit(ref.sourceNodeId, event.target.value)}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
export function VideoGenerationSettings({ model, setModel, duration, setDuration, ratio, setRatio }: { model: string; setModel: (value: string) => void; duration: number; setDuration: (value: number) => void; ratio: string; setRatio: (value: string) => void }) {
  return <div className="flex flex-col gap-2"><div className="flex flex-col gap-1.5"><label className="text-[11px] font-semibold text-ink-muted">模型</label><Select value={model} onValueChange={(next) => { if (next) setModel(next); }}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{VIDEO_MODELS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div><div className="grid grid-cols-2 gap-2"><div className="flex flex-col gap-1.5"><label className="text-[11px] font-semibold text-ink-muted">时长</label><Select value={String(duration)} onValueChange={(next) => { if (next) setDuration(Number(next)); }}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{DURATIONS.map((item) => <SelectItem key={item} value={String(item)}>{item}s</SelectItem>)}</SelectContent></Select></div><div className="flex flex-col gap-1.5"><label className="text-[11px] font-semibold text-ink-muted">比例</label><Select value={ratio} onValueChange={(next) => { if (next) setRatio(next); }}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{RATIOS.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div></div></div>;
}

export function VideoActionButtons({ nodeId, directorVideo, prompt, setDuration, directGenerating, handleDirectGenerate, onContentChange, videoContent, refAssignments, onSubmitAgent }: { nodeId?: string; directorVideo?: WorkflowNode["directorReferenceVideo"]; prompt: string; setDuration: (value: number) => void; directGenerating: boolean; handleDirectGenerate: () => void; onContentChange: (content: NodeContent) => void; videoContent?: Extract<NodeContent, { kind: "video" }>; refAssignments: Record<string, string>; onSubmitAgent?: (message: string) => void }) {
  const applyDirector = () => {
    if (!directorVideo) return;
    const directorDuration = Math.round(directorVideo.durationMs / 1000);
    const closestDuration = DURATIONS.find((value) => Math.abs(value - directorDuration) <= 2) || DURATIONS[0];
    setDuration(closestDuration);
    toast.add({ title: `已应用导演台参数：时长${closestDuration}秒，分辨率${directorVideo.width}×${directorVideo.height}` });
  };
  const saveAgentConfig = () => {
    const activeRefs = Object.entries(refAssignments).filter(([, type]) => type !== "none").map(([nodeId, type]) => ({ nodeId, refType: type }));
    onContentChange({ kind: "video", status: videoContent?.status, videoUrl: videoContent?.videoUrl, taskId: videoContent?.taskId, thumbnailUrl: videoContent?.thumbnailUrl, prompt });
    const message = activeRefs.length > 0 ? `已配置 ${activeRefs.length} 个引用（${activeRefs.map((item) => item.refType).join("、")}）。请通过 Agent 面板触发生成。` : "请通过 Agent 面板触发生成，或在上方配置引用以启用图生视频。";
    if (onSubmitAgent) onSubmitAgent(message); else toast.add({ title: message });
  };
  return <div className="flex items-center gap-2">{directorVideo ? <><button type="button" className="rounded-md bg-accent-warning/15 px-3 py-1.5 text-xs font-bold text-accent-warning transition hover:bg-accent-warning/25 disabled:cursor-not-allowed disabled:opacity-60" onClick={applyDirector}><span className="inline-flex items-center gap-1.5"><Clapperboard className="size-3.5" aria-hidden="true" />应用导演台运镜</span></button><button type="button" className="rounded-md border border-line px-3 py-1.5 text-xs text-ink-muted transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60" onClick={handleDirectGenerate} disabled={!prompt.trim() || directGenerating}>{directGenerating ? "生成中…" : (<span className="inline-flex items-center gap-1.5"><Zap className="size-3.5" aria-hidden="true" />直接生成</span>)}</button></> : <><Button type="button" className="h-auto rounded-md px-3 py-1.5 text-xs font-bold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60" onClick={handleDirectGenerate} disabled={!prompt.trim() || directGenerating}>{directGenerating ? "生成中…" : "⚡ 直接生成"}</Button><button type="button" className="rounded-md border border-line px-3 py-1.5 text-xs text-ink-muted transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60" onClick={saveAgentConfig} disabled={!prompt.trim()}>Agent 生成</button></>}{nodeId && videoContent?.videoUrl ? <button type="button" className="rounded-md border border-line px-3 py-1.5 text-xs text-ink-muted transition hover:opacity-90" title="提取尾帧为图片节点——作为下一镜首帧即续拍（Retake）" onClick={() => window.dispatchEvent(new CustomEvent("zhiying:video-extract-frame", { detail: { nodeId } }))} data-video-extract-frame>提尾帧</button> : null}</div>;
}
