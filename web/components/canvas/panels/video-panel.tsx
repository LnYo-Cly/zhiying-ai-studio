"use client";

import { useEffect, useRef, useState } from "react";
import { MentionInput, type NodeRef } from "@/components/canvas/mention-input";
import { api } from "@/lib/auth/auth-client";
import { VideoActionButtons, VideoGenerationSettings, VideoPreview, VideoReferenceAssignments, VideoReferenceNotes } from "./video-panel-sections";
import { ReversePromptButton } from "./reverse-prompt-button";
import { DURATIONS, VIDEO_MODELS, type VideoPanelProps } from "./video-panel-types";
import { Alert } from "@/components/ui/alert";

export type { VideoPanelProps } from "./video-panel-types";

export function VideoPanel({ node, projectId, onContentChange, mentionItems, upstreamDirectorVideo, references, assetIdOfNode }: VideoPanelProps) {
  const videoContent = node.content?.kind === "video" ? node.content : undefined;
  const [prompt, setPrompt] = useState(videoContent?.prompt ?? "");
  const [refs, setRefs] = useState<NodeRef[]>([]);
  const [model, setModel] = useState<string>(VIDEO_MODELS[0].value);
  const [duration, setDuration] = useState<number>(DURATIONS[0]);
  const [ratio, setRatio] = useState<string>("16:9");
  const [refAssignments, setRefAssignments] = useState<Record<string, string>>({});
  const [directGenerating, setDirectGenerating] = useState(false);
  const [directGenError, setDirectGenError] = useState<string | null>(null);
  const directorVideo = upstreamDirectorVideo || node.directorReferenceVideo;
  const prevDirectorVideoUrlRef = useRef<string | undefined>(undefined);

  useEffect(() => setPrompt(videoContent?.prompt ?? ""), [node.id, videoContent?.prompt]);
  useEffect(() => {
    const currentUrl = directorVideo?.videoUrl;
    const previousUrl = prevDirectorVideoUrlRef.current;
    if (currentUrl !== previousUrl && previousUrl?.startsWith("blob:")) URL.revokeObjectURL(previousUrl);
    prevDirectorVideoUrlRef.current = currentUrl;
    return () => { if (currentUrl?.startsWith("blob:")) URL.revokeObjectURL(currentUrl); };
  }, [directorVideo?.videoUrl]);

  const refCandidates = (mentionItems ?? []).filter((item) => item.kind === "image" || item.kind === "video");
  const handleDirectGenerate = async () => {
    if (!prompt.trim() || directGenerating) return;
    setDirectGenerating(true); setDirectGenError(null);
    try {
      const activeRefs = Object.entries(refAssignments).filter(([, type]) => type !== "none").map(([nodeId, type]) => ({ nodeId, refType: type }));
      const result = await api<{ taskId: string; status: string; model?: string }>("/api/v1/generation-tasks", { method: "POST", body: { schemaVersion: "generation-request.v1", projectId, idempotencyKey: `video_node_${node.id}:${Date.now()}`, model, candidateCount: 1, referencePackage: { shot: { id: node.id, index: 0, title: node.title, prompt: prompt.trim(), targetSeconds: duration, modelPreference: model }, characters: [], scene: {}, looseReferences: activeRefs.map((ref) => ({ id: ref.nodeId, assetId: assetIdOfNode?.(ref.nodeId), type: ref.refType, uri: refs.find((item) => item.nodeId === ref.nodeId)?.kind === "image" ? mentionItems?.find((item) => item.id === ref.nodeId)?.thumbnail || "" : "" })), continuity: {}, missingReferenceIds: [] } } });
      onContentChange({ kind: "video", taskId: result.taskId, status: result.status, videoUrl: videoContent?.videoUrl, thumbnailUrl: videoContent?.thumbnailUrl, prompt });
    } catch (error) { setDirectGenError(error instanceof Error ? error.message : "生成任务创建失败，请稍后重试。"); } finally { setDirectGenerating(false); }
  };

  return <div className="flex flex-col gap-3 p-4"><VideoPreview videoUrl={videoContent?.videoUrl} assetId={videoContent?.assetIds?.[0]} projectId={projectId} directorVideo={directorVideo} /><div className="flex flex-col gap-1.5"><label className="text-[11px] font-semibold text-ink-muted">提示词</label><MentionInput value={prompt} onChange={(text, newRefs) => { setPrompt(text); setRefs(newRefs); }} items={mentionItems ?? []} refs={refs} placeholder="描述你想生成的视频画面… 输入 @ 引用画布节点" />{videoContent?.videoUrl ? <ReversePromptButton mediaUrl={videoContent.videoUrl} kind="video" onResult={setPrompt} /> : null}</div><VideoReferenceAssignments candidates={refCandidates} assignments={refAssignments} setAssignments={setRefAssignments} projectId={projectId} /><VideoReferenceNotes references={references ?? []} videoContent={videoContent} projectId={projectId} onContentChange={onContentChange} /><VideoGenerationSettings model={model} setModel={setModel} duration={duration} setDuration={setDuration} ratio={ratio} setRatio={setRatio} /><div className="text-[11px] font-semibold text-ink-floor">限时免费</div>{directGenError ? <Alert variant="destructive" className="rounded-md border-red-900/60 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-300">{directGenError}</Alert> : null}<VideoActionButtons nodeId={node.id} directorVideo={directorVideo} prompt={prompt} setDuration={setDuration} directGenerating={directGenerating} handleDirectGenerate={handleDirectGenerate} onContentChange={onContentChange} videoContent={videoContent} refAssignments={refAssignments} /></div>;
}
