import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  ConversionCanceledError,
  Input,
  MkvOutputFormat,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  type ConversionOptions,
  type DiscardedTrack,
  type OutputFormat,
} from "mediabunny";
import type { WorkflowNode } from "./workflow-model";

/**
 * media-conversion 节点的本地转换核心（影策对齐批次）：浏览器内完成，零服务器。
 * - 视频/音频容器输入 → mediabunny Conversion（真实进度 + 可取消）。
 * - 图片输入 → 浏览器画布重编码（mediabunny 只处理媒体容器，不做单图）。
 * 输入来源契约：连线输入由整合任务把上游解析结果写进 node.content.data.input；
 * 叶子组件另提供本地文件直选通道，两条路径汇成同一个 ConversionSource。
 */

export type ConversionInputKind = "image" | "video";

/** 容器级输出格式（视频/音频轨道适用）。 */
export const CONTAINER_OUTPUT_FORMATS = [
  { id: "mp4", mimeType: "video/mp4", extension: "mp4", build: () => new Mp4OutputFormat() },
  { id: "webm", mimeType: "video/webm", extension: "webm", build: () => new WebMOutputFormat() },
  { id: "mov", mimeType: "video/quicktime", extension: "mov", build: () => new MovOutputFormat() },
  { id: "mkv", mimeType: "video/x-matroska", extension: "mkv", build: () => new MkvOutputFormat() },
] as const;
export type ContainerOutputFormatId = (typeof CONTAINER_OUTPUT_FORMATS)[number]["id"];

/** 单图重编码输出格式（OffscreenCanvas.toBlob）。 */
export const IMAGE_OUTPUT_FORMATS = [
  { id: "png", mimeType: "image/png", extension: "png" },
  { id: "jpeg", mimeType: "image/jpeg", extension: "jpg" },
  { id: "webp", mimeType: "image/webp", extension: "webp" },
] as const;
export type ImageOutputFormatId = (typeof IMAGE_OUTPUT_FORMATS)[number]["id"];
export type MediaOutputFormatId = ContainerOutputFormatId | ImageOutputFormatId;

export interface ConversionSource {
  kind: ConversionInputKind;
  blob: Blob;
  name?: string;
}

/**
 * 转换请求参数：video/audio 直接透传 mediabunny ConversionVideoOptions /
 * ConversionAudioOptions（codec/quality/width/height/frameRate/discard 等），
 * 不在本层复制字段定义。
 */
export interface MediaConversionRequest {
  format: MediaOutputFormatId;
  video?: ConversionOptions["video"];
  audio?: ConversionOptions["audio"];
}

export function outputFormatsForInput(kind: ConversionInputKind) {
  return kind === "image" ? IMAGE_OUTPUT_FORMATS : CONTAINER_OUTPUT_FORMATS;
}

function isImageFormat(format: MediaOutputFormatId): format is ImageOutputFormatId {
  return (IMAGE_OUTPUT_FORMATS as readonly { id: string }[]).some((f) => f.id === format);
}

function containerFormat(id: ContainerOutputFormatId): OutputFormat {
  const found = CONTAINER_OUTPUT_FORMATS.find((f) => f.id === id);
  if (!found) throw new Error(`未知输出格式：${id}`);
  return found.build();
}

/**
 * 组装 mediabunny ConversionOptions；BufferTarget 由调用方持有（execute 完成
 * 后从 target.buffer 取结果）。仅覆盖容器路径——图片格式走 convertImageBlob。
 */
export function buildConversionOptions(
  source: ConversionSource,
  request: MediaConversionRequest,
  target: BufferTarget,
): ConversionOptions {
  if (source.kind === "image" || isImageFormat(request.format)) {
    throw new Error(`buildConversionOptions 只处理媒体容器：${source.kind} → ${request.format}`);
  }
  return {
    input: new Input({ source: new BlobSource(source.blob), formats: ALL_FORMATS }),
    output: new Output({ format: containerFormat(request.format), target }),
    video: request.video,
    audio: request.audio,
    // discardedTracks/isValid 由上层显式处理，不打 console 警告。
    showWarnings: false,
  };
}

export interface MediaConversionProgress {
  /** 0–100 整数百分比。 */
  percent: number;
  /** mediabunny 回报的已处理输入时长（秒）。 */
  processedSeconds: number;
}

/** mediabunny onProgress(progress 0..1, processedTime s) → UI 百分比。 */
export function mapProgress(progress: number, processedTime: number): MediaConversionProgress {
  return {
    percent: Number.isFinite(progress) ? Math.min(100, Math.max(0, Math.round(progress * 100))) : 0,
    processedSeconds: Number.isFinite(processedTime) ? Math.max(0, processedTime) : 0,
  };
}

export type MediaConversionErrorKind = "canceled" | "invalid" | "unsupported" | "io" | "unknown";

/** 把转换链路抛出的错误归类成节点可展示的失败原因。 */
export function classifyConversionError(error: unknown): { kind: MediaConversionErrorKind; message: string } {
  if (error instanceof ConversionCanceledError) {
    return { kind: "canceled", message: "已取消转换" };
  }
  const message = error instanceof Error ? error.message : String(error);
  if (/isValid|valid conversion/i.test(message)) {
    return { kind: "invalid", message: message || "输入不满足转换条件" };
  }
  if (/codec|decode|encode|demux|mux|format|support/i.test(message)) {
    return { kind: "unsupported", message: message || "编码器或格式不受支持" };
  }
  if (error instanceof TypeError || /fetch|network|load|read|blob/i.test(message)) {
    return { kind: "io", message: message || "读取输入媒体失败" };
  }
  return { kind: "unknown", message: message || "转换失败" };
}

const DISCARD_REASON_LABELS: Record<DiscardedTrack["reason"], string> = {
  discarded_by_user: "已被丢弃",
  max_track_count_reached: "输出格式轨道数超限",
  max_track_count_of_type_reached: "输出格式不支持该轨道类型",
  unknown_source_codec: "无法识别输入编码",
  undecodable_source_codec: "当前浏览器无法解码输入编码",
  no_encodable_target_codec: "目标格式无可编码编码器",
};

/** Conversion.discardedTracks → 人类可读原因列表（isValid 为 false 时的失败详情）。 */
export function describeDiscardedTracks(tracks: readonly DiscardedTrack[]): string {
  const reasons = tracks.map((t) => DISCARD_REASON_LABELS[t.reason] ?? t.reason);
  return [...new Set(reasons)].join("、");
}

/**
 * 执行转换并接线取消：signal 既作 mediabunny pauseSignal（暂停），又触发
 * conversion.cancel() 使 execute 抛 ConversionCanceledError——用户语义只有取消。
 */
export async function executeMediaConversion(
  conversion: Pick<Conversion, "execute" | "cancel">,
  signal?: AbortSignal,
): Promise<void> {
  const onAbort = () => void conversion.cancel();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    await conversion.execute(signal ? { pauseSignal: signal } : undefined);
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}

const IMAGE_MIME: Record<ImageOutputFormatId, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/** 单图重编码：createImageBitmap 解码 → OffscreenCanvas 按目标 MIME 出 Blob。 */
export async function convertImageBlob(
  blob: Blob,
  format: ImageOutputFormatId,
  quality?: number,
): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建图片转换画布");
    ctx.drawImage(bitmap, 0, 0);
    return await canvas.convertToBlob({ type: IMAGE_MIME[format], quality });
  } finally {
    bitmap.close();
  }
}

/** 结果文件名：沿用输入主名换扩展名；无输入名时给中性主名。 */
export function conversionOutputName(inputName: string | undefined, extension: string): string {
  const base = (inputName ?? "").replace(/\.[^./\\]+$/, "").trim() || "converted";
  return `${base}.${extension}`;
}

/** content.data.input 读取：整合任务把连线解析出的上游媒体写在这里。 */
export function readConversionInput(node: WorkflowNode): { kind: ConversionInputKind; url: string; name?: string } | null {
  const data = node.content?.kind === "media-conversion" ? node.content.data : undefined;
  const input = data?.input;
  if (!input || typeof input !== "object") return null;
  const { kind, url, name } = input as Record<string, unknown>;
  if ((kind !== "image" && kind !== "video") || typeof url !== "string" || !url) return null;
  return { kind, url, name: typeof name === "string" ? name : undefined };
}

/** 本地直选文件的输入 kind 判定：按 MIME 前缀，媒体扩展名兜底（空 type 的常见兜底）。 */
export function sourceKindForFile(file: File): ConversionInputKind | null {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (/\.(mp4|webm|mov|mkv|avi|m4v)$/i.test(file.name)) return "video";
  if (/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)) return "image";
  return null;
}
