import { ALL_FORMATS, CanvasSink, Input, UrlSource } from "mediabunny";

/**
 * 视频帧提取（P-backlog Retake）：mediabunny CanvasSink 解码指定时间点的帧。
 * 与剪辑器导出同一解码产线（零服务器）；0→末帧用于续拍/首尾帧重拍。
 * ponytail: 每次调用完整开 Input——Retake 是低频动作，不值得常驻解码器。
 */
export async function extractVideoFrame(videoUrl: string, atSeconds?: number): Promise<Blob> {
  const blobs = await extractVideoFrames(videoUrl, atSeconds == null ? [] : [atSeconds]);
  return blobs[0]!;
}

/** 逐帧拉片抽帧规格："endpoints"=首尾两帧；否则按间隔秒数均匀取帧。 */
export type FrameStripSpec = "endpoints" | number;

/** 单条视频拉片抽帧上限——节点 urls 画廊与上传成本的硬顶。 */
export const FRAME_STRIP_MAX = 12;

/**
 * 拉片时间戳计算（纯函数，便于测试）：endpoints → [0, 尾帧]；
 * interval → 0 起每 interval 秒一帧，恒含尾帧，上限 FRAME_STRIP_MAX。
 */
export function frameStripTimestamps(durationSeconds: number, spec: FrameStripSpec): number[] {
  const end = Math.max(0, durationSeconds - 0.05);
  if (durationSeconds <= 0 || end <= 0) return [0];
  if (spec === "endpoints") return end > 0.1 ? [0, end] : [0];
  const interval = Math.max(0.1, spec);
  const stamps: number[] = [];
  for (let t = 0; t < end - 0.05 && stamps.length < FRAME_STRIP_MAX; t += interval) stamps.push(t);
  if (!stamps.length || end - stamps[stamps.length - 1]! > interval * 0.5) {
    if (stamps.length < FRAME_STRIP_MAX) stamps.push(end);
    else stamps[FRAME_STRIP_MAX - 1] = end;
  }
  return stamps;
}

type VideoTrack = NonNullable<Awaited<ReturnType<Input["getPrimaryVideoTrack"]>>>;

/** 解码指定时间戳集 → JPEG Blob 列表（单次 sink 顺序产出）。 */
async function decodeFrames(videoTrack: VideoTrack, targets: number[]): Promise<Blob[]> {
  const sink = new CanvasSink(videoTrack, { poolSize: 1 });
  const blobs: Blob[] = [];
  for await (const wrapped of sink.canvasesAtTimestamps(targets)) {
    if (!wrapped) continue;
    const source = wrapped.canvas;
    const out = document.createElement("canvas");
    out.width = source.width;
    out.height = source.height;
    out.getContext("2d")!.drawImage(source, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) throw new Error("帧转换失败");
    blobs.push(blob);
  }
  if (!blobs.length) throw new Error("未能解码出帧");
  return blobs;
}

/**
 * 批量抽帧：单次开 Input 解多个时间点（Retake ③/逐帧拉片共用产线）。
 * timestamps 为空 = 尾帧。解码产物统一转 JPEG Blob。
 */
export async function extractVideoFrames(videoUrl: string, timestamps: number[]): Promise<Blob[]> {
  const input = new Input({ formats: [...ALL_FORMATS], source: new UrlSource(videoUrl) });
  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) throw new Error("素材没有视频轨");
    const duration = await videoTrack.computeDuration();
    const clamp = (t: number) => Math.min(Math.max(t, 0), Math.max(0, duration - 0.05));
    const targets = (timestamps.length ? timestamps : [duration - 0.05]).map(clamp);
    return await decodeFrames(videoTrack, targets);
  } finally {
    input.dispose();
  }
}

/** 逐帧拉片：按 spec（"endpoints" | 间隔秒数）抽整段视频 → JPEG Blob 列表。 */
export async function extractVideoFrameStrip(videoUrl: string, spec: FrameStripSpec): Promise<Blob[]> {
  const input = new Input({ formats: [...ALL_FORMATS], source: new UrlSource(videoUrl) });
  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) throw new Error("素材没有视频轨");
    const duration = await videoTrack.computeDuration();
    return await decodeFrames(videoTrack, frameStripTimestamps(duration, spec));
  } finally {
    input.dispose();
  }
}
