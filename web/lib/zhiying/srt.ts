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

/** SRT 时间戳（HH:MM:SS,mmm / HH:MM:SS.mmm / MM:SS,mmm）→ 秒数，无效返回 null。 */
export function parseSrtTimestamp(raw: string): number | null {
  const match = raw.trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})(?:[,.](\d{1,3}))?$/u);
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const millis = match[4] ? Number(match[4].padEnd(3, "0")) : 0;
  if (minutes >= 60 || seconds >= 60) return null;
  return Math.round((hours * 3600 + minutes * 60 + seconds + millis / 1000) * 1000) / 1000;
}

/** 转写段 → 标准 SRT 文本（序号从 1 起，含说话人前缀时拼进行首）。 */
export function serializeSrt(segments: TranscriptSegment[]): string {
  return segments.map((segment, index) => {
    const text = segment.speaker ? `${segment.speaker}：${segment.text}` : segment.text;
    return `${index + 1}\n${formatSrtTimestamp(segment.start)} --> ${formatSrtTimestamp(segment.end)}\n${text}`;
  }).join("\n\n").concat(segments.length ? "\n" : "");
}

/** 标准 SRT 文本 → 转写/字幕段列表（兼容 BOM、CRLF、逗号/句点毫秒与多行字幕）。 */
export function parseSrt(raw: string): TranscriptSegment[] {
  const normalized = raw.replace(/^\ufeff/u, "").replace(/\r\n?/gu, "\n").trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/u);
  const segments: TranscriptSegment[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((line) => line.trimEnd());
    const timingIndex = lines.findIndex((line) => line.includes("-->"));
    if (timingIndex < 0) continue;

    const timingParts = lines[timingIndex].split("-->");
    if (timingParts.length < 2) continue;

    const start = parseSrtTimestamp(timingParts[0]);
    // 兼容时间行尾部可能附带的 WebVTT 样式属性（如 align:start）
    const endToken = timingParts[1].trim().split(/\s+/u)[0] ?? "";
    const end = parseSrtTimestamp(endToken);
    if (start === null || end === null || end <= start) continue;

    const text = lines
      .slice(timingIndex + 1)
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n");
    if (!text) continue;

    segments.push({ id: `srt_${segments.length + 1}`, start, end, text });
  }

  return segments;
}
