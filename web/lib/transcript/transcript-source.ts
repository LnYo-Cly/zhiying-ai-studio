/**
 * TranscriptSource 适配器契约：把 ASR 原始输出规范化为 TranscriptDoc。
 * 真实 ASR 后端契约未定（见 task plan Dependencies），先定接口 + 一种通用 JSON 形状：
 *   { durationMs?, language?, speakers?, segments: [{ speaker?, words: [{ text, startMs, endMs, confidence?, speaker? }] }] }
 * 规范化职责：毫秒取整、endMs>=startMs、confidence 缺省 1 且钳制 [0,1]、
 * 词按 startMs 排序、同说话人连续段合并为段落、句读标点断句、补说话人注册表、id 确定性生成。
 */
import {
  createTranscriptDoc,
  type TranscriptDoc,
  type TranscriptParagraph,
  type TranscriptSentence,
  type TranscriptSpeaker,
  type TranscriptWord,
} from "./transcript-model";

/** 通用词级 ASR JSON 输入形状（fixture 契约，毫秒浮点也接受，入库取整）。 */
export interface GenericAsrWord {
  text: string;
  startMs: number;
  endMs: number;
  confidence?: number;
  speaker?: string;
}

export interface GenericAsrSegment {
  speaker?: string;
  words: GenericAsrWord[];
}

export interface GenericAsrTranscript {
  durationMs?: number;
  language?: string;
  speakers?: Array<{ id: string; label?: string }>;
  segments: GenericAsrSegment[];
}

/**
 * 转写源契约：ASR 后端落地时各实现一份（Whisper/云厂商各形状），
 * 产出统一的 TranscriptDoc。形状非法时抛 TranscriptSourceError。
 */
export interface TranscriptSource<Raw = unknown> {
  readonly id: string;
  toTranscriptDoc(raw: Raw, options?: TranscriptNormalizeOptions): TranscriptDoc;
}

export interface TranscriptNormalizeOptions {
  docId?: string;
  title?: string;
  /** 生成 id 前缀（默认 "tr"）：word w_1.. / sentence s_1.. / paragraph p_1..。 */
  idPrefix?: string;
  /** 缺省说话人 id（输入未标 speaker 时），默认 "spk_1"。 */
  defaultSpeakerId?: string;
}

export class TranscriptSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TranscriptSourceError";
  }
}

/** 句读断句：词尾出现句末标点即断句（词面附着标点，如 "你好。"/"world!"）。 */
const SENTENCE_FINAL_RE = /[。！？!?….…]$/u;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toMs = (value: unknown, path: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TranscriptSourceError(`${path}: 时间须为有限毫秒数，got ${String(value)}`);
  }
  return Math.max(0, Math.round(value));
};

function parseWord(raw: unknown, path: string): GenericAsrWord {
  if (!isRecord(raw)) throw new TranscriptSourceError(`${path}: 词须为对象`);
  if (typeof raw.text !== "string" || !raw.text.trim()) {
    throw new TranscriptSourceError(`${path}.text: 词文本缺失或为空`);
  }
  const startMs = toMs(raw.startMs, `${path}.startMs`);
  const endMs = Math.max(startMs, toMs(raw.endMs, `${path}.endMs`));
  const confidence = raw.confidence === undefined ? 1 : Number(raw.confidence);
  return {
    text: raw.text.trim(),
    startMs,
    endMs,
    confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 1,
    speaker: typeof raw.speaker === "string" && raw.speaker.trim() ? raw.speaker.trim() : undefined,
  };
}

function parseInput(raw: unknown): GenericAsrTranscript {
  if (!isRecord(raw)) throw new TranscriptSourceError("输入须为对象");
  if (!Array.isArray(raw.segments)) throw new TranscriptSourceError("segments 缺失或不是数组");
  const segments: GenericAsrSegment[] = raw.segments.map((segment, si) => {
    const path = `segments[${si}]`;
    if (!isRecord(segment) || !Array.isArray(segment.words)) {
      throw new TranscriptSourceError(`${path}: 段须为含 words 数组的对象`);
    }
    const words = segment.words.map((word, wi) => parseWord(word, `${path}.words[${wi}]`));
    words.sort((a, b) => a.startMs - b.startMs);
    return {
      speaker: typeof segment.speaker === "string" && segment.speaker.trim() ? segment.speaker.trim() : undefined,
      words,
    };
  });
  return {
    durationMs: raw.durationMs === undefined ? undefined : toMs(raw.durationMs, "durationMs"),
    language: typeof raw.language === "string" ? raw.language : undefined,
    speakers: Array.isArray(raw.speakers)
      ? raw.speakers
          .filter(isRecord)
          .filter((s) => typeof s.id === "string" && s.id.trim())
          .map((s) => ({ id: (s.id as string).trim(), label: typeof s.label === "string" ? s.label : undefined }))
      : undefined,
    segments,
  };
}

/** 通用 JSON 形状 → TranscriptDoc。词级 speaker 覆盖段级 speaker；连续同说话人并为一段。 */
export function normalizeGenericAsrTranscript(raw: unknown, options: TranscriptNormalizeOptions = {}): TranscriptDoc {
  const input = parseInput(raw);
  const prefix = options.idPrefix ?? "tr";
  const defaultSpeaker = options.defaultSpeakerId ?? "spk_1";

  const speakers = new Map<string, TranscriptSpeaker>();
  for (const speaker of input.speakers ?? []) {
    speakers.set(speaker.id, { id: speaker.id, label: speaker.label?.trim() || speaker.id });
  }
  const ensureSpeaker = (id: string) => {
    if (!speakers.has(id)) speakers.set(id, { id, label: id === defaultSpeaker ? "说话人 1" : `说话人 ${speakers.size + 1}` });
    return id;
  };

  // 拍平为 (speaker, word) 序列 → 同说话人连续 run 聚成段落 → 句读断句。
  const flat = input.segments.flatMap((segment) =>
    segment.words.map((word) => ({ speakerId: ensureSpeaker(word.speaker ?? segment.speaker ?? defaultSpeaker), word })),
  );

  const paragraphs: TranscriptParagraph[] = [];
  let sentenceSeq = 0;
  let wordSeq = 0;
  const newWord = (word: GenericAsrWord): TranscriptWord => {
    wordSeq += 1;
    return { id: `${prefix}_w${wordSeq}`, text: word.text, startMs: word.startMs, endMs: word.endMs, confidence: word.confidence ?? 1 };
  };

  let currentParagraph: TranscriptParagraph | null = null;
  let currentSentence: TranscriptSentence | null = null;
  const flushSentence = () => {
    if (currentSentence && currentSentence.words.length > 0) currentParagraph?.sentences.push(currentSentence);
    currentSentence = null;
  };
  const flushParagraph = () => {
    flushSentence();
    if (currentParagraph && currentParagraph.sentences.length > 0) paragraphs.push(currentParagraph);
    currentParagraph = null;
  };

  for (const item of flat) {
    if (!currentParagraph || currentParagraph.speakerId !== item.speakerId) {
      flushParagraph();
      currentParagraph = { id: `${prefix}_p${paragraphs.length + 1}`, speakerId: item.speakerId, sentences: [] };
    }
    if (!currentSentence) {
      sentenceSeq += 1;
      currentSentence = { id: `${prefix}_s${sentenceSeq}`, words: [] };
    }
    const word = newWord(item.word);
    currentSentence.words.push(word);
    if (SENTENCE_FINAL_RE.test(word.text)) flushSentence();
  }
  flushParagraph();

  const contentEnd = flat.reduce((max, item) => Math.max(max, item.word.endMs), 0);
  return createTranscriptDoc({
    id: options.docId ?? `${prefix}_doc`,
    title: options.title ?? "",
    durationMs: Math.max(contentEnd, input.durationMs ?? 0),
    speakers: [...speakers.values()],
    paragraphs,
  });
}

/** 通用 JSON fixture 实现：可直接 new 或用单例 genericAsrJsonSource。 */
export class GenericAsrJsonSource implements TranscriptSource<GenericAsrTranscript> {
  readonly id = "generic-asr-json";
  toTranscriptDoc(raw: GenericAsrTranscript, options: TranscriptNormalizeOptions = {}): TranscriptDoc {
    return normalizeGenericAsrTranscript(raw, options);
  }
}

export const genericAsrJsonSource = new GenericAsrJsonSource();

/** JSON 文本 → TranscriptDoc（解析失败/形状非法均抛 TranscriptSourceError）。 */
export function parseGenericAsrJson(jsonText: string, options: TranscriptNormalizeOptions = {}): TranscriptDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (error) {
    throw new TranscriptSourceError(`JSON 解析失败：${error instanceof Error ? error.message : String(error)}`);
  }
  return normalizeGenericAsrTranscript(raw, options);
}
