/**
 * 转写文档纯数据模型：Doc → Paragraph（说话人）→ Sentence → Word（词级时间戳）三级结构。
 * 全纯函数、毫秒整数、零 UI/网络。时间不变量由 checkTranscriptDoc 体检；
 * 文本偏移 ↔ 时间映射在 transcript-mapping，编辑操作在 transcript-ops。
 */

export const TRANSCRIPT_SCHEMA_VERSION = 1 as const;

/** 词：转写最小编辑粒度（不做词级以下编辑）。startMs/endMs 为毫秒整数，endMs >= startMs。 */
export interface TranscriptWord {
  id: string;
  /** 词面文本；句读标点附着在词尾（如 "你好。" / "world."），词内不含首尾空白。 */
  text: string;
  startMs: number;
  endMs: number;
  /** ASR 置信度，0..1；无来源时归一为 1。 */
  confidence: number;
  /** 填充词标记位（transcript-filler 写入）：只标记不删除。 */
  filler?: boolean;
}

export interface TranscriptSentence {
  id: string;
  /** 至少 1 个词，按文档顺序排列。 */
  words: TranscriptWord[];
}

export interface TranscriptParagraph {
  id: string;
  /** 指向 doc.speakers 中已登记说话人。 */
  speakerId: string;
  /** 至少 1 句。 */
  sentences: TranscriptSentence[];
}

export interface TranscriptSpeaker {
  id: string;
  label: string;
}

export interface TranscriptDoc {
  schemaVersion: typeof TRANSCRIPT_SCHEMA_VERSION;
  id: string;
  title: string;
  /**
   * 源媒体总时长（毫秒整数）：keep/cut 指令序列的覆盖上界，
   * 必须 >= 文档内最大 endMs（允许尾部留白/无词段）。
   */
  durationMs: number;
  speakers: TranscriptSpeaker[];
  paragraphs: TranscriptParagraph[];
}

/** 半开时间区间 [startMs, endMs)，毫秒整数。 */
export interface TimeRange {
  startMs: number;
  endMs: number;
}

export interface TranscriptWordRef {
  word: TranscriptWord;
  paragraph: TranscriptParagraph;
  paragraphIndex: number;
  sentence: TranscriptSentence;
  sentenceIndex: number;
  wordIndex: number;
}

export function createTranscriptDoc(init: {
  id: string;
  title?: string;
  durationMs?: number;
  speakers?: TranscriptSpeaker[];
  paragraphs?: TranscriptParagraph[];
}): TranscriptDoc {
  return {
    schemaVersion: TRANSCRIPT_SCHEMA_VERSION,
    id: init.id,
    title: init.title ?? "",
    durationMs: init.durationMs ?? 0,
    speakers: init.speakers ?? [],
    paragraphs: init.paragraphs ?? [],
  };
}

/** 按文档顺序遍历全部词（paragraph → sentence → word）。 */
export function* iterTranscriptWords(doc: TranscriptDoc): Generator<TranscriptWordRef> {
  for (let paragraphIndex = 0; paragraphIndex < doc.paragraphs.length; paragraphIndex += 1) {
    const paragraph = doc.paragraphs[paragraphIndex];
    for (let sentenceIndex = 0; sentenceIndex < paragraph.sentences.length; sentenceIndex += 1) {
      const sentence = paragraph.sentences[sentenceIndex];
      for (let wordIndex = 0; wordIndex < sentence.words.length; wordIndex += 1) {
        yield { word: sentence.words[wordIndex], paragraph, paragraphIndex, sentence, sentenceIndex, wordIndex };
      }
    }
  }
}

export function transcriptWordCount(doc: TranscriptDoc): number {
  let count = 0;
  for (const _ref of iterTranscriptWords(doc)) count += 1;
  return count;
}

/** 文档内最大词 endMs；无词时为 0。注意与 doc.durationMs（媒体总长）区分。 */
export function transcriptContentEndMs(doc: TranscriptDoc): number {
  let end = 0;
  for (const ref of iterTranscriptWords(doc)) {
    if (ref.word.endMs > end) end = ref.word.endMs;
  }
  return end;
}

/** 段时间区间 = 首词 startMs → 末词 endMs；空段（非法文档）返回 null。 */
export function paragraphTimeRange(paragraph: TranscriptParagraph): TimeRange | null {
  let startMs: number | null = null;
  let endMs: number | null = null;
  for (const sentence of paragraph.sentences) {
    for (const word of sentence.words) {
      if (startMs === null || word.startMs < startMs) startMs = word.startMs;
      if (endMs === null || word.endMs > endMs) endMs = word.endMs;
    }
  }
  return startMs === null ? null : { startMs, endMs: endMs ?? startMs };
}

export interface TranscriptIssue {
  /** 机器可读码：如 "word.time.order"、"paragraph.speaker.missing"。 */
  code: string;
  /** 定位路径：如 "paragraphs[0].sentences[1].words[2]"。 */
  path: string;
  detail: string;
}

/**
 * 不变量体检：返回问题列表（空 = 健康）。
 * 检查：schemaVersion / id 唯一 / 层级非空 / 毫秒整数与顺序 / 置信度区间 /
 * speakerId 已登记 / durationMs 覆盖全部词。
 * 允许相邻词时间相接或轻微重叠（真实 ASR 输出），只要求 startMs 全文单调不减。
 */
export function checkTranscriptDoc(doc: TranscriptDoc): TranscriptIssue[] {
  const issues: TranscriptIssue[] = [];
  const push = (code: string, path: string, detail: string) => issues.push({ code, path, detail });

  if (doc.schemaVersion !== TRANSCRIPT_SCHEMA_VERSION) {
    push("doc.schemaVersion", "schemaVersion", `expected ${TRANSCRIPT_SCHEMA_VERSION}, got ${String(doc.schemaVersion)}`);
  }
  if (!doc.id) push("doc.id", "id", "doc id 为空");
  if (!Number.isInteger(doc.durationMs) || doc.durationMs < 0) {
    push("doc.durationMs", "durationMs", `durationMs 须为非负毫秒整数，got ${String(doc.durationMs)}`);
  }

  const speakerIds = new Set<string>();
  doc.speakers.forEach((speaker, index) => {
    if (!speaker.id) push("speaker.id", `speakers[${index}]`, "speaker id 为空");
    if (speakerIds.has(speaker.id)) push("speaker.id.dup", `speakers[${index}]`, `重复 speaker id "${speaker.id}"`);
    speakerIds.add(speaker.id);
  });

  const seenIds = new Set<string>();
  let prevStartMs = 0;
  doc.paragraphs.forEach((paragraph, pi) => {
    const pPath = `paragraphs[${pi}]`;
    if (seenIds.has(paragraph.id)) push("id.dup", pPath, `重复 id "${paragraph.id}"`);
    seenIds.add(paragraph.id);
    if (!speakerIds.has(paragraph.speakerId)) {
      push("paragraph.speaker.missing", pPath, `speakerId "${paragraph.speakerId}" 未登记`);
    }
    if (paragraph.sentences.length === 0) push("paragraph.empty", pPath, "段落无句子");
    paragraph.sentences.forEach((sentence, si) => {
      const sPath = `${pPath}.sentences[${si}]`;
      if (seenIds.has(sentence.id)) push("id.dup", sPath, `重复 id "${sentence.id}"`);
      seenIds.add(sentence.id);
      if (sentence.words.length === 0) push("sentence.empty", sPath, "句子无词");
      sentence.words.forEach((word, wi) => {
        const wPath = `${sPath}.words[${wi}]`;
        if (seenIds.has(word.id)) push("id.dup", wPath, `重复 id "${word.id}"`);
        seenIds.add(word.id);
        if (!word.text.trim()) push("word.text", wPath, "词文本为空或纯空白");
        if (word.text !== word.text.trim()) push("word.text", wPath, `词文本含首尾空白："${word.text}"`);
        if (!Number.isInteger(word.startMs) || !Number.isInteger(word.endMs)) {
          push("word.time.int", wPath, `时间须为毫秒整数：${word.startMs}~${word.endMs}`);
        }
        if (word.startMs < 0) push("word.time.negative", wPath, `startMs ${word.startMs} < 0`);
        if (word.endMs < word.startMs) {
          push("word.time.range", wPath, `endMs ${word.endMs} < startMs ${word.startMs}`);
        }
        if (word.startMs < prevStartMs) {
          push("word.time.order", wPath, `startMs ${word.startMs} 早于前词 ${prevStartMs}（须单调不减）`);
        }
        prevStartMs = word.startMs;
        if (word.endMs > doc.durationMs) {
          push("word.time.duration", wPath, `endMs ${word.endMs} 超出 durationMs ${doc.durationMs}`);
        }
        if (word.confidence < 0 || word.confidence > 1 || Number.isNaN(word.confidence)) {
          push("word.confidence", wPath, `confidence 须在 0..1：${word.confidence}`);
        }
      });
    });
  });
  return issues;
}

export function isTranscriptDocValid(doc: TranscriptDoc): boolean {
  return checkTranscriptDoc(doc).length === 0;
}

export function serializeTranscript(doc: TranscriptDoc): string {
  return JSON.stringify(doc, null, 2);
}

/** 反序列化：JSON 形状 + 不变量体检全过才返回文档，否则 null。 */
export function parseTranscript(raw: string | null): TranscriptDoc | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    if (record.schemaVersion !== TRANSCRIPT_SCHEMA_VERSION || typeof record.id !== "string" || !Array.isArray(record.paragraphs)) {
      return null;
    }
    const doc = value as TranscriptDoc;
    return isTranscriptDocValid(doc) ? doc : null;
  } catch {
    return null;
  }
}
