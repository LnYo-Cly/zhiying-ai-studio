"use client";

/**
 * 调色叶子：亮度/对比/饱和/色相滑杆 + 复位。
 * 预览与输出共用 applyColorgrade 像素算法（预览降采样，提交全分辨率），
 * 提交产物经 zhiying:colorgrade-commit 写入 data.outputUrl + preview.assets——
 * 下游/导出拿到的就是真实调色图，不是 CSS 预览。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Palette, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import { readColorgradeData } from "./image-view-node-data";
import { COLORGRADE_DEFAULTS, isNeutralColorgrade, normalizeColorgradeParams, type ColorgradeParams } from "./image-transform";
import { loadImage, renderColorgradeBlob, renderColorgradedCanvas } from "./image-transform-render";

const SLIDERS: { key: keyof ColorgradeParams; label: string; min: number; max: number }[] = [
  { key: "brightness", label: "亮度", min: -100, max: 100 },
  { key: "contrast", label: "对比", min: -100, max: 100 },
  { key: "saturation", label: "饱和", min: -100, max: 100 },
  { key: "hue", label: "色相", min: -180, max: 180 },
];

const PREVIEW_MAX_DIM = 560;

export function ColorgradeNodeLeaf({ node }: WorkflowNodeLeafProps) {
  const { sourceUrl, params: savedParams, outputUrl } = readColorgradeData(node);
  const [params, setParams] = useState<ColorgradeParams>(savedParams);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [renderError, setRenderError] = useState(false);
  const [committedKey, setCommittedKey] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveRef = useRef({ params, image, sourceUrl, committedKey });
  liveRef.current = { params, image, sourceUrl, committedKey };

  // data 回冲（刷新恢复/外部写入）→ 同步滑杆。
  useEffect(() => { setParams(savedParams); }, [savedParams.brightness, savedParams.contrast, savedParams.saturation, savedParams.hue]);

  useEffect(() => {
    setImage(null);
    setRenderError(false);
    if (!sourceUrl) return;
    let alive = true;
    loadImage(sourceUrl)
      .then((img) => { if (alive) setImage(img); })
      .catch(() => { if (alive) setRenderError(true); });
    return () => { alive = false; };
  }, [sourceUrl]);

  // 预览渲染：与提交同一像素算法，降采样提速；canvas 不可用时如实报错。
  useEffect(() => {
    if (!image || !canvasRef.current) return;
    const timer = window.setTimeout(() => {
      try {
        const graded = renderColorgradedCanvas(image, params, PREVIEW_MAX_DIM);
        const target = canvasRef.current;
        if (!target) return;
        target.width = graded.width;
        target.height = graded.height;
        target.getContext("2d")?.drawImage(graded, 0, 0);
      } catch {
        setRenderError(true);
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [image, params]);

  const commit = useCallback((next: ColorgradeParams) => {
    const { image: img, sourceUrl: url } = liveRef.current;
    if (!img || !url) return;
    const key = `${url}|${next.brightness}|${next.contrast}|${next.saturation}|${next.hue}`;
    if (key === liveRef.current.committedKey) return;
    liveRef.current.committedKey = key;
    setCommittedKey(key);
    window.dispatchEvent(new CustomEvent("zhiying:view-node-patch", { detail: { nodeId: node.id, patch: { params: next } } }));
    void renderColorgradeBlob(img, next)
      .then((blob) => window.dispatchEvent(new CustomEvent("zhiying:colorgrade-commit", { detail: { nodeId: node.id, params: next, blob } })))
      .catch(() => setRenderError(true));
  }, [node.id]);

  // 滑杆停手 700ms 自动提交：保证下游最终拿到的是当前参数的真实调色图。
  // 已有 outputUrl 且参数==已提交参数时不再重复渲染上传（挂载/刷新不空跑）。
  useEffect(() => {
    if (!image) return;
    const dirty = !outputUrl
      || params.brightness !== savedParams.brightness
      || params.contrast !== savedParams.contrast
      || params.saturation !== savedParams.saturation
      || params.hue !== savedParams.hue;
    if (!dirty) return;
    const timer = window.setTimeout(() => commit(liveRef.current.params), 700);
    return () => window.clearTimeout(timer);
  }, [image, params, commit, outputUrl, savedParams]);

  const setParam = (key: keyof ColorgradeParams, value: number) => {
    setParams((current) => normalizeColorgradeParams({ ...current, [key]: value }));
  };
  const reset = () => setParams(COLORGRADE_DEFAULTS);

  if (!sourceUrl) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-2.5 bg-transparent px-4 py-3" data-colorgrade-empty>
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-line-soft/70 bg-surface-hover/40 text-ink-floor"><Palette className="size-5" strokeWidth={1.6} aria-hidden /></span>
        <p className="text-center text-xs leading-5 text-ink-muted">连接一张图片后调色</p>
      </div>
    );
  }

  return (
    <div className="flex size-full flex-col bg-surface-deep" data-colorgrade-leaf>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {renderError ? (
          <p className="grid size-full place-items-center px-3 text-center text-[11px] text-ink-floor" data-colorgrade-error>调色渲染不可用（图片加载失败或环境不支持）</p>
        ) : (
          <canvas ref={canvasRef} className="size-full object-contain" data-colorgrade-preview />
        )}
        {outputUrl ? (
          <span data-colorgrade-output-badge className="absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm" title="下游引用此调色结果">
            已输出调色图
          </span>
        ) : null}
      </div>
      <div className="shrink-0 space-y-0.5 border-t border-line-soft bg-surface-node px-2 py-1.5" onPointerDown={(event) => event.stopPropagation()}>
        {SLIDERS.map((slider) => (
          <label key={slider.key} className="flex h-5 items-center gap-1.5">
            <span className="w-7 shrink-0 text-[11px] text-ink-muted">{slider.label}</span>
            <input
              type="range"
              min={slider.min}
              max={slider.max}
              step={1}
              value={params[slider.key]}
              aria-label={slider.label}
              className="h-1 min-w-0 flex-1 cursor-pointer accent-canvas-emphasis"
              onChange={(event) => setParam(slider.key, Number(event.target.value))}
            />
            <span className="w-8 shrink-0 text-right text-[11px] tabular-nums text-ink-floor">{params[slider.key]}</span>
          </label>
        ))}
        <div className="flex items-center justify-between pt-0.5">
          <span className="text-[11px] text-ink-floor">{isNeutralColorgrade(params) ? "原图参数" : "已调整"}</span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-5 gap-1 px-1.5 text-[11px] font-semibold text-ink-muted"
            disabled={isNeutralColorgrade(params)}
            onClick={reset}
          >
            <RotateCcw className="size-2.5" />
            复位
          </Button>
        </div>
      </div>
    </div>
  );
}
