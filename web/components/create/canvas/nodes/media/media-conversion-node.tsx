"use client";

import { useEffect, useRef, useState } from "react";
import { BufferTarget, Conversion, ConversionCanceledError } from "mediabunny";
import { Download, Film, ImageIcon, RefreshCcw, TriangleAlert, X } from "lucide-react";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import {
  buildConversionOptions,
  classifyConversionError,
  conversionOutputName,
  convertImageBlob,
  describeDiscardedTracks,
  dispatchMediaConversionDone,
  executeMediaConversion,
  mapProgress,
  outputFormatsForInput,
  readConversionInput,
  readConversionOutput,
  sourceKindForFile,
  type ContainerOutputFormatId,
  type ConversionInputKind,
  type ImageOutputFormatId,
  type MediaOutputFormatId,
} from "@/lib/zhiying/media-conversion";

/**
 * media-conversion 叶子节点（影策对齐批次）：单图/单视频本地转换。
 * 状态机：empty → ready → running → success/error；取消经 AbortController →
 * mediabunny ConversionCanceledError → 回 ready。
 * 输入解析：连线输入由宿主写入 content.data.input（{kind,url,name}）；
 * 本组件内的本地文件直选是无需共享改动的可用通道。转换结束经
 * zhiying:media-conversion-done 派发产物/失败/取消，宿主写回 content.data.output
 * （下游引用即产物）并做资产沉淀；刷新后 persisted output 直接恢复展示。
 */

type Phase = "empty" | "ready" | "running" | "success" | "error";

interface ConversionResult {
  url: string;
  mime: string;
  name: string;
  kind: ConversionInputKind;
}

export function MediaConversionNode({ node, onMediaDimensions }: WorkflowNodeLeafProps) {
  const linked = readConversionInput(node);
  const persisted = readConversionOutput(node);
  const [picked, setPicked] = useState<{ kind: ConversionInputKind; file: File } | null>(null);
  const input = linked
    ? { kind: linked.kind, name: linked.name ?? node.title, url: linked.url }
    : picked
      ? { kind: picked.kind, name: picked.file.name, blob: picked.file }
      : null;
  const inputKey = input ? `${input.kind}:${"url" in input ? input.url : input.name}` : null;

  const formats = outputFormatsForInput(input?.kind ?? "video");
  const [format, setFormat] = useState<MediaOutputFormatId>("mp4");
  const activeFormat = (formats.some((f) => f.id === format) ? format : formats[0].id) as MediaOutputFormatId;

  // 刷新恢复：持久化 output 直接作展示结果（非 blob 的 url revoke 是 no-op）。
  const [phase, setPhase] = useState<Phase>(persisted ? "success" : input ? "ready" : "empty");
  const [percent, setPercent] = useState(0);
  const [result, setResult] = useState<ConversionResult | null>(() => persisted
    ? { url: persisted.url, mime: persisted.mimeType ?? "", name: persisted.name ?? "converted", kind: persisted.kind }
    : null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // 输入变化（连线写入/换文件）→ 回收结果回 ready；running 期间不打断。
  // 挂载时初始 state 已按 persisted/input 定过相位，这里不能重跑，否则会把
  // 「刷新后恢复的产物成功态」覆盖成空态（无上游连线的已转换节点会显示成未转换）。
  const inputKeyRef = useRef(inputKey);
  useEffect(() => {
    if (inputKeyRef.current === inputKey) return;
    inputKeyRef.current = inputKey;
    setPhase((current) => (current === "running" ? current : inputKey ? "ready" : "empty"));
    if (!inputKey) { setError(null); setNote(null); }
  }, [inputKey]);

  // 结果 object URL 随替换/卸载回收；卸载时中止在途转换。
  useEffect(() => {
    if (!result) return;
    return () => URL.revokeObjectURL(result.url);
  }, [result]);
  useEffect(() => () => abortRef.current?.abort(), []);

  async function start() {
    if (!input || phase === "running") return;
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase("running");
    setPercent(0);
    setError(null);
    setNote(null);
    try {
      const blob = "blob" in input
        ? input.blob
        : await fetch(input.url).then((r) => {
            if (!r.ok) throw new TypeError(`读取输入媒体失败（${r.status}）`);
            return r.blob();
          });
      // 联合类型里 blob 可选（URL 形态没有 blob 字段），取不到就是真的没有可转的媒体。
      if (!blob) throw new TypeError("读取输入媒体失败：没有可用的媒体数据");
      if (input.kind === "image") {
        const out = await convertImageBlob(blob, activeFormat as ImageOutputFormatId);
        finish(out, out.type || "image/png", conversionOutputName(input.name, formats.find((f) => f.id === activeFormat)!.extension));
        return;
      }
      const target = new BufferTarget();
      const options = buildConversionOptions(
        { kind: "video", blob, name: input.name },
        { format: activeFormat as ContainerOutputFormatId },
        target,
      );
      const conversion = await Conversion.init(options);
      if (controller.signal.aborted) throw new ConversionCanceledError();
      if (!conversion.isValid) {
        throw new Error(describeDiscardedTracks(conversion.discardedTracks) || "输入不满足转换条件");
      }
      const discarded = describeDiscardedTracks(conversion.discardedTracks);
      if (discarded) setNote(`部分轨道被丢弃：${discarded}`);
      conversion.onProgress = (progress, processedTime) => setPercent(mapProgress(progress, processedTime).percent);
      await executeMediaConversion(conversion, controller.signal);
      if (conversion.state === "canceled" || controller.signal.aborted) throw new ConversionCanceledError();
      if (!target.buffer) throw new Error("转换未产出结果");
      const meta = formats.find((f) => f.id === activeFormat)!;
      finish(new Blob([target.buffer], { type: meta.mimeType }), meta.mimeType, conversionOutputName(input.name, meta.extension));
    } catch (cause) {
      const classified = classifyConversionError(cause);
      if (classified.kind === "canceled") {
        dispatchMediaConversionDone({ nodeId: node.id, status: "cancelled" });
        setPhase(inputKey ? "ready" : "empty");
      } else {
        dispatchMediaConversionDone({ nodeId: node.id, status: "failed", error: classified.message });
        setError(classified.message);
        setPhase("error");
      }
    }

    function finish(blob: Blob, mime: string, name: string) {
      const kind = input!.kind === "image" ? "image" : "video";
      dispatchMediaConversionDone({ nodeId: node.id, status: "succeeded", kind, blob, name });
      setResult({ url: URL.createObjectURL(blob), mime, name, kind });
      setPhase("success");
    }
  }

  const pickFile = () => fileInputRef.current?.click();

  return (
    <div className="flex size-full flex-col bg-surface-app" data-media-conversion-node data-conversion-phase={phase}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const kind = sourceKindForFile(file);
          if (!kind) { setError("仅支持图片或视频文件"); setPhase("error"); return; }
          setPicked({ kind, file });
          setResult(null);
          setError(null);
          setPhase("ready");
        }}
      />

      {phase === "empty" ? (
        <div className="flex size-full flex-col items-center justify-center gap-3 px-5 py-4">
          <Film className="size-10 shrink-0 text-ink/10" aria-hidden="true" />
          <p className="text-center text-[13px] leading-5 text-ink-muted">连接一个图片或视频节点，或选择本地文件转换</p>
          <button
            type="button"
            className="rounded-lg border border-line-soft bg-surface-node px-3 py-1.5 text-[12px] text-ink transition-colors hover:bg-surface-hover"
            onClick={(e) => { e.stopPropagation(); pickFile(); }}
            onPointerDown={(e) => e.stopPropagation()}
          >选择本地文件</button>
        </div>
      ) : null}

      {phase === "ready" && input ? (
        <div className="flex size-full flex-col gap-2.5 p-3" data-conversion-ready>
          <div className="flex items-center gap-2 rounded-lg border border-line-soft bg-surface-node px-2.5 py-2">
            {input.kind === "image"
              ? <ImageIcon className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
              : <Film className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />}
            <span className="min-w-0 flex-1 truncate text-[12px] text-ink" title={input.name}>{input.name}</span>
            <span className="shrink-0 text-[10px] uppercase text-ink-floor">{input.kind === "image" ? "图片" : "视频"}</span>
          </div>
          <label className="flex items-center gap-2 text-[12px] text-ink-muted">
            输出格式
            <select
              className="min-w-0 flex-1 rounded-md border border-line-soft bg-surface-node px-1.5 py-1 text-[12px] text-ink"
              value={activeFormat}
              onChange={(e) => setFormat(e.target.value as MediaOutputFormatId)}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {formats.map((f) => <option key={f.id} value={f.id}>{f.id.toUpperCase()}</option>)}
            </select>
          </label>
          <button
            type="button"
            className="rounded-lg bg-primary px-3 py-1.5 text-[12px] font-semibold text-primary-foreground transition hover:opacity-90"
            onClick={(e) => { e.stopPropagation(); void start(); }}
            onPointerDown={(e) => e.stopPropagation()}
          >开始转换</button>
          {picked && !linked ? (
            <button
              type="button"
              className="text-left text-[11px] text-ink-floor transition-colors hover:text-ink-muted"
              onClick={(e) => { e.stopPropagation(); pickFile(); }}
              onPointerDown={(e) => e.stopPropagation()}
            >重新选择文件</button>
          ) : null}
        </div>
      ) : null}

      {phase === "running" ? (
        <div className="flex size-full flex-col items-center justify-center gap-3 px-5 py-4" data-conversion-running>
          <p className="text-[24px] font-bold tabular-nums text-ink">{percent}%</p>
          <div className="h-1.5 w-full max-w-[200px] overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-canvas-emphasis transition-[width] duration-200" style={{ width: `${percent}%` }} />
          </div>
          <button
            type="button"
            className="flex items-center gap-1 rounded-lg border border-line-soft bg-surface-node px-3 py-1.5 text-[12px] text-ink transition-colors hover:bg-surface-hover"
            onClick={(e) => { e.stopPropagation(); abortRef.current?.abort(); }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <X className="size-3.5" aria-hidden="true" />取消
          </button>
        </div>
      ) : null}

      {phase === "success" && result ? (
        <div className="flex size-full flex-col" data-conversion-success>
          <div className="relative min-h-0 flex-1 overflow-hidden bg-surface-deep">
            {result.kind === "image" ? (
              <img
                src={result.url}
                alt={result.name}
                className="size-full object-contain"
                onLoad={(e) => {
                  const el = e.currentTarget;
                  if (el.naturalWidth > 0 && el.naturalHeight > 0) onMediaDimensions?.(el.naturalWidth, el.naturalHeight);
                }}
              />
            ) : (
              <video src={result.url} controls muted playsInline className="size-full object-contain" />
            )}
          </div>
          <div className="flex items-center gap-1.5 border-t border-line-soft px-2.5 py-2">
            <span className="min-w-0 flex-1 truncate text-[11px] text-ink-muted" title={result.name}>{result.name}</span>
            <a
              href={result.url}
              download={result.name}
              className="flex shrink-0 items-center gap-1 rounded-md bg-primary px-2 py-1 text-[11px] font-semibold text-primary-foreground transition hover:opacity-90"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <Download className="size-3" aria-hidden="true" />下载
            </a>
            <button
              type="button"
              aria-label="重新转换"
              className="grid size-6 shrink-0 place-items-center rounded-md border border-line-soft text-ink-muted transition-colors hover:bg-surface-hover"
              onClick={(e) => { e.stopPropagation(); setResult(null); setPhase("ready"); }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <RefreshCcw className="size-3" aria-hidden="true" />
            </button>
          </div>
          {note ? <p className="border-t border-line-soft px-2.5 py-1 text-[10px] leading-4 text-ink-floor">{note}</p> : null}
        </div>
      ) : null}

      {phase === "error" ? (
        <div className="flex size-full flex-col items-center justify-center gap-2.5 px-5 py-4" data-conversion-error>
          <TriangleAlert className="size-8 shrink-0 text-accent-danger/80" aria-hidden="true" />
          <p className="line-clamp-3 text-center text-[12px] leading-5 text-ink-muted">{error ?? "转换失败"}</p>
          <div className="flex items-center gap-2">
            {input ? (
              <button
                type="button"
                className="flex items-center gap-1 rounded-lg border border-line-soft bg-surface-node px-3 py-1.5 text-[12px] text-ink transition-colors hover:bg-surface-hover"
                onClick={(e) => { e.stopPropagation(); void start(); }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <RefreshCcw className="size-3.5" aria-hidden="true" />重试
              </button>
            ) : null}
            <button
              type="button"
              className="rounded-lg border border-line-soft bg-surface-node px-3 py-1.5 text-[12px] text-ink transition-colors hover:bg-surface-hover"
              onClick={(e) => { e.stopPropagation(); pickFile(); }}
              onPointerDown={(e) => e.stopPropagation()}
            >重新选择文件</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
