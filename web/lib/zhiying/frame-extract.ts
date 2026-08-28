import { ALL_FORMATS, CanvasSink, Input, UrlSource } from "mediabunny";

/**
 * 视频帧提取（P-backlog Retake）：mediabunny CanvasSink 解码指定时间点的帧。
 * 与剪辑器导出同一解码产线（零服务器）；0→末帧用于续拍/首尾帧重拍。
 * ponytail: 每次调用完整开 Input——Retake 是低频动作，不值得常驻解码器。
 */
export async function extractVideoFrame(videoUrl: string, atSeconds?: number): Promise<Blob> {
  const input = new Input({ formats: [...ALL_FORMATS], source: new UrlSource(videoUrl) });
  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) throw new Error("素材没有视频轨");
    const duration = await videoTrack.computeDuration();
    const at = Math.min(Math.max(atSeconds ?? duration - 0.05, 0), Math.max(0, duration - 0.05));
    const sink = new CanvasSink(videoTrack, { poolSize: 1 });
    const iterator = sink.canvasesAtTimestamps([at]);
    const result = await iterator.next();
    const wrapped = result.done ? null : result.value;
    if (!wrapped) throw new Error("未能解码出帧");
    const source = wrapped.canvas;
    const out = document.createElement("canvas");
    out.width = source.width;
    out.height = source.height;
    out.getContext("2d")!.drawImage(source, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) throw new Error("帧转换失败");
    return blob;
  } finally {
    input.dispose();
  }
}
