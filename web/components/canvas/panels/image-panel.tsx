"use client";

import { useRef, useState } from "react";
import type { WorkflowNode, NodeContent } from "@/lib/zhiying/workflow-model";
import { api } from "@/lib/auth/auth-client";
import { MentionInput, type MentionItem, type NodeRef } from "@/components/canvas/mention-input";

export interface ImagePanelProps {
  node: WorkflowNode;
  onContentChange: (content: NodeContent) => void;
  mentionItems?: MentionItem[];
}

const IMAGE_MODELS = [
  { value: "gpt-image-2-pro", label: "GPT Image 2 Pro" },
  { value: "grok-4.2-image", label: "Grok 4.2 Image" },
  { value: "gemini-3-pro-image", label: "Gemini 3 Pro Image" },
] as const;

const IMAGE_SIZES = ["1024x1024", "768x768", "1024x1792", "1792x1024"] as const;

type ToolbarKey = "panorama" | "multi-angle" | "grid" | "regenerate";

const TOOLBAR_ACTIONS: ReadonlyArray<{ key: ToolbarKey; label: string; busyLabel: string }> = [
  { key: "panorama", label: "全景扩展", busyLabel: "处理中…" },
  { key: "multi-angle", label: "多角度", busyLabel: "处理中…" },
  { key: "grid", label: "多宫格", busyLabel: "处理中…" },
  { key: "regenerate", label: "重新生成", busyLabel: "处理中…" },
];

const inputClass =
  "w-full bg-[#202225] border border-[#303237] rounded-md text-xs text-[#e0e1e4] focus:border-[#565b64] outline-none";

export function ImagePanel({ node, onContentChange, mentionItems }: ImagePanelProps) {
  const imageContent =
    node.content?.kind === "image" ? node.content : undefined;

  const [prompt, setPrompt] = useState(imageContent?.prompt ?? "");
  const [refs, setRefs] = useState<NodeRef[]>([]);
  const [model, setModel] = useState<string>(
    imageContent?.model ?? IMAGE_MODELS[0].value,
  );
  const [size, setSize] = useState<string>(IMAGE_SIZES[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toolbarBusy, setToolbarBusy] = useState<ToolbarKey | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const previewSrc = imageContent?.url ?? imageContent?.base64;

  async function handleGenerate() {
    if (!prompt.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ images: Array<{ url: string }>; model: string }>(
        "/api/v1/generation/images",
        { method: "POST", body: { model, prompt, size } },
      );
      const url = result.images?.[0]?.url;
      if (!url) throw new Error("生成结果为空，请稍后重试。");
      onContentChange({ kind: "image", url, prompt, model });
    } catch (err) {
      setError(err instanceof Error ? err.message : "图片生成失败，请稍后重试。");
    } finally {
      setLoading(false);
    }
  }

  function handleUploadClick() {
    fileInputRef.current?.click();
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUri = typeof reader.result === "string" ? reader.result : "";
      if (dataUri) {
        onContentChange({ kind: "image", base64: dataUri, prompt, model });
      }
    };
    reader.onerror = () => setError("图片读取失败，请重试。");
    reader.readAsDataURL(file);
    // allow re-uploading the same file
    e.target.value = "";
  }

  /** The current image reference (url preferred, fallback to base64) sent to edit endpoints. */
  function currentImageRef(): string | null {
    if (!previewSrc) return null;
    return imageContent?.url ?? imageContent?.base64 ?? previewSrc;
  }

  async function runEdit(action: ToolbarKey, editPrompt: string) {
    const image = currentImageRef();
    if (!image || toolbarBusy) return;
    setToolbarBusy(action);
    setError(null);
    try {
      const result = await api<{ images: Array<{ url: string }>; model: string }>(
        "/api/v1/generation/images/edit",
        { method: "POST", body: { model: "gemini-2.5-flash-image-preview", prompt: editPrompt, image } },
      );
      const url = result.images?.[0]?.url;
      if (!url) throw new Error("编辑结果为空，请稍后重试。");
      onContentChange({ kind: "image", url, prompt, model });
    } catch (err) {
      setError(err instanceof Error ? err.message : "图片处理失败，请稍后重试。");
    } finally {
      setToolbarBusy(null);
    }
  }

  async function handleToolbarAction(action: ToolbarKey) {
    switch (action) {
      case "panorama":
        await runEdit(action, "扩展画面边界，保持原有风格和构图，自然延伸场景");
        break;
      case "multi-angle":
        await runEdit(action, "基于这张图片，从不同角度重新呈现同一场景和角色");
        break;
      case "grid": {
        // Generate 4 variants via generate endpoint; log all, store first as primary.
        if (toolbarBusy) return;
        setToolbarBusy(action);
        setError(null);
        try {
          const basePrompt = prompt || imageContent?.prompt || "场景变体";
          const results = await Promise.all(
            [1, 2, 3, 4].map((i) =>
              api<{ images: Array<{ url: string }> }>(
                "/api/v1/generation/images",
                { method: "POST", body: { model, prompt: `${basePrompt} 变体${i}/4`, size } },
              ).catch(() => null),
            ),
          );
          const urls = results
            .flatMap((r) => r?.images ?? [])
            .map((img) => img.url)
            .filter(Boolean);
          console.log("[多宫格] 生成结果 URLs:", urls);
          if (urls.length === 0) throw new Error("多宫格生成全部失败，请稍后重试。");
          onContentChange({ kind: "image", url: urls[0], prompt, model });
        } catch (err) {
          setError(err instanceof Error ? err.message : "多宫格生成失败，请稍后重试。");
        } finally {
          setToolbarBusy(null);
        }
        break;
      }
      case "regenerate":
        // Use the current prompt to generate again.
        if (!prompt.trim() || toolbarBusy) return;
        setToolbarBusy(action);
        setError(null);
        try {
          const result = await api<{ images: Array<{ url: string }>; model: string }>(
            "/api/v1/generation/images",
            { method: "POST", body: { model, prompt, size } },
          );
          const url = result.images?.[0]?.url;
          if (!url) throw new Error("生成结果为空，请稍后重试。");
          onContentChange({ kind: "image", url, prompt, model });
        } catch (err) {
          setError(err instanceof Error ? err.message : "图片生成失败，请稍后重试。");
        } finally {
          setToolbarBusy(null);
        }
        break;
    }
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* preview / placeholder */}
      {previewSrc ? (
        <div className="rounded-lg border border-[#303237] bg-[#191b1e]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewSrc}
            alt={prompt || "生成的图片"}
            className="max-h-64 w-full rounded-lg object-contain"
          />
        </div>
      ) : (
        <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-[#303237] bg-[#191b1e] text-xs text-[#6b7079]">
          上传或生成图片后在此预览
        </div>
      )}

      {/* image toolbar */}
      {previewSrc ? (
        <div className="flex flex-wrap gap-2">
          {TOOLBAR_ACTIONS.map((action) => {
            const busy = toolbarBusy === action.key;
            const anyBusy = Boolean(toolbarBusy);
            return (
              <button
                key={action.key}
                type="button"
                className="rounded-md border border-[#35383e] px-2.5 py-1 text-[11px] text-[#858a93] transition hover:bg-[#2a2c30] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                onClick={() => handleToolbarAction(action.key)}
                disabled={busy || anyBusy || loading}
              >
                {busy ? action.busyLabel : action.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* prompt */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-semibold text-[#9ca0a8]">提示词</label>
        <MentionInput
          value={prompt}
          onChange={(text, newRefs) => { setPrompt(text); setRefs(newRefs); }}
          items={mentionItems ?? []}
          refs={refs}
          placeholder="描述你想生成的画面… 输入 @ 引用画布节点"
        />
      </div>

      {/* model + size */}
      <div className="flex gap-2">
        <div className="flex flex-1 flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-[#9ca0a8]">模型</label>
          <select
            className={`${inputClass} px-2.5 py-1.5`}
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            {IMAGE_MODELS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-1 flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-[#9ca0a8]">尺寸</label>
          <select
            className={`${inputClass} px-2.5 py-1.5`}
            value={size}
            onChange={(e) => setSize(e.target.value)}
          >
            {IMAGE_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-red-900/60 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-300">
          {error}
        </div>
      ) : null}

      {/* actions */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="rounded-md bg-[#f1f1f2] px-3 py-1.5 text-xs font-bold text-[#18191b] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
          onClick={handleGenerate}
          disabled={loading || !prompt.trim()}
        >
          {loading ? "生成中…" : "生成图片"}
        </button>
        <button
          type="button"
          className="rounded-md border border-[#35383e] px-3 py-1.5 text-xs text-[#858a93] transition hover:bg-[#2a2c30] hover:text-white"
          onClick={handleUploadClick}
          disabled={loading}
        >
          上传本地图片
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>
    </div>
  );
}
