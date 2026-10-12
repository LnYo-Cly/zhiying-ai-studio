import type { TranscriptSegment } from "./transcription";

/** 秒 → SRT 时间戳（HH:MM:SS,mmm），负数按 0 计。 */
export function formatSrtTimestamp(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const millis = Math.floor((clamped % 1) * 1000);
  const pad = (value: number, width: number) => String(value).padStart(width, "0");
  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(secs, 2)},${pad(millis, 3)}`;
}

/** 转写段 → 标准 SRT 文本（序号从 1 起，含说话人前缀时拼进行首）。 */
export function serializeSrt(segments: TranscriptSegment[]): string {
  return segments.map((segment, index) => {
    const text = segment.speaker ? `${segment.speaker}：${segment.text}` : segment.text;
    return `${index + 1}\n${formatSrtTimestamp(segment.start)} --> ${formatSrtTimestamp(segment.end)}\n${text}`;
  }).join("\n\n").concat(segments.length ? "\n" : "");
}
