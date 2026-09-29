"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Square, Upload } from "lucide-react";
import { api } from "@/lib/auth/auth-client";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { awaitSubmission } from "@/components/canvas/script/use-script-generate";
import { deliveryRefFromUrl, persistCanvasMediaFile, resolveAssetDeliveryUrls, toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";
import { listProjectAssets, type AssetDto } from "@/lib/zhiying/library-asset-api";
import { CHARACTER_VOICE_PRESETS, voiceBindingLabel } from "@/lib/zhiying/character-studio";
import type { CharacterVoiceBinding } from "@/lib/zhiying/workflow-model";
import { DeliveryAudio } from "@/components/canvas/asset-delivery-media";

const inputClass =
  "w-full rounded-md border border-line-soft bg-surface-node px-2.5 py-2 text-xs text-ink-soft outline-none focus:border-line-strong";

type VoiceTab = "library" | "mine" | "ai";

/** 试听播放器：同时只放一条，新播放顶掉旧播放。 */
function useAudition() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingSrc, setPlayingSrc] = useState("");
  const play = useCallback((src: string) => {
    audioRef.current?.pause();
    const start = (url: string, retried: boolean) => {
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => setPlayingSrc((cur) => (cur === src ? "" : cur));
      audio.onerror = () => {
        if (audioRef.current !== audio) return;
        const ref = !retried ? deliveryRefFromUrl(src) : null;
        if (!ref) { setPlayingSrc((cur) => (cur === src ? "" : cur)); return; }
        void resolveAssetDeliveryUrls(ref.projectId, [ref.assetId])
          .then(([fresh]) => { if (fresh && audioRef.current === audio) start(fresh, true); })
          .catch(() => setPlayingSrc((cur) => (cur === src ? "" : cur)));
      };
      void audio.play().then(() => setPlayingSrc(src)).catch(() => setPlayingSrc((cur) => (cur === src ? "" : cur)));
    };
    setPlayingSrc(src);
    start(src, false);
  }, []);
  const stop = useCallback(() => {
    audioRef.current?.pause();
    setPlayingSrc("");
  }, []);
  useEffect(() => () => audioRef.current?.pause(), []);
  return { playingSrc, play, stop };
}

/**
 * 音色音调区：音色库（目录模型+音名试听）/ 我的音色（项目音频资产→克隆参考）/ AI 生成（TTS 样本→克隆参考）。
 * 只暴露有真实执行面的动作：试听走 /api/v1/audio/tts 或 composer audio，绑定写 CharacterVoiceBinding。
 */
export function StudioVoicePanel({ projectId, nodeId, binding, onBind, backendReady }: {
  projectId: string;
  nodeId: string;
  binding?: CharacterVoiceBinding;
  onBind: (next: CharacterVoiceBinding | undefined) => void;
  backendReady: boolean;
}) {
  const [tab, setTab] = useState<VoiceTab>("library");
  const [audioModels, setAudioModels] = useState<ModelCatalogItem[]>([]);
  const [modelId, setModelId] = useState<string>(binding?.modelId ?? "");
  const [voiceName, setVoiceName] = useState<string>(binding?.voice ?? CHARACTER_VOICE_PRESETS[0]);
  const [sampleText, setSampleText] = useState("你好，我是这个角色。");
  const [assets, setAssets] = useState<AssetDto[]>([]);
  const [busy, setBusy] = useState<"" | "tts" | "gen" | "upload">("");
  const [error, setError] = useState("");
  const [genUrl, setGenUrl] = useState("");
  const [genAssetId, setGenAssetId] = useState("");
  const audition = useAudition();
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    listComposerModels("audio")
      .then((list) => {
        const enabled = list.filter((m) => m.enabled);
        setAudioModels(enabled);
        setModelId((prev) => prev || enabled[0]?.id || "");
      })
      .catch(() => setError("音频模型目录加载失败"));
  }, []);

  const refreshAssets = useCallback(() => {
    if (!backendReady) return;
    listProjectAssets(projectId, "audio").then(setAssets).catch(() => setError("音频资产加载失败"));
  }, [projectId, backendReady]);
  useEffect(() => { if (tab === "mine") refreshAssets(); }, [tab, refreshAssets]);

  /** 克隆能力模型（我的音色/AI 生成绑定的执行模型；metadata.supportsVoiceClone 是目录真实字段）。 */
  const cloneModel = audioModels.find((m) => m.metadata?.supportsVoiceClone === true) ?? audioModels[0];

  async function auditionTts() {
    if (!sampleText.trim() || busy) return;
    setBusy("tts"); setError("");
    try {
      const res = await api<{ audioBase64?: string; format?: string }>("/api/v1/audio/tts", {
        method: "POST",
        body: { text: sampleText.trim(), voice: voiceName, model: modelId || undefined },
      });
      if (!res.audioBase64) throw new Error("合成结果为空");
      audition.play(`data:audio/${res.format || "mpeg"};base64,${res.audioBase64}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "试听失败");
    } finally {
      setBusy("");
    }
  }

  async function generateVoice() {
    if (!sampleText.trim() || !backendReady || busy) return;
    setBusy("gen"); setError(""); setGenUrl(""); setGenAssetId("");
    try {
      const draft: ComposerDraft = {
        schemaVersion: "1", projectId, nodeId, nodeKind: "audio", modality: "audio",
        operation: "generate", prompt: sampleText.trim(), references: [],
        modelId: modelId || undefined,
        parameters: { audio: { voice: voiceName } },
        clientRequestId: `voice_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
      };
      const quote = await quoteComposer(draft);
      const submission = await submitComposer(quote.quoteId, draft);
      const final = await awaitSubmission(submission.submissionId);
      if (final.status !== "succeeded") throw new Error(final.error?.message || "生成失败");
      const assetId = final.result?.assetIds?.[0];
      if (!assetId) throw new Error("未返回音频资产");
      const [url] = await resolveAssetDeliveryUrls(projectId, [assetId]);
      setGenAssetId(assetId);
      setGenUrl(url);
      if (url) audition.play(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "生成失败");
    } finally {
      setBusy("");
    }
  }

  async function uploadVoice(file: File) {
    setBusy("upload"); setError("");
    try {
      await persistCanvasMediaFile(projectId, file, "audio");
      refreshAssets();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "上传失败");
    } finally {
      setBusy("");
    }
  }

  const tabs: { id: VoiceTab; label: string }[] = [
    { id: "library", label: "音色库" },
    { id: "mine", label: "我的音色" },
    { id: "ai", label: "AI 生成" },
  ];

  return (
    <div className="flex flex-col gap-3" data-studio-voice>
      {/* 当前绑定 */}
      <div className="flex items-center justify-between rounded-md border border-line-soft bg-surface-node px-2.5 py-1.5">
        <span className="truncate text-[11px] text-ink-soft">
          当前绑定：{voiceBindingLabel(binding) || "未绑定"}
        </span>
        {binding ? (
          <button type="button" className="text-[11px] text-ink-floor hover:text-ink" onClick={() => onBind(undefined)}>
            解除
          </button>
        ) : null}
      </div>

      <div className="flex gap-1 rounded-lg bg-surface-hover/50 p-0.5" role="tablist" aria-label="音色来源">
        {tabs.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`flex-1 rounded-md px-2 py-1 text-[11px] font-bold transition ${tab === item.id ? "bg-surface-card text-ink shadow-sm" : "text-ink-muted hover:text-ink"}`}>
            {item.label}
          </button>
        ))}
      </div>

      {!backendReady ? (
        <p className="text-[11px] text-ink-floor">离线草稿无项目上下文：音色试听/绑定需项目已保存到云端。</p>
      ) : null}

      {/* 模型选择（音色库/AI 生成共用执行模型） */}
      {tab !== "mine" ? (
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-ink-muted">音频模型</span>
          <Select value={modelId} onValueChange={(v) => setModelId(v || "")}>
            <SelectTrigger className="w-full"><SelectValue placeholder={audioModels.length ? "选择模型" : "无可用音频模型"} /></SelectTrigger>
            <SelectContent>
              {audioModels.map((m) => <SelectItem key={m.id} value={m.id}>{m.displayName}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {tab === "library" ? (
        <div className="flex flex-col gap-2">
          <span className="text-[11px] font-semibold text-ink-muted">音名</span>
          <div className="flex flex-wrap gap-1.5">
            {CHARACTER_VOICE_PRESETS.map((name) => (
              <button key={name} type="button" aria-pressed={voiceName === name}
                onClick={() => setVoiceName(name)}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${voiceName === name ? "border-ink/60 bg-surface-hover text-ink" : "border-line-soft bg-surface-node text-ink-muted hover:text-ink"}`}>
                {name}
              </button>
            ))}
          </div>
          <input className={inputClass} placeholder="或输入自定义音名…" value={voiceName}
            onChange={(e) => setVoiceName(e.target.value)} />
        </div>
      ) : null}

      {tab === "mine" ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-ink-muted">项目音频资产（作克隆参考）</span>
            <Button type="button" variant="outline" size="sm" className="h-6 gap-1 px-2 text-[11px]"
              disabled={!backendReady || busy === "upload"} onClick={() => fileRef.current?.click()}>
              <Upload className="size-3" />{busy === "upload" ? "上传中…" : "上传样本"}
            </Button>
            <input ref={fileRef} type="file" accept="audio/*" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadVoice(f); e.target.value = ""; }} />
          </div>
          {assets.length === 0 ? (
            <p className="rounded-md border border-dashed border-line-soft px-2.5 py-3 text-center text-[11px] text-ink-floor">
              暂无音频资产，先上传一段声音样本
            </p>
          ) : (
            <div className="flex max-h-40 flex-col gap-1 overflow-y-auto">
              {assets.map((asset) => {
                const src = asset.deliveryUrl ? toBrowserAssetUrl(asset.deliveryUrl) : "";
                const playing = audition.playingSrc === src && Boolean(src);
                return (
                  <div key={asset.assetId} className="flex items-center gap-2 rounded-md border border-line-soft bg-surface-node px-2 py-1.5">
                    <button type="button" aria-label={`试听 ${asset.name}`} disabled={!src}
                      onClick={() => (playing ? audition.stop() : audition.play(src))}
                      className="grid size-6 shrink-0 place-items-center rounded-md border border-line-soft text-ink-muted hover:text-ink disabled:opacity-40">
                      {playing ? <Square className="size-3" /> : <Play className="size-3" />}
                    </button>
                    <span className="min-w-0 flex-1 truncate text-[11px] text-ink-soft">{asset.name}</span>
                    <button type="button" className="shrink-0 text-[11px] font-semibold text-ink-muted hover:text-ink"
                      onClick={() => onBind({ modelId: cloneModel?.id, referenceAssetId: asset.assetId })}>
                      绑定
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {tab !== "mine" ? (
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-ink-muted">{tab === "ai" ? "生成文案" : "试听文案"}</span>
          <textarea className={`${inputClass} min-h-[48px] resize-y`} value={sampleText}
            onChange={(e) => setSampleText(e.target.value)} placeholder="输入试听/生成台词…" />
        </div>
      ) : null}

      {error ? <p role="alert" className="text-[11px] text-red-300">{error}</p> : null}

      {tab === "library" ? (
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" className="h-7 text-[11px]"
            disabled={!backendReady || busy !== "" || !modelId} onClick={() => void auditionTts()}>
            {busy === "tts" ? "合成中…" : "试听"}
          </Button>
          <Button type="button" size="sm" className="h-7 text-[11px]"
            disabled={!modelId || !voiceName.trim()}
            onClick={() => onBind({ modelId, voice: voiceName.trim() })}>
            绑定此音色
          </Button>
        </div>
      ) : null}

      {tab === "ai" ? (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" className="h-7 text-[11px]"
              disabled={!backendReady || busy !== "" || !modelId || !sampleText.trim()} onClick={() => void generateVoice()}>
              {busy === "gen" ? "生成中…" : "生成音色样本"}
            </Button>
            {genAssetId ? (
              <Button type="button" size="sm" className="h-7 text-[11px]"
                onClick={() => onBind({ modelId: cloneModel?.id ?? modelId, voice: voiceName, referenceAssetId: genAssetId })}>
                绑定此样本
              </Button>
            ) : null}
          </div>
          {genUrl ? <DeliveryAudio src={genUrl} assetId={genAssetId || undefined} projectId={projectId} controls className="h-8 w-full" /> : null}
        </div>
      ) : null}
    </div>
  );
}
