"use client";

/**
 * 全景查看器叶子：消费入边物化的上游图片（data.sourceUrls[0]），
 * 球面/柱面投影 + 视角拖动 + 截图回写（截图=当前视口对应的源图像素，
 * 经 zhiying:panorama-capture 落派生 image 节点）。
 * 视角/投影经 zhiying:view-node-patch 持久化进 content.data。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Mountain, RotateCcw } from "lucide-react";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import { readPanoramaData } from "./image-view-node-data";
import {
  PANORAMA_DEFAULT_VIEW,
  panoramaDragDelta,
  panoramaTrackOffset,
  type PanoramaProjection,
  type PanoramaView,
} from "./image-transform";
import { renderPanoramaCaptureBlob } from "./image-transform-render";

const btnClass = "grid size-6 place-items-center rounded-md bg-black/55 text-white/85 transition hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:opacity-40";

export function PanoramaNodeLeaf({ node, onMediaDimensions }: WorkflowNodeLeafProps) {
  const { sourceUrl, projection: dataProjection, view: savedView } = readPanoramaData(node);
  const [view, setView] = useState<PanoramaView>(savedView);
  const [projection, setProjection] = useState<PanoramaProjection>(dataProjection);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [aspect, setAspect] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const liveRef = useRef({ view, projection, aspect, viewport });
  liveRef.current = { view, projection, aspect, viewport };

  // 上游 data 变更（含刷新恢复）→ 同步回本地态；拖拽期间不回冲。
  useEffect(() => {
    if (dragRef.current) return;
    setView(savedView);
    setProjection(dataProjection);
  }, [savedView.yaw, savedView.pitch, savedView.zoom, dataProjection]);

  useEffect(() => { setAspect(0); setLoadError(false); }, [sourceUrl]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setViewport((current) => (current.w === rect.width && current.h === rect.height ? current : { w: rect.width, h: rect.height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [sourceUrl]);

  const patch = useCallback((next: Partial<{ view: PanoramaView; projection: PanoramaProjection }>) => {
    window.dispatchEvent(new CustomEvent("zhiying:view-node-patch", { detail: { nodeId: node.id, patch: next } }));
  }, [node.id]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    dragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const { view: current, projection: proj, aspect: imgAspect, viewport: vp } = liveRef.current;
    if (!imgAspect || vp.h <= 0) return;
    const next = panoramaDragDelta(current, event.clientX - drag.x, event.clientY - drag.y, imgAspect, vp.h, proj);
    drag.x = event.clientX;
    drag.y = event.clientY;
    setView(next);
  };
  const endDrag = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    patch({ view: liveRef.current.view });
  };

  const switchProjection = (next: PanoramaProjection) => {
    if (next === projection) return;
    const fixed = next === "cylindrical" ? { ...view, pitch: 0 } : view;
    setProjection(next);
    setView(fixed);
    patch({ projection: next, view: fixed });
  };

  const reset = () => {
    setView(PANORAMA_DEFAULT_VIEW);
    patch({ view: PANORAMA_DEFAULT_VIEW });
  };

  const setZoom = (zoom: number) => {
    const next = { ...view, zoom };
    setView(next);
    patch({ view: next });
  };

  const capture = async () => {
    const image = imageRef.current;
    const { viewport: vp, view: current, projection: proj, aspect: imgAspect } = liveRef.current;
    if (!image || !imgAspect || vp.w <= 0 || vp.h <= 0 || capturing) return;
    setCapturing(true);
    try {
      const blob = await renderPanoramaCaptureBlob(image, current, proj, vp.w / vp.h, Math.min(720, image.naturalHeight || 720));
      window.dispatchEvent(new CustomEvent("zhiying:panorama-capture", { detail: { nodeId: node.id, blob } }));
    } finally {
      setCapturing(false);
    }
  };

  if (!sourceUrl) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-2.5 bg-transparent px-4 py-3" data-panorama-empty>
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-line-soft/70 bg-surface-hover/40 text-ink-floor"><Mountain className="size-5" strokeWidth={1.6} aria-hidden /></span>
        <p className="text-center text-xs leading-5 text-ink-muted">连接一张图片后查看全景</p>
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-2.5 bg-transparent px-4 py-3" data-panorama-error>
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-accent-danger/35 bg-accent-danger/10 text-accent-danger"><Mountain className="size-5" strokeWidth={1.6} aria-hidden /></span>
        <p className="text-center text-xs leading-5 text-ink-muted" role="alert">上游图片加载失败（链接失效或格式不支持）</p>
      </div>
    );
  }

  const scaledH = Math.max(1, viewport.h * view.zoom);
  const scaledW = aspect > 0 ? scaledH * aspect : scaledH;
  const offset = aspect > 0 && viewport.w > 0 ? panoramaTrackOffset(view, aspect, viewport.w / viewport.h) : { x: 0, y: 0 };

  return (
    <div className="relative size-full overflow-hidden bg-surface-deep" data-panorama-leaf data-projection={projection}>
      <div
        ref={viewportRef}
        className="absolute inset-0 cursor-grab touch-none select-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        role="application"
        aria-label="全景查看：拖动改变视角"
      >
        {aspect > 0 ? (
          <div
            className="absolute left-0 top-0 flex"
            style={{ transform: `translate(${offset.x * scaledW}px, ${offset.y * scaledH}px)` }}
          >
            {[0, 1, 2].map((copy) => (
              <img
                key={copy}
                ref={copy === 0 ? imageRef : undefined}
                src={sourceUrl}
                alt=""
                draggable={false}
                style={{ width: scaledW, height: scaledH, flexShrink: 0 }}
                onError={copy === 0 ? () => setLoadError(true) : undefined}
                onLoad={copy === 0
                  ? (event) => {
                      const el = event.currentTarget;
                      if (el.naturalWidth > 0) setAspect(el.naturalWidth / el.naturalHeight);
                      onMediaDimensions?.(el.naturalWidth, el.naturalHeight);
                    }
                  : undefined}
              />
            ))}
          </div>
        ) : (
          <img
            ref={imageRef}
            src={sourceUrl}
            alt=""
            className="invisible absolute"
            draggable={false}
            onError={() => setLoadError(true)}
            onLoad={(event) => {
              const el = event.currentTarget;
              if (el.naturalWidth > 0) setAspect(el.naturalWidth / el.naturalHeight);
              onMediaDimensions?.(el.naturalWidth, el.naturalHeight);
            }}
          />
        )}
      </div>
      <div
        className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-1.5 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-2 pb-1.5 pt-5"
        data-panorama-controls
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button type="button" className={`${btnClass} w-auto px-1.5 text-[11px] font-semibold`} title="切换球面/柱面" aria-label={projection === "spherical" ? "当前球面投影，点击切换柱面" : "当前柱面投影，点击切换球面"} onClick={() => switchProjection(projection === "spherical" ? "cylindrical" : "spherical")}>
          {projection === "spherical" ? "球面" : "柱面"}
        </button>
        <input
          type="range"
          min={0.4}
          max={3}
          step={0.05}
          value={view.zoom}
          aria-label="缩放"
          className="h-1 min-w-0 flex-1 cursor-pointer accent-white"
          onChange={(event) => setZoom(Number(event.target.value))}
        />
        <button type="button" className={btnClass} title="复位视角" aria-label="复位视角" onClick={reset}>
          <RotateCcw className="size-3" />
        </button>
        <button type="button" className={btnClass} title="截图回写为图片节点" aria-label="截图回写" disabled={capturing} onClick={() => void capture()}>
          <Camera className="size-3" />
        </button>
      </div>
    </div>
  );
}
