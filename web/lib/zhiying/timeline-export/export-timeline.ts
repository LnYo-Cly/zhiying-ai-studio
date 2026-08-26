// 浏览器内时间线 → MP4 导出：mediabunny 读源/封装 + WebCodecs 硬编，零服务器。
// 视频经 CanvasSink 解码缩放，在合成 canvas 上做 cut/dissolve，CanvasSource 逐帧编码；
// 音频经 AudioBufferSink 解码，OfflineAudioContext 原生混音（增益/循环/重采样交给平台）。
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
import type { WrappedAudioBuffer, WrappedCanvas } from "mediabunny";

export const EXPORT_FPS = 30;

// 类型镜像：与 components/canvas/script/smart-clip/timeline-model.ts 结构兼容（多出的 id/version 等字段可直传），
// 集成时可统一改为 import 该模块。inPoint/outPoint 单位秒，transitionMs/offsetMs 单位毫秒。
export type TimelineTransitionKind = "cut" | "dissolve";
export type TimelineAudioClip = { srcUrl: string; volume: number; loop: boolean; offsetMs: number };
export type TimelineClip = {
  assetId: string;
  srcUrl: string;
  inPoint: number;
  outPoint: number;
  transitionOut: TimelineTransitionKind;
  transitionMs: number;
  title?: string;
};
export type TimelineProject = {
  aspectRatio: "16:9" | "9:16" | "1:1" | "4:3" | "3:4";
  clips: TimelineClip[];
  bgm?: TimelineAudioClip;
};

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

type LaidOutClip = { clip: TimelineClip; startG: number; endG: number; fadeIn: number };
type AudioPlacement = { buffer: AudioBuffer; at: number; gain: number };
type ClipProducer = { laid: LaidOutClip; input: Input; nextCanvas: () => Promise<WrappedCanvas | null> };

/** 顺序布局：dissolve 转场让下一 clip 提前进入形成重叠，总时长 = Σ时长 - Σ重叠。 */
function layoutTimeline(clips: TimelineClip[]): { laid: LaidOutClip[]; totalDuration: number } {
  const durationOf = (clip: TimelineClip) => Math.max(0, clip.outPoint - clip.inPoint);
  const joints = clips.slice(0, -1).map((clip, i) => {
    const dissolve = clip.transitionOut === "dissolve" ? Math.max(0, clip.transitionMs) / 1000 : 0;
    return Math.min(dissolve, durationOf(clip), durationOf(clips[i + 1]));
  });
  const laid: LaidOutClip[] = [];
  let cursor = 0;
  clips.forEach((clip, i) => {
    const startG = Math.max(0, cursor - (i > 0 ? joints[i - 1] : 0));
    laid.push({ clip, startG, endG: startG + durationOf(clip), fadeIn: i > 0 ? joints[i - 1] : 0 });
    cursor = startG + durationOf(clip);
  });
  return { laid, totalDuration: laid.length ? laid[laid.length - 1].endG : 0 };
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

/** 打开单个 clip 的解码产线：CanvasSink 负责解码 + contain 缩放/衬边到目标画幅。 */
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

/** 音频先行串行收集：每 clip 原声按 (inPoint, outPoint) 裁剪落到全片时间轴，Input 用完即关。 */
async function collectTimelineAudio(laid: LaidOutClip[], totalDuration: number, bgm?: TimelineAudioClip): Promise<AudioPlacement[]> {
  const placements: AudioPlacement[] = [];
  for (const { clip, startG } of laid) {
    const input = new Input({ formats: [...ALL_FORMATS], source: new UrlSource(clip.srcUrl) });
    try {
      const track = await input.getPrimaryAudioTrack();
      if (!track) continue;
      for await (const wrapped of new AudioBufferSink(track).buffers(clip.inPoint, clip.outPoint)) {
        placements.push({ buffer: wrapped.buffer, at: startG + Math.max(0, wrapped.timestamp - clip.inPoint), gain: 1 });
      }
    } finally {
      input.dispose();
    }
  }
  if (bgm) placements.push(...(await collectBgmPlacements(bgm, totalDuration)));
  return placements;
}

/** BGM 整轨解码后按 loop 平铺到总时长；volume 走混音增益。 */
async function collectBgmPlacements(bgm: TimelineAudioClip, totalDuration: number): Promise<AudioPlacement[]> {
  const input = new Input({ formats: [...ALL_FORMATS], source: new UrlSource(bgm.srcUrl) });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) return [];
    const chunks: WrappedAudioBuffer[] = [];
    for await (const wrapped of new AudioBufferSink(track).buffers()) chunks.push(wrapped);
    if (!chunks.length) return [];
    const bgmDuration = chunks[chunks.length - 1].timestamp + chunks[chunks.length - 1].buffer.duration;
    if (bgmDuration <= 0) return [];
    const base = bgm.offsetMs / 1000;
    const placements: AudioPlacement[] = [];
    for (let lap = 0; bgm.loop || lap === 0; lap++) {
      const lapStart = base + lap * bgmDuration;
      if (lapStart >= totalDuration) break;
      for (const chunk of chunks) {
        placements.push({ buffer: chunk.buffer, at: lapStart + chunk.timestamp, gain: bgm.volume });
      }
    }
    return placements;
  } finally {
    input.dispose();
  }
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
 * 把时间线项目合成为 MP4 Blob（video/mp4）。
 * 内存纪律：音频先串行收集（单 Input）；视频逐帧推进，常态只持 1 路 Input，
 * dissolve 重叠区间最多 2 路，clip 结束立即 dispose。
 */
export async function exportTimeline(
  project: TimelineProject,
  onProgress?: (progress: ExportProgress) => void,
  options: ExportOptions = {},
): Promise<Blob> {
  if (!project.clips.length) throw new Error("时间线没有任何 clip，无法导出");
  const { width, height } = resolveDimensions(project.aspectRatio, options.resolution ?? "720p");
  const { laid, totalDuration } = layoutTimeline(project.clips);
  const totalFrames = Math.max(1, Math.round(totalDuration * EXPORT_FPS));
  const emit = (phase: ExportProgress["phase"], percent: number) =>
    onProgress?.({ phase, percent: Math.min(100, Math.round(percent)) });

  emit("audio", 0);
  const placements = await collectTimelineAudio(laid, totalDuration, project.bgm);
  const mixedAudio = await renderMixedAudio(placements, totalDuration);
  emit("audio", 10);

  const canvas = createCompositeCanvas(width, height);
  const ctx = canvas.getContext("2d");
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

  const open: ClipProducer[] = [];
  const disposeOpen = () => {
    for (const producer of open.splice(0)) producer.input.dispose();
  };
  try {
    await output.start();
    if (audioSource && mixedAudio) await audioSource.add(mixedAudio);
    emit("video", 10);

    let nextIdx = 0;
    for (let frame = 0; frame < totalFrames; frame++) {
      const t = frame / EXPORT_FPS;
      for (let i = open.length - 1; i >= 0; i--) {
        if (t >= open[i].laid.endG - 1e-6) open.splice(i, 1)[0].input.dispose();
      }
      while (nextIdx < laid.length && laid[nextIdx].startG <= t + 1e-6) {
        open.push(await openClipProducer(laid[nextIdx++], width, height));
      }
      // 合成本帧：黑底 → 按时间轴顺序叠画；dissolve 入场 clip 的 alpha 随 fadeIn 进度上升。
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);
      for (const producer of open) {
        const wrapped = await producer.nextCanvas();
        if (!wrapped) continue;
        const { startG, fadeIn } = producer.laid;
        const fading = fadeIn > 0 && t < startG + fadeIn;
        ctx.globalAlpha = fading ? Math.min(1, Math.max(0, (t - startG) / fadeIn)) : 1;
        ctx.drawImage(wrapped.canvas, 0, 0, width, height);
      }
      ctx.globalAlpha = 1;
      await videoSource.add(t, 1 / EXPORT_FPS);
      emit("video", 10 + ((frame + 1) / totalFrames) * 75);
    }
    disposeOpen();

    videoSource.close();
    audioSource?.close();
    emit("finalize", 90);
    await output.finalize();
  } catch (error) {
    disposeOpen();
    await output.cancel().catch(() => undefined);
    throw error;
  }
  emit("finalize", 100);
  return new Blob([target.buffer!], { type: "video/mp4" });
}
