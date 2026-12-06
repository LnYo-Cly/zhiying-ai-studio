"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, GripHorizontal, Loader2, RefreshCw, X } from "lucide-react";
import { api } from "@/lib/auth/auth-client";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import {
  OPTIMIZE_MODES, buildOptimizeBody, defaultOptimizeMode,
  type OptimizeGenerationMode, type OptimizeMode, type OptimizeReferenceInput, type OptimizeResult,
} from "@/lib/zhiying/prompt-optimizer";

/**
 * 提示词优化浮层：创作页与节点 prompt 编辑器共用这一个实现。
 * 优化模型与目标生成模型分离；结果必须显式「采用」才经 onAdopt 回填，
 * 取消/失败绝不触碰原 prompt。
 */
export function PromptOptimizerOverlay({
  prompt,
  generationMode,
  targetModel,
  references = [],
  onAdopt,
  onClose,
}: {
  prompt: string;
  generationMode: OptimizeGenerationMode;
  /** 目标生成模型的展示名（model-adapt 模式的上下文）。 */
  targetModel?: string;
  /** 当前已连接引用；组件内再按 generationMode 过滤类型相容项。 */
  references?: OptimizeReferenceInput[];
  onAdopt: (prompt: string) => void;
  onClose: () => void;
}) {
  const compatible = useMemo(
    () => references.filter((reference) => reference.title?.trim()),
    [references],
  );
  const [mode, setMode] = useState<OptimizeMode>(() => defaultOptimizeMode(prompt));
  const [textModels, setTextModels] = useState<ModelCatalogItem[]>([]);
  const [optimizeModelId, setOptimizeModelId] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<OptimizeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState({ width: 420, height: 460 });
  const resizeRef = useRef<{ startX: number; startY: number; width: number; height: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listComposerModels("text")
      .then((catalog) => { if (!cancelled) setTextModels(catalog.filter((item) => item.enabled !== false)); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  const run = async () => {
    const body = buildOptimizeBody({
      prompt, mode, generationMode, targetModel, optimizeModelId, references: compatible,
    });
    if (!body) return;
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    setPending(true);
    setError(null);
    try {
      const next = await api<OptimizeResult>("/api/v1/composer/optimize", {
        method: "POST", body, signal: abort.signal,
      });
      if (!abort.signal.aborted) setResult(next);
    } catch (failure) {
      if (!abort.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "优化服务暂时不可用");
      }
    } finally {
      if (!abort.signal.aborted) setPending(false);
    }
  };

  const cancel = () => {
    abortRef.current?.abort();
    setPending(false);
  };

  const onHeaderDown = (event: React.PointerEvent) => {
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    const move = (moveEvent: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      setPosition({
        x: Math.max(8, Math.min(window.innerWidth - 120, moveEvent.clientX - drag.dx)),
        y: Math.max(8, Math.min(window.innerHeight - 80, moveEvent.clientY - drag.dy)),
      });
    };
    const up = () => {
      dragRef.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onResizeDown = (event: React.PointerEvent) => {
    event.preventDefault();
    event.stopPropagation();
    resizeRef.current = { startX: event.clientX, startY: event.clientY, width: size.width, height: size.height };
    const move = (moveEvent: PointerEvent) => {
      const start = resizeRef.current;
      if (!start) return;
      setSize({
        width: Math.max(320, Math.min(window.innerWidth - 32, start.width + moveEvent.clientX - start.startX)),
        height: Math.max(300, Math.min(window.innerHeight - 32, start.height + moveEvent.clientY - start.startY)),
      });
    };
    const up = () => {
      resizeRef.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const adopt = (text: string) => {
    if (!text.trim()) return;
    onAdopt(text);
    onClose();
  };

  const panel = (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="提示词优化"
      className="fixed z-[120] flex flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface-app shadow-pop"
      style={{
        left: position?.x ?? Math.max(16, (window.innerWidth - size.width) / 2),
        top: position?.y ?? Math.max(16, (window.innerHeight - size.height) / 3),
        width: size.width,
        height: size.height,
      }}
    >
      <div
        className="flex h-10 shrink-0 cursor-grab items-center gap-2 border-b border-line px-3 active:cursor-grabbing"
        onPointerDown={onHeaderDown}
      >
        <GripHorizontal className="size-3.5 text-ink-floor" strokeWidth={1.7} />
        <span className="min-w-0 flex-1 text-[13px] font-medium text-ink">提示词优化</span>
        {pending ? (
          <button type="button" onClick={cancel} className="rounded-md px-2 text-[12px] text-ink-soft hover:bg-surface-hover">取消</button>
        ) : null}
        <button type="button" aria-label="关闭优化器" onClick={onClose} className="grid size-7 place-items-center rounded-md text-ink-muted hover:bg-surface-hover hover:text-ink">
          <X className="size-4" strokeWidth={1.8} />
        </button>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1 px-3 pt-2">
        {OPTIMIZE_MODES.map((spec) => {
          const disabled = spec.needsReferences && compatible.length === 0;
          return (
            <button
              key={spec.id}
              type="button"
              disabled={disabled || pending}
              title={disabled ? "需要先连接参考素材" : spec.hint}
              aria-pressed={mode === spec.id}
              onClick={() => setMode(spec.id)}
              className={`rounded-full border px-2.5 py-1 text-[12px] leading-4 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                mode === spec.id ? "border-ink bg-surface-hover text-ink" : "border-line text-ink-soft hover:text-ink"
              }`}
            >
              {spec.label}
            </button>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center gap-2 px-3 pt-2 text-[11px] text-ink-floor">
        <label className="flex min-w-0 flex-1 items-center gap-1">
          <span className="shrink-0">优化模型</span>
          <select
            aria-label="优化模型"
            value={optimizeModelId ?? ""}
            disabled={pending}
            onChange={(event) => setOptimizeModelId(event.target.value || undefined)}
            className="min-w-0 flex-1 truncate rounded-md border border-line bg-surface-input px-1.5 py-1 text-[11px] text-ink outline-none"
          >
            <option value="">自动</option>
            {textModels.map((item) => <option key={item.id} value={item.id}>{item.displayName || item.id}</option>)}
          </select>
        </label>
        {targetModel ? <span className="shrink-0 truncate" title={`目标生成模型：${targetModel}`}>目标：{targetModel}</span> : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {pending ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-soft">
            <Loader2 className="size-5 animate-spin" strokeWidth={1.7} />
            <span className="text-[12px]">正在优化提示词…</span>
          </div>
        ) : result ? (
          <div className="flex flex-col gap-3 text-[12px] leading-5 text-ink">
            <section>
              <h3 className="pb-1 text-[11px] font-medium text-ink-floor">优化后的提示词</h3>
              <p className="whitespace-pre-wrap rounded-lg bg-surface-input p-2.5">{result.optimizedPrompt}</p>
            </section>
            {result.negativePrompt ? (
              <section>
                <h3 className="pb-1 text-[11px] font-medium text-ink-floor">规避项</h3>
                <p className="whitespace-pre-wrap rounded-lg bg-surface-input p-2.5">{result.negativePrompt}</p>
              </section>
            ) : null}
            <ResultList title="修改说明" items={result.changes} />
            <ResultList title="假设" items={result.assumptions} />
            {result.variants.length ? (
              <section>
                <h3 className="pb-1 text-[11px] font-medium text-ink-floor">备选写法</h3>
                <div className="flex flex-col gap-1.5">
                  {result.variants.map((variant, index) => (
                    <div key={index} className="flex items-start gap-2 rounded-lg bg-surface-input p-2.5">
                      <p className="min-w-0 flex-1 whitespace-pre-wrap">{variant}</p>
                      <button type="button" onClick={() => adopt(variant)} className="shrink-0 rounded-md border border-line px-2 py-0.5 text-[11px] text-ink-soft hover:bg-surface-hover hover:text-ink">采用</button>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 text-center">
            {error ? <p role="alert" className="text-[12px] text-accent-danger">{error}</p> : <p className="text-[12px] text-ink-floor">选择一种优化方式后开始。优化模型与生成模型分离，结果确认采用才会回填。</p>}
          </div>
        )}
      </div>

      <div className="flex h-11 shrink-0 items-center gap-2 border-t border-line px-3">
        {error && !pending ? (
          <button type="button" onClick={() => void run()} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-ink-soft hover:bg-surface-hover">
            <RefreshCw className="size-3" strokeWidth={1.8} />重试
          </button>
        ) : null}
        <div className="min-w-0 flex-1" />
        {!result || pending ? (
          <button
            type="button"
            disabled={pending || !prompt.trim()}
            onClick={() => void run()}
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--brand)] px-3 text-[12px] font-medium text-[var(--brand-foreground)] transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
          >
            {pending ? <Loader2 className="size-3 animate-spin" strokeWidth={2} /> : null}开始优化
          </button>
        ) : (
          <button
            type="button"
            onClick={() => adopt(result.optimizedPrompt)}
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--brand)] px-3 text-[12px] font-medium text-[var(--brand-foreground)]"
          >
            <Check className="size-3" strokeWidth={2} />采用此提示词
          </button>
        )}
      </div>

      <div
        aria-hidden="true"
        onPointerDown={onResizeDown}
        className="absolute bottom-0 right-0 size-4 cursor-nwse-resize"
        style={{ clipPath: "polygon(100% 0, 100% 100%, 0 100%)" }}
      />
    </div>
  );

  return createPortal(panel, document.body);
}

function ResultList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <section>
      <h3 className="pb-1 text-[11px] font-medium text-ink-floor">{title}</h3>
      <ul className="flex list-disc flex-col gap-0.5 rounded-lg bg-surface-input p-2.5 pl-6 text-[12px] leading-5 text-ink">
        {items.map((item, index) => <li key={index}>{item}</li>)}
      </ul>
    </section>
  );
}
