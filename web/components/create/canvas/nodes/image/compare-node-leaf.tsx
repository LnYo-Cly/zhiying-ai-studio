"use client";

/**
 * 对比叶子：两路上游图片（data.sourceUrls[0..1]，由入边物化）。
 * 滑动对比（clip 分割条拖动）+ 并排查看；produces:null 纯查看器。
 */
import { useEffect, useRef, useState } from "react";
import { Columns2, Images, MoveHorizontal } from "lucide-react";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import { readCompareData } from "./image-view-node-data";

export function CompareNodeLeaf({ node }: WorkflowNodeLeafProps) {
  const { sourceUrls, labels } = readCompareData(node);
  const [split, setSplit] = useState(0.5);
  const [mode, setMode] = useState<"swipe" | "side">("swipe");
  const [failed, setFailed] = useState<number[]>([]);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef(false);

  const urlsKey = sourceUrls.join("|");
  useEffect(() => { setFailed([]); }, [urlsKey]);
  const markFailed = (index: number) => setFailed((current) => (current.includes(index) ? current : [...current, index]));
  const slot = (index: number, className: string) =>
    sourceUrls[index] && !failed.includes(index) ? (
      <img src={sourceUrls[index]} alt="" className={className} draggable={false} onError={() => markFailed(index)} />
    ) : (
      <div className={`grid place-items-center text-[11px] text-ink-muted ${className}`} data-compare-slot-error={index}>
        {sourceUrls[index] ? "图片加载失败" : "再连一路图片"}
      </div>
    );

  const setSplitFromClientX = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    setSplit(Math.min(0.98, Math.max(0.02, (clientX - rect.left) / rect.width)));
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    dragRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    setSplitFromClientX(event.clientX);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setSplitFromClientX(event.clientX);
  };
  const endDrag = () => { dragRef.current = false; };

  if (!sourceUrls.length) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-2.5 bg-transparent px-4 py-3" data-compare-empty>
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-line-soft/70 bg-surface-hover/40 text-ink-floor"><Images className="size-5" strokeWidth={1.6} aria-hidden /></span>
        <p className="text-center text-xs leading-5 text-ink-muted">连接两张图片后对比</p>
      </div>
    );
  }

  const labelA = labels[0] || "图 A";
  const labelB = labels[1] || "图 B";
  const srcB = sourceUrls[1];

  return (
    <div className="relative size-full overflow-hidden bg-surface-deep" data-compare-leaf>
      {mode === "side" ? (
        <div className="flex size-full divide-x divide-line-soft" data-compare-side>
          {[0, 1].map((index) => (
            <div key={index} className="relative min-w-0 flex-1 overflow-hidden">
              {slot(index, "size-full object-contain")}
              <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold text-white/90 backdrop-blur-sm" data-compare-label={index}>{index === 0 ? labelA : labelB}</span>
            </div>
          ))}
        </div>
      ) : (
        <div
          ref={trackRef}
          className="absolute inset-0 cursor-ew-resize touch-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-canvas-emphasis"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          role="slider"
          aria-label="对比分割线"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(split * 100)}
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") { event.preventDefault(); setSplit((v) => Math.max(0.02, v - 0.05)); }
            if (event.key === "ArrowRight") { event.preventDefault(); setSplit((v) => Math.min(0.98, v + 0.05)); }
          }}
          data-compare-swipe
        >
          {slot(0, "absolute inset-0 size-full object-contain")}
          {srcB ? (
            <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split * 100}%)` }}>
              {slot(1, "absolute inset-0 size-full object-contain")}
            </div>
          ) : null}
          {srcB ? (
            <>
              <div className="absolute inset-y-0 w-px bg-white/80 shadow-[0_0_4px_rgba(0,0,0,0.8)]" style={{ left: `${split * 100}%` }} />
              <div className="absolute top-1/2 grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white/75 bg-black/65 text-white shadow-md backdrop-blur-xs" style={{ left: `${split * 100}%` }}>
                <MoveHorizontal className="size-3" aria-hidden />
              </div>
            </>
          ) : null}
          <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold text-white/90 backdrop-blur-sm" data-compare-label="0">{labelA}</span>
          <span className="absolute bottom-1.5 right-9 rounded bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold text-white/90 backdrop-blur-sm" data-compare-label="1">{srcB ? labelB : "再连一路图片"}</span>
        </div>
      )}
      <button
        type="button"
        className="absolute bottom-1.5 right-1.5 z-10 grid size-6 place-items-center rounded-md bg-black/55 text-white/85 transition hover:bg-black/80"
        title={mode === "swipe" ? "并排对比" : "滑动对比"}
        aria-label="切换对比模式"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => setMode((m) => (m === "swipe" ? "side" : "swipe"))}
      >
        <Columns2 className="size-3" />
      </button>
    </div>
  );
}
