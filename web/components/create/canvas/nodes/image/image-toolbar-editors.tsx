"use client";

/**
 * 图片本地处理工具的弹内编辑器：裁剪框、标注笔迹。
 * 归一化坐标回传，由分发层编码进 action 串 → zhiying:image-transform 执行。
 */
import { useCallback, useRef, useState } from "react";
import { normalizeCropRect, type NormalizedRect } from "./image-transform";
import type { AnnotateStroke } from "./image-transform-render";

const editorBtn = "rounded-md border border-line bg-surface-input/80 px-2 py-1 text-[11px] font-semibold text-ink transition hover:bg-surface-hover disabled:opacity-40";
const editorPrimaryBtn = "rounded-md bg-ink px-2 py-1 text-[11px] font-semibold text-surface-panel transition hover:opacity-90 disabled:opacity-40";

/** 图片展示框：给编辑器一个稳定的归一化坐标系（渲染宽自适应，坐标始终 0..1）。 */
function useEditorSurface() {
  const ref = useRef<HTMLDivElement | null>(null);
  const toNorm = useCallback((clientX: number, clientY: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (clientY - rect.top) / rect.height)),
    };
  }, []);
  return { ref, toNorm };
}

export function CropEditor({ src, onApply, onBack }: {
  src: string;
  onApply: (rect: NormalizedRect) => void;
  onBack: () => void;
}) {
  const { ref, toNorm } = useEditorSurface();
  const [rect, setRect] = useState<NormalizedRect | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const p = toNorm(event.clientX, event.clientY);
    if (!p) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = p;
    setRect({ x: p.x, y: p.y, w: 0, h: 0 });
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = dragRef.current;
    if (!start) return;
    const p = toNorm(event.clientX, event.clientY);
    if (!p) return;
    setRect({ x: start.x, y: start.y, w: p.x - start.x, h: p.y - start.y });
  };
  const endDrag = () => { dragRef.current = null; };
  const normalized = rect ? normalizeCropRect(rect) : null;

  return (
    <div className="p-1.5" data-crop-editor>
      <div
        ref={ref}
        className="relative mx-auto w-fit max-w-64 cursor-crosshair touch-none select-none overflow-hidden rounded-md bg-black"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <img src={src} alt="" className="block h-auto max-h-56 w-auto max-w-64" draggable={false} />
        {normalized ? (
          <div
            className="pointer-events-none absolute border-2 border-accent-info bg-accent-info/15"
            style={{ left: `${normalized.x * 100}%`, top: `${normalized.y * 100}%`, width: `${normalized.w * 100}%`, height: `${normalized.h * 100}%` }}
          />
        ) : null}
      </div>
      <div className="mt-1.5 flex items-center justify-between">
        <button type="button" className={editorBtn} onClick={onBack}>返回</button>
        <button type="button" className={editorPrimaryBtn} disabled={!normalized} onClick={() => normalized && onApply(normalized)}>应用裁剪</button>
      </div>
    </div>
  );
}

const ANNOTATE_COLORS = ["#ef4444", "#facc15", "#22d3ee", "#ffffff"];

export function AnnotateEditor({ src, onApply, onBack }: {
  src: string;
  onApply: (strokes: AnnotateStroke[]) => void;
  onBack: () => void;
}) {
  const { ref, toNorm } = useEditorSurface();
  const [strokes, setStrokes] = useState<AnnotateStroke[]>([]);
  const [color, setColor] = useState(ANNOTATE_COLORS[0]);
  const liveStroke = useRef<AnnotateStroke | null>(null);
  const [, bump] = useState(0);

  const toSvgPoint = (event: React.PointerEvent) => toNorm(event.clientX, event.clientY);
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const p = toSvgPoint(event);
    if (!p) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    liveStroke.current = { color, width: 0.008, points: [p] };
    bump((v) => v + 1);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const stroke = liveStroke.current;
    if (!stroke) return;
    const p = toSvgPoint(event);
    if (!p) return;
    stroke.points.push(p);
    bump((v) => v + 1);
  };
  const endDrag = () => {
    const stroke = liveStroke.current;
    liveStroke.current = null;
    if (stroke && stroke.points.length > 1) setStrokes((current) => [...current, stroke]);
  };
  const allStrokes = liveStroke.current ? [...strokes, liveStroke.current] : strokes;

  return (
    <div className="p-1.5" data-annotate-editor>
      <div
        ref={ref}
        className="relative mx-auto w-fit max-w-64 cursor-crosshair touch-none select-none overflow-hidden rounded-md bg-black"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <img src={src} alt="" className="block h-auto max-h-56 w-auto max-w-64" draggable={false} />
        <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 1 1" preserveAspectRatio="none">
          {allStrokes.map((stroke, index) => (
            <polyline
              key={index}
              points={stroke.points.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke={stroke.color}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </div>
      <div className="mt-1.5 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          {ANNOTATE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`颜色 ${c}`}
              aria-pressed={color === c}
              className={`size-4 rounded-full border border-line-strong transition ${color === c ? "ring-2 ring-canvas-emphasis ring-offset-1 ring-offset-surface-popover" : "hover:scale-105"}`}
              style={{ backgroundColor: c }}
              onClick={() => setColor(c)}
            />
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className={editorBtn} onClick={onBack}>返回</button>
          <button type="button" className={editorBtn} disabled={!strokes.length} onClick={() => setStrokes([])}>清除</button>
          <button type="button" className={editorPrimaryBtn} disabled={!strokes.length} onClick={() => onApply(strokes)}>应用标注</button>
        </div>
      </div>
    </div>
  );
}
