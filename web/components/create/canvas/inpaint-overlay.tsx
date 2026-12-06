"use client";

import { Brush, Eraser, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { resolveImageSrcs } from "./workflow-node-media-preview";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";

/**
 * 局部重绘涂抹弹层：
 * - 原图上笔刷涂抹（红色半透明预览），笔迹可撤销/清空
 * - 「生成重绘」：合成与原图同尺寸的 alpha mask PNG（透明区=编辑处）→
 *   上传项目资产 → dispatch zhiying:canvas-inpaint（workspace headless 提交
 *   edits：image=原图资产 + mask；结果替换当前节点，与变体同链路）
 */

type Stroke = { points: { x: number; y: number }[]; size: number };

export function InpaintOverlay({ node, onClose }: { node: WorkflowNode; onClose: () => void }) {
  const srcs = resolveImageSrcs(node);
  const imageSrc = srcs[0] ?? null;
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [brushSize, setBrushSize] = useState(36);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drawingRef = useRef(false);
  const [displaySize, setDisplaySize] = useState<{ w: number; h: number } | null>(null);

  // 图片就绪后记录显示尺寸（contain 适配后的盒尺寸）
  const onImageLoad = useCallback(() => {
    const img = imgRef.current;
    const wrap = img?.parentElement;
    if (!img || !wrap) return;
    const scale = Math.min(wrap.clientWidth / img.naturalWidth, wrap.clientHeight / img.naturalHeight, 1);
    setDisplaySize({ w: Math.round(img.naturalWidth * scale), h: Math.round(img.naturalHeight * scale) });
  }, []);

  // 重绘所有笔迹（红色半透明预览层）
  const repaint = useCallback((next: Stroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(239, 68, 68, 0.55)";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const stroke of next) {
      ctx.lineWidth = stroke.size;
      ctx.beginPath();
      stroke.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      if (stroke.points.length === 1) {
        ctx.arc(stroke.points[0].x, stroke.points[0].y, stroke.size / 2, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(239, 68, 68, 0.55)";
        ctx.fill();
      } else {
        ctx.stroke();
      }
    }
  }, []);

  useEffect(() => { repaint(strokes); }, [repaint, strokes, displaySize]);

  const canvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (busy) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    const p = canvasPoint(event);
    setStrokes((current) => [...current, { points: [p], size: brushSize }]);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const p = canvasPoint(event);
    setStrokes((current) => {
      if (!current.length) return current;
      const next = [...current];
      next[next.length - 1] = { ...next[next.length - 1], points: [...next[next.length - 1].points, p] };
      return next;
    });
  };
  const onPointerUp = () => { drawingRef.current = false; };

  // mask 合成：原图自然尺寸 offscreen，全黑不透明（=保留），笔迹 destination-out（=编辑区）
  const buildMaskBlob = useCallback(async (): Promise<Blob | null> => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !displaySize) return null;
    const out = document.createElement("canvas");
    out.width = img.naturalWidth;
    out.height = img.naturalHeight;
    const ctx = out.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, out.width, out.height);
    const scale = img.naturalWidth / displaySize.w;
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "#000";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const stroke of strokes) {
      ctx.lineWidth = stroke.size * scale;
      ctx.beginPath();
      stroke.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x * scale, p.y * scale) : ctx.lineTo(p.x * scale, p.y * scale)));
      if (stroke.points.length === 1) {
        ctx.arc(stroke.points[0].x * scale, stroke.points[0].y * scale, (stroke.size * scale) / 2, 0, Math.PI * 2);
        ctx.fillStyle = "#000";
        ctx.fill();
      } else {
        ctx.stroke();
      }
    }
    return await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/png"));
  }, [displaySize, strokes]);

  const sourceAssetId = node.content?.kind === "image" ? node.content.assetIds?.[0] : undefined;

  // 交 maskBlob 给 workspace 监听（zhiying:canvas-inpaint）完成上传+提交；
  // 弹层只负责涂抹与合成，不依赖 projectId。
  const submit = async () => {
    setError(null);
    if (!sourceAssetId) { setError("该节点缺少源图资产。"); return; }
    if (!strokes.length) { setError("请先在图上涂抹要重绘的区域。"); return; }
    if (!prompt.trim()) { setError("请描述涂抹区域要变成什么。"); return; }
    setBusy(true);
    const maskBlob = await buildMaskBlob();
    if (!maskBlob) { setError("mask 合成失败，请重试。"); setBusy(false); return; }
    window.dispatchEvent(new CustomEvent("zhiying:canvas-inpaint", {
      detail: { nodeId: node.id, prompt: prompt.trim(), sourceAssetId, maskBlob },
    }));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent showCloseButton={false} onWheel={(event) => event.stopPropagation()} className="flex h-[min(92dvh,860px)] w-[min(96vw,1200px)] max-w-none sm:max-w-none flex-col gap-0 overflow-hidden rounded-2xl border-line-strong bg-surface-deep p-0">
        <DialogTitle className="sr-only">局部重绘 · {node.title}</DialogTitle>
        {/* 头部 */}
        <div className="flex shrink-0 items-center justify-between border-b border-line-soft px-4 py-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">局部重绘</div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-ink-muted">
              <Brush className="size-3.5" />
              <input type="range" min={12} max={96} step={4} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} className="h-1 w-28 accent-accent-danger" aria-label="笔刷大小" />
              <span className="w-8 tabular-nums">{brushSize}</span>
            </label>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="撤销一笔" disabled={!strokes.length || busy} onClick={() => setStrokes((c) => c.slice(0, -1))}><Undo2 className="size-4" /></Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="清空涂抹" disabled={!strokes.length || busy} onClick={() => setStrokes([])}><Eraser className="size-4" /></Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="关闭" disabled={busy} onClick={onClose}><X className="size-4" /></Button>
          </div>
        </div>
        {/* 涂抹区 */}
        <div className="relative grid min-h-0 flex-1 place-items-center overflow-hidden p-4">
          {imageSrc && displaySize ? (
            <div className="relative" style={{ width: displaySize.w, height: displaySize.h }}>
              <DeliveryImage ref={imgRef} src={imageSrc} assetId={sourceAssetId} alt={node.title} className="pointer-events-none absolute inset-0 size-full select-none rounded-lg object-contain" onLoad={onImageLoad} draggable={false} />
              <canvas
                ref={canvasRef}
                width={displaySize.w}
                height={displaySize.h}
                className="absolute inset-0 cursor-crosshair rounded-lg touch-none"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerLeave={onPointerUp}
              />
            </div>
          ) : imageSrc ? (
            // 首帧：测量自然尺寸
            <DeliveryImage ref={imgRef} src={imageSrc} assetId={sourceAssetId} alt="" className="max-h-full max-w-full rounded-lg object-contain" onLoad={onImageLoad} />
          ) : (
            <p className="text-sm text-ink-floor">该节点没有可重绘的图片。</p>
          )}
        </div>
        {/* 底部：prompt + 生成 */}
        <div className="flex shrink-0 items-center gap-2 border-t border-line-soft px-4 py-3">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing && !busy) void submit(); }}
            placeholder="涂抹区域要变成什么？例如：把外套改成深红色"
            className="h-9 min-w-0 flex-1 rounded-lg bg-surface-input px-3 text-sm text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1"
            aria-label="重绘提示词"
            disabled={busy}
          />
          <Button type="button" className="gap-1.5" disabled={busy || !strokes.length || !prompt.trim()} onClick={() => void submit()}>
            <Brush className="size-4" />
            生成重绘
          </Button>
        </div>
        {error ? <p role="alert" className="px-4 pb-2 text-xs text-accent-danger">{error}</p> : null}
      </DialogContent>
    </Dialog>
  );
}
