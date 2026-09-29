"use client";

import { useEffect, useRef, useState } from "react";
import type { WorkflowNode, NodeContent } from "@/lib/zhiying/workflow-model";
import { api } from "@/lib/auth/auth-client";
import { ReversePromptButton } from "./reverse-prompt-button";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { MentionInput, type MentionItem, type NodeRef } from "@/components/canvas/mention-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";

export interface ImagePanelProps {
  node: WorkflowNode;
  projectId?: string;
  onContentChange: (content: NodeContent) => void;
  mentionItems?: MentionItem[];
}

const IMAGE_SIZES = ["1024x1024", "768x768", "1024x1792", "1792x1024"] as const;

type ToolbarKey = "panorama" | "multi-angle" | "grid" | "regenerate";

const TOOLBAR_ACTIONS: ReadonlyArray<{ key: ToolbarKey; label: string; busyLabel: string }> = [
  { key: "panorama", label: "全景扩展", busyLabel: "处理中…" },
  { key: "multi-angle", label: "多角度", busyLabel: "处理中…" },
  { key: "grid", label: "多宫格", busyLabel: "处理中…" },
  { key: "regenerate", label: "重新生成", busyLabel: "处理中…" },
];

export function ImagePanel({ node, projectId, onContentChange, mentionItems }: ImagePanelProps) {
  const imageContent =
    node.content?.kind === "image" ? node.content : undefined;

  const [prompt, setPrompt] = useState(imageContent?.prompt ?? "");
  const [refs, setRefs] = useState<NodeRef[]>([]);
  const [models, setModels] = useState<ModelCatalogItem[]>([]);
  const [model, setModel] = useState<string>(imageContent?.model ?? "");
  const [size, setSize] = useState<string>(IMAGE_SIZES[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toolbarBusy, setToolbarBusy] = useState<ToolbarKey | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 模型来自后台目录（启用的 image 模型），不在前端硬编码，避免选到已下线模型。
  useEffect(() => {
    let cancelled = false;
    void listComposerModels("image")
      .then((catalog) => {
        if (cancelled) return;
        setModels(catalog);
        setModel((current) => (current && catalog.some((item) => item.id === current) ? current : catalog[0]?.id ?? ""));
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const activeModel = models.find((item) => item.id === model);
  const ignoresSize = activeModel?.metadata?.ignoresAspectRatio === true;

  const previewSrc = imageContent?.url ?? imageContent?.base64;

  async function handleGenerate() {
    if (!prompt.trim() || loading || !model) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ images: Array<{ url: string }>; model: string }>(
        "/api/v1/generation/images",
        { method: "POST", body: { model, prompt, size: ignoresSize ? undefined : size, projectId } },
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
        { method: "POST", body: { model, prompt: editPrompt, image, projectId } },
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
                { method: "POST", body: { model, prompt: `${basePrompt} 变体${i}/4`, size: ignoresSize ? undefined : size, projectId } },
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
            { method: "POST", body: { model, prompt, size: ignoresSize ? undefined : size, projectId } },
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
        <div className="rounded-xl bg-surface-deep p-1.5 ring-1 ring-line">
          <DeliveryImage
            src={previewSrc}
            assetId={imageContent?.assetIds?.[0]}
            projectId={projectId}
            alt={prompt || "生成的图片"}
            className="max-h-64 w-full rounded-[10px] object-contain"
          />
        </div>
      ) : (
        <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-line-soft bg-surface-deep text-xs text-ink-floor">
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
              <Button
                key={action.key}
                type="button"
                variant="outline" className="h-auto rounded-md border-line px-2.5 py-1 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
                onClick={() => handleToolbarAction(action.key)}
                disabled={busy || anyBusy || loading}
              >
                {busy ? action.busyLabel : action.label}
              </Button>
            );
          })}
        </div>
      ) : null}

      {/* prompt */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-semibold text-ink-muted">提示词</label>
        <MentionInput
          value={prompt}
          onChange={(text, newRefs) => { setPrompt(text); setRefs(newRefs); }}
          items={mentionItems ?? []}
          refs={refs}
          placeholder="描述你想生成的画面… 输入 @ 引用画布节点"
        />{currentImageRef() && !currentImageRef()!.startsWith("data:") ? <ReversePromptButton mediaUrl={currentImageRef()!} kind="image" onResult={setPrompt} /> : null}
      </div>

      {/* model + size */}
      <div className="flex gap-2">
        <div className="flex flex-1 flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-ink-muted">模型</label>
          <Select value={model} onValueChange={(next) => { if (next) setModel(next); }} disabled={!models.length}>
            <SelectTrigger className="w-full"><SelectValue placeholder="暂无可用图片模型" /></SelectTrigger>
            <SelectContent>
              {models.map((item) => <SelectItem key={item.id} value={item.id}>{item.displayName || item.id}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-1 flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-ink-muted">
            尺寸{ignoresSize ? <span className="ml-1 font-normal text-ink-floor">该模型不支持</span> : null}
          </label>
          <Select value={size} onValueChange={(v) => { if (v) setSize(v); }} disabled={ignoresSize}>
            <SelectTrigger className="w-full" title={ignoresSize ? "当前模型忽略尺寸参数，输出由模型决定" : undefined}><SelectValue /></SelectTrigger>
            <SelectContent>
              {IMAGE_SIZES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive" className="rounded-md border-red-900/60 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-300">
          {error}
        </Alert>
      ) : null}

      {/* actions */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          className="h-auto rounded-md px-3 py-1.5 text-xs font-bold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          onClick={handleGenerate}
          disabled={loading || !prompt.trim()}
        >
          {loading ? "生成中…" : "生成图片"}
        </Button>
        <Button
          type="button"
          variant="outline" className="h-auto rounded-md border-line px-3 py-1.5 text-xs text-ink-muted hover:bg-surface-hover hover:text-ink"
          onClick={handleUploadClick}
          disabled={loading}
        >
          上传本地图片
        </Button>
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
