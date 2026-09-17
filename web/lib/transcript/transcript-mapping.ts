/**
 * 文本偏移 ↔ 时间区间双向映射（E2b 词↔clip 高亮联动、文本选区剪辑的地基）。
 * 规范文本（canonical text）由文档确定性导出：
 *   词间 " "，句间 " "，段间 "\n\n"——所有文本偏移均指这份规范文本。
 * 偏移为半开区间 [start, end)（字符串下标，与 UI selection 一致）。
 */
import type { TimeRange, TranscriptDoc, TranscriptWord } from "./transcript-model";

export const TRANSCRIPT_WORD_JOINER = " ";
export const TRANSCRIPT_SENTENCE_JOINER = " ";
export const TRANSCRIPT_PARAGRAPH_JOINER = "\n\n";

/** 半开文本偏移区间 [start, end)。 */
export interface TextRange {
  start: number;
  end: number;
}

export interface TranscriptWordLocation {
  paragraphIndex: number;
  sentenceIndex: number;
  wordIndex: number;
  word: TranscriptWord;
  /** 词在规范文本中的起始偏移（含）。 */
  startOffset: number;
  /** 词在规范文本中的结束偏移（不含）。 */
  endOffset: number;
}

export interface TranscriptTextIndex {
  text: string;
  /** 按 startOffset 升序（与文档顺序一致）。 */
  words: TranscriptWordLocation[];
}

/** 一次性构建规范文本 + 词偏移索引（mapping/ops/filler 共用入口）。 */
export function buildTranscriptTextIndex(doc: TranscriptDoc): TranscriptTextIndex {
  const parts: string[] = [];
  const words: TranscriptWordLocation[] = [];
  let offset = 0;
  const push = (chunk: string) => {
    parts.push(chunk);
    offset += chunk.length;
  };
  doc.paragraphs.forEach((paragraph, paragraphIndex) => {
    if (paragraphIndex > 0) push(TRANSCRIPT_PARAGRAPH_JOINER);
    paragraph.sentences.forEach((sentence, sentenceIndex) => {
      if (sentenceIndex > 0) push(TRANSCRIPT_SENTENCE_JOINER);
      sentence.words.forEach((word, wordIndex) => {
        if (wordIndex > 0) push(TRANSCRIPT_WORD_JOINER);
        const startOffset = offset;
        push(word.text);
        words.push({ paragraphIndex, sentenceIndex, wordIndex, word, startOffset, endOffset: offset });
      });
    });
  });
  return { text: parts.join(""), words };
}

/** 规范文本全文（编辑/选区作用的文本面）。 */
export function transcriptText(doc: TranscriptDoc): string {
  return buildTranscriptTextIndex(doc).text;
}

const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) => aStart < bEnd && aEnd > bStart;

/** 文本偏移命中的词；落在连接符/边界外时返回 null。 */
export function wordLocationAtOffset(index: TranscriptTextIndex, offset: number): TranscriptWordLocation | null {
  for (const location of index.words) {
    if (offset >= location.startOffset && offset < location.endOffset) return location;
    if (location.startOffset > offset) break;
  }
  return null;
}

/** 时间点命中的词（半开 [startMs,endMs)；端点落在下一词归下一词）。 */
export function wordLocationAtTime(index: TranscriptTextIndex, ms: number): TranscriptWordLocation | null {
  for (const location of index.words) {
    if (ms >= location.word.startMs && ms < location.word.endMs) return location;
    if (location.word.startMs > ms) break;
  }
  return null;
}

/** 与文本区间 [start,end) 相交的全部词（空区间不命中任何词）。 */
export function wordsInTextRange(index: TranscriptTextIndex, start: number, end: number): TranscriptWordLocation[] {
  if (start >= end) return [];
  return index.words.filter((location) => overlaps(location.startOffset, location.endOffset, start, end));
}

/** 与时间区间 [startMs,endMs) 相交的全部词。 */
export function wordsInTimeRange(index: TranscriptTextIndex, startMs: number, endMs: number): TranscriptWordLocation[] {
  if (startMs >= endMs) return [];
  return index.words.filter((location) => overlaps(location.word.startMs, location.word.endMs, startMs, endMs));
}

/**
 * 把任意文本选区吸附到词边界：覆盖全部相交词的最小文本区间。
 * 选区未命中任何词（纯空白/连接符/空区间）返回 null。
 */
export function snapTextRangeToWords(index: TranscriptTextIndex, start: number, end: number): TextRange | null {
  const hit = wordsInTextRange(index, start, end);
  if (hit.length === 0) return null;
  return { start: hit[0].startOffset, end: hit[hit.length - 1].endOffset };
}

/**
 * 文本区间 → 时间区间序列：覆盖区间内的词的时间并集（相接/重叠才合并，保留空隙）。
 * 用于「选中即所见」高亮与删词离剪的 cut 区间来源。
 */
export function timeRangesForTextRange(index: TranscriptTextIndex, start: number, end: number): TimeRange[] {
  const hit = wordsInTextRange(index, start, end);
  return mergeTimeRanges(hit.map((location) => ({ startMs: location.word.startMs, endMs: location.word.endMs })));
}

/**
 * 时间区间 → 文本区间：覆盖全部相交词的最小文本范围（min startOffset ~ max endOffset）。
 * 播放头/clip 选中 → 文档高亮。无相交词返回 null。
 */
export function textRangeForTimeRange(index: TranscriptTextIndex, startMs: number, endMs: number): TextRange | null {
  const hit = wordsInTimeRange(index, startMs, endMs);
  if (hit.length === 0) return null;
  let start = hit[0].startOffset;
  let end = hit[0].endOffset;
  for (const location of hit) {
    if (location.startOffset < start) start = location.startOffset;
    if (location.endOffset > end) end = location.endOffset;
  }
  return { start, end };
}

/** 时间区间并集：排序后合并相接（next.startMs <= cur.endMs）区间，保留真实空隙。 */
export function mergeTimeRanges(ranges: readonly TimeRange[]): TimeRange[] {
  const sorted = [...ranges].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const merged: TimeRange[] = [];
  for (const range of sorted) {
    if (range.endMs <= range.startMs) continue;
    const last = merged[merged.length - 1];
    if (last && range.startMs <= last.endMs) {
      if (range.endMs > last.endMs) last.endMs = range.endMs;
    } else {
      merged.push({ startMs: range.startMs, endMs: range.endMs });
    }
  }
  return merged;
}
