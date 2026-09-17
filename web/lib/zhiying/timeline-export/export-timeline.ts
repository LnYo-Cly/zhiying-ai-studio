// 浏览器内时间线 → MP4 导出（v2 tracks 模型）：mediabunny 读源/封装 + WebCodecs 硬编，零服务器。
// 视频多轨合成：每帧按 videoStackAt 轨序自下而上叠画（dissolve 透明度由模型计算）；
// 静帧 clip（mediaType=image）走 createImageBitmap + contain 绘制；字幕轨文本烧入画面底部。
// 音频：video 轨 clip 原声（轨静音/隐藏跳过）+ audio 轨 clip（gain=clip.volume），
// OfflineAudioContext 原生混音（重采样/声道归一交给平台）。
import {
  ALL_FORMATS,
  AudioBufferSink,
  AudioBufferSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  UrlSource,
} from "mediabunny";
import type { WrappedCanvas } from "mediabunny";
import {
  captionAt,
  clipEnd,
  timelineDuration,
  videoStackAt,
  type TimelineProject,
  type TrackClip,
} from "@/components/canvas/script/smart-clip/timeline-model";

export const EXPORT_FPS = 30;

export type ExportProgress = { phase: "audio" | "video" | "finalize"; percent: number };
export type ExportOptions = { resolution?: "720p" | "1080p" };

/** WebCodecs H.264 + AAC 能力探测——浏览器导出的硬门槛。 */
export async function canExportInBrowser(): Promise<boolean> {
  if (typeof VideoEncoder === "undefined" || typeof AudioEncoder === "undefined") return false;
  try {
    const [video, audio] = await Promise.all([
      VideoEncoder.isConfigSupported({ codec: "avc1.42001f", width: 1280, height: 720, framerate: 30 }),
      AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 128_000 }),
    ]);
    return video.supported === true && audio.supported === true;
  } catch {
    return false;
  }
}

type LaidOutClip = { clip: TrackClip; trackIndex: number; startG: number; endG: number };
type AudioPlacement = { buffer: AudioBuffer; at: number; gain: number };
type ClipProducer = { laid: LaidOutClip; input: Input; nextCanvas: () => Promise<WrappedCanvas | null> };

/** 参与画面合成的 video clip：未隐藏 video 轨上的全部 clip，按 start 全局排序（轨序记 trackIndex 供叠画序）。 */
function collectVideoClips(project: TimelineProject): LaidOutClip[] {
  const out: LaidOutClip[] = [];
  project.tracks.forEach((track, trackIndex) => {
    if (track.kind !== "video" || track.hidden) return;
    for (const clip of track.clips) out.push({ clip, trackIndex, startG: clip.start, endG: clipEnd(clip) });
  });
  return out.sort((a, b) => a.startG - b.startG);
}

/** 画幅 → 输出像素（720p 档短边 720、1080p 档短边 1080，偶数对齐）。 */
function resolveDimensions(aspectRatio: TimelineProject["aspectRatio"], resolution: ExportOptions["resolution"]) {
  const short = resolution === "1080p" ? 1080 : 720;
  const long = resolution === "1080p" ? 1920 : 1280;
  const table: Record<TimelineProject["aspectRatio"], { width: number; height: number }> = {
    "16:9": { width: long, height: short },
    "9:16": { width: short, height: long },
    "1:1": { width: short, height: short },
    "4:3": { width: Math.round((short * 4) / 3), height: short },
    "3:4": { width: short, height: Math.round((short * 4) / 3) },
  };
  return table[aspectRatio];
}

function createCompositeCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** 打开单个视频 clip 的解码产线：CanvasSink 负责解码 + contain 缩放/衬边到目标画幅。 */
async function openClipProducer(laid: LaidOutClip, width: number, height: number): Promise<ClipProducer> {
  const input = new Input({ formats: [...ALL_FORMATS], source: new UrlSource(laid.clip.srcUrl) });
  const videoTrack = await input.getPrimaryVideoTrack();
  if (!videoTrack) {
    input.dispose();
    throw new Error(`素材没有视频轨：${laid.clip.title || laid.clip.assetId}`);
  }
  const sink = new CanvasSink(videoTrack, { width, height, fit: "contain", poolSize: 2 });
  const timestamps: number[] = [];
  for (let f = Math.ceil(laid.startG * EXPORT_FPS - 1e-6); f < Math.ceil(laid.endG * EXPORT_FPS - 1e-6); f++) {
    timestamps.push(laid.clip.inPoint + (f / EXPORT_FPS - laid.startG));
  }
  const iterator = sink.canvasesAtTimestamps(timestamps);
  return {
    laid,
    input,
    nextCanvas: async () => {
      const result = await iterator.next();
      return result.done ? null : result.value;
    },
  };
}

/** 静帧 clip：fetch + createImageBitmap 解码一次，存活期整段窗口内重画。 */
async function loadImageFrame(clip: TrackClip): Promise<ImageBitmap> {
  const response = await fetch(clip.srcUrl);
  if (!response.ok) throw new Error(`静帧素材读取失败：${clip.title || clip.assetId}`);
  return createImageBitmap(await response.blob());
}

/** 静帧 contain 绘制（与 CanvasSink fit:"contain" 同款衬边逻辑）。 */
function drawContain(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, image: CanvasImageSource, srcW: number, srcH: number, width: number, height: number) {
  const scale = Math.min(width / srcW, height / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
}

/** 字幕烧入占位：底部居中白字 + 半透明底条（与预览 caption 层同位置）。 */
function drawCaption(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, text: string, width: number, height: number) {
  const fontSize = Math.max(16, Math.round(height / 18));
  ctx.font = `${fontSize}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const metrics = ctx.measureText(text);
  const padX = fontSize * 0.6;
  const padY = fontSize * 0.35;
  const boxW = Math.min(width * 0.92, metrics.width + padX * 2);
  const boxH = fontSize + padY * 2;
  const x = width / 2;
  const y = height - boxH / 2 - Math.round(height / 22);
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(x - boxW / 2, y - boxH / 2, boxW, boxH);
  ctx.fillStyle = "#fff";
  ctx.fillText(text, x, y, width * 0.9);
}

/** 音频先行串行收集：video 轨 clip 原声（轨静音/隐藏跳过）+ audio 轨 clip（gain=volume）。 */
async function collectTimelineAudio(project: TimelineProject): Promise<AudioPlacement[]> {
  const placements: AudioPlacement[] = [];
  for (const track of project.tracks) {
    if (track.kind === "video" && (track.muted || track.hidden)) continue;
    if (track.kind === "audio" && track.muted) continue;
    if (track.kind !== "video" && track.kind !== "audio") continue;
    for (const clip of track.clips) {
      if (track.kind === "video" && clip.mediaType === "image") continue; // 静帧无音轨
      if (!clip.srcUrl) continue;
      const input = new Input({ formats: [...ALL_FORMATS], source: new UrlSource(clip.srcUrl) });
      try {
        const audioTrack = await input.getPrimaryAudioTrack();
        if (!audioTrack) continue;
        const gain = track.kind === "audio" ? (clip.volume ?? 1) : 1;
        for await (const wrapped of new AudioBufferSink(audioTrack).buffers(clip.inPoint, clip.outPoint)) {
          placements.push({ buffer: wrapped.buffer, at: clip.start + Math.max(0, wrapped.timestamp - clip.inPoint), gain });
        }
      } finally {
        input.dispose();
      }
    }
  }
  return placements;
}

/** 离线渲染混音：所有 placement 一次合成，重采样/声道归一由 Web Audio 处理。 */
function renderMixedAudio(placements: AudioPlacement[], durationSec: number): Promise<AudioBuffer | null> {
  if (!placements.length || durationSec <= 0) return Promise.resolve(null);
  const sampleRate = 48000;
  const ctx = new OfflineAudioContext(2, Math.ceil(durationSec * sampleRate), sampleRate);
  for (const placement of placements) {
    const source = ctx.createBufferSource();
    source.buffer = placement.buffer;
    const gain = ctx.createGain();
    gain.gain.value = placement.gain;
    source.connect(gain);
    gain.connect(ctx.destination);
    if (placement.at < durationSec) source.start(placement.at);
  }
  return ctx.startRendering();
}

/**
 * 把 v2 时间线项目合成为 MP4 Blob（video/mp4）。
 * 内存纪律：音频先串行收集（单 Input）；视频逐帧推进，常态每 clip 只持 1 路 Input，
 * 同帧多轨/dissolve 重叠按栈内 clip 数开启，clip 结束立即 dispose。
 * 注意：v2 没有 BGM loop 语义——role="bgm" 的音频 clip 按普通 clip 只播一遍。
 */
export async function exportTimeline(
  project: TimelineProject,
  onProgress?: (progress: ExportProgress) => void,
  options: ExportOptions = {},
): Promise<Blob> {
  const videoClips = collectVideoClips(project);
  if (!videoClips.length) throw new Error("时间线没有任何画面 clip，无法导出");
  const totalDuration = timelineDuration(project);
  const { width, height } = resolveDimensions(project.aspectRatio, options.resolution ?? "720p");
  const totalFrames = Math.max(1, Math.ceil(totalDuration * EXPORT_FPS));
  const emit = (phase: ExportProgress["phase"], percent: number) =>
    onProgress?.({ phase, percent: Math.min(100, Math.round(percent)) });

  emit("audio", 0);
  const placements = await collectTimelineAudio(project);
  const mixedAudio = await renderMixedAudio(placements, totalDuration);
  emit("audio", 10);

  const canvas = createCompositeCanvas(width, height);
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error("无法创建 2D 合成上下文");
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const videoSource = new CanvasSource(canvas, {
    codec: "avc",
    quality: new Quality({ bitrate: width >= 1920 ? 8_000_000 : 5_000_000 }),
    hardwareAcceleration: "prefer-hardware",
  });
  output.addVideoTrack(videoSource, { frameRate: EXPORT_FPS });
  let audioSource: AudioBufferSource | null = null;
  if (mixedAudio) {
    audioSource = new AudioBufferSource({ codec: "aac", quality: new Quality({ bitrate: 128_000 }) });
    output.addAudioTrack(audioSource);
  }

  /** 开着的帧产线：视频 clip → CanvasSink 迭代器；静帧 → ImageBitmap（带 endG 供回收）。 */
  const producers = new Map<string, ClipProducer>();
  const images = new Map<string, { bitmap: ImageBitmap; endG: number }>();
  const disposeAll = () => {
    for (const producer of producers.values()) producer.input.dispose();
    producers.clear();
    images.clear();
  };
  try {
    await output.start();
    if (audioSource && mixedAudio) await audioSource.add(mixedAudio);
    emit("video", 10);

    let nextIdx = 0;
    for (let frame = 0; frame < totalFrames; frame++) {
      const t = frame / EXPORT_FPS;
      for (const [id, producer] of producers) {
        if (t >= producer.laid.endG - 1e-6) { producer.input.dispose(); producers.delete(id); }
      }
      for (const [id, entry] of images) {
        if (t >= entry.endG - 1e-6) images.delete(id);
      }
      while (nextIdx < videoClips.length && videoClips[nextIdx].startG <= t + 1e-6) {
        const laid = videoClips[nextIdx++];
        if (laid.clip.mediaType === "image") images.set(laid.clip.id, { bitmap: await loadImageFrame(laid.clip), endG: laid.endG });
        else producers.set(laid.clip.id, await openClipProducer(laid, width, height));
      }
      // 合成本帧：先消耗每个开着产线的本帧画布（迭代器与帧一一对应，opacity=0 也必须消耗，
      // 否则后续画面整体前移一帧），再按 videoStackAt 轨序自下而上叠画，最后字幕烧入。
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);
      const frameCanvases = new Map<string, WrappedCanvas["canvas"]>();
      for (const [id, producer] of producers) {
        const wrapped = await producer.nextCanvas();
        if (wrapped) frameCanvases.set(id, wrapped.canvas);
      }
      for (const item of videoStackAt(project, t)) {
        const bitmap = images.get(item.clip.id)?.bitmap;
        const frameCanvas = frameCanvases.get(item.clip.id);
        if (!bitmap && !frameCanvas) continue;
        ctx.globalAlpha = Math.min(1, Math.max(0, item.opacity));
        if (bitmap) drawContain(ctx, bitmap, bitmap.width, bitmap.height, width, height);
        else ctx.drawImage(frameCanvas!, 0, 0, width, height);
      }
      ctx.globalAlpha = 1;
      const caption = captionAt(project, t);
      if (caption?.text) drawCaption(ctx, caption.text, width, height);
      await videoSource.add(t, 1 / EXPORT_FPS);
      emit("video", 10 + ((frame + 1) / totalFrames) * 75);
    }
    disposeAll();

    videoSource.close();
    audioSource?.close();
    emit("finalize", 90);
    await output.finalize();
  } catch (error) {
    disposeAll();
    await output.cancel().catch(() => undefined);
    throw error;
  }
  emit("finalize", 100);
  return new Blob([target.buffer!], { type: "video/mp4" });
}
