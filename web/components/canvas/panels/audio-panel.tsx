"use client";

import { useState } from "react";
import type { WorkflowNode, NodeContent } from "@/lib/zhiying/workflow-model";
import { api } from "@/lib/auth/auth-client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export interface AudioPanelProps {
  node: WorkflowNode;
  onContentChange: (content: NodeContent) => void;
}

const VOICES = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"] as const;

const inputClass =
  "w-full bg-surface-node border border-line-soft rounded-md text-xs text-ink-soft focus:border-line-strong outline-none";

export function AudioPanel({ node, onContentChange }: AudioPanelProps) {
  const audioContent =
    node.content?.kind === "audio" ? node.content : undefined;

  const [text, setText] = useState(audioContent?.text ?? "");
  const [voice, setVoice] = useState<string>(audioContent?.voice ?? VOICES[0]);
  const [speed, setSpeed] = useState(1.0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSynthesize() {
    if (!text.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api<{
        audioBase64: string;
        format: string;
        model: string;
        voice: string;
      }>("/api/v1/audio/tts", {
        method: "POST",
        body: { text, voice, speed },
      });
      if (!result.audioBase64) throw new Error("合成结果为空，请稍后重试。");
      onContentChange({
        kind: "audio",
        base64: result.audioBase64,
        format: result.format,
        text,
        voice,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "语音合成失败，请稍后重试。");
    } finally {
      setLoading(false);
    }
  }

  const audioSrc =
    audioContent?.base64 && audioContent?.format
      ? `data:audio/${audioContent.format};base64,${audioContent.base64}`
      : null;

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* audio player / placeholder */}
      {audioSrc ? (
        <audio
          key={audioSrc}
          src={audioSrc}
          controls
          className="w-full rounded-md border border-line-soft bg-surface-deep"
        />
      ) : (
        <div className="flex h-20 items-center justify-center rounded-lg border border-dashed border-line-soft bg-surface-deep text-xs text-ink-floor">
          合成或上传音频后在此播放
        </div>
      )}

      {/* text input */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-semibold text-ink-muted">合成文本</label>
        <textarea
          className={`${inputClass} min-h-[96px] resize-y px-2.5 py-2`}
          placeholder="输入需要合成语音的文本…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>

      {/* voice + speed */}
      <div className="flex gap-2">
        <div className="flex flex-1 flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-ink-muted">音色</label>
          <Select value={voice} onValueChange={(next) => { if (next) setVoice(next); }}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {VOICES.map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-1 flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-ink-muted">
            语速 · {speed.toFixed(1)}x
          </label>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="mt-2 h-1 w-full cursor-pointer appearance-none rounded-full bg-surface-hover accent-accent-info"
          />
        </div>
      </div>

      {error ? (
        <Alert variant="destructive" className="rounded-md border-red-900/60 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-300">
          {error}
        </Alert>
      ) : null}

      {/* action */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          className="h-auto rounded-md px-3 py-1.5 text-xs font-bold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          onClick={handleSynthesize}
          disabled={loading || !text.trim()}
        >
          {loading ? "合成中…" : "合成语音"}
        </Button>
      </div>
    </div>
  );
}
