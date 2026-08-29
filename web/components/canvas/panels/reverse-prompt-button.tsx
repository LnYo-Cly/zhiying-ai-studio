"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { api } from "@/lib/auth/auth-client";

/** 反推提示词按钮（P-backlog，可灵 Reverse Prompt 同款）：媒体 URL → 多模态 LLM → prompt。 */
export function ReversePromptButton({ mediaUrl, kind, onResult }: {
  mediaUrl?: string;
  kind: "image" | "video";
  onResult: (prompt: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    if (!mediaUrl || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ prompt?: unknown }>("/api/v1/composer/reverse-prompt", {
        method: "POST",
        body: { url: mediaUrl, kind },
      });
      if (typeof result.prompt === "string" && result.prompt.trim()) {
        onResult(result.prompt.trim());
      } else {
        setError("模型未返回描述");
      }
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : "反推失败");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-0.5">
      <button
        type="button"
        className="inline-flex items-center gap-1 self-start rounded-md border border-line px-2 py-1 text-[11px] text-ink-muted transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        disabled={busy || !mediaUrl}
        onClick={() => void run()}
        data-reverse-prompt={kind}
        title="用多模态模型反推此画面的 AI 绘画提示词（免费模型）"
      >
        <Sparkles className="size-3" />{busy ? "反推中…" : "反推提示词"}
      </button>
      {error ? <span className="text-[10px] text-accent-danger">{error}</span> : null}
    </div>
  );
}
