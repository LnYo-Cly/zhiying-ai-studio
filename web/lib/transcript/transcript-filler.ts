/**
 * 填充词（口水词）检测：可配置词表 + 默认中英词表；只标记不删除。
 * 匹配在句内进行（不跨句界），按词表 token 数最长优先贪心匹配；
 * 词面规范化 = 去首尾标点 + 小写（"Um," → "um"，"那个。" → "那个"）。
 */
import type { TranscriptDoc } from "./transcript-model";
import { buildTranscriptTextIndex, type TranscriptWordLocation } from "./transcript-mapping";

export const DEFAULT_FILLER_TERMS_EN: readonly string[] = [
  "um",
  "uh",
  "er",
  "erm",
  "ah",
  "eh",
  "hmm",
  "mm",
  "mhm",
  "uh-huh",
  "you know",
  "i mean",
  "sort of",
  "kind of",
];

export const DEFAULT_FILLER_TERMS_ZH: readonly string[] = [
  "呃",
  "嗯",
  "嗯嗯",
  "啊",
  "哎",
  "那个",
  "就是",
  "就是说",
  "然后",
  "反正",
  "怎么说",
  "对吧",
  "你知道",
  "嘛",
];

export const DEFAULT_FILLER_TERMS: readonly string[] = [...DEFAULT_FILLER_TERMS_EN, ...DEFAULT_FILLER_TERMS_ZH];

export interface FillerMatch {
  /** 命中的词表项（原样）。 */
  term: string;
  /** 覆盖的词 id（单词项 1 个，多词项 n 个）。 */
  wordIds: string[];
  paragraphIndex: number;
  sentenceIndex: number;
  /** 起始词在句内下标。 */
  wordIndex: number;
  wordCount: number;
  /** 覆盖的规范文本偏移（半开）。 */
  startOffset: number;
  endOffset: number;
  /** 覆盖的媒体时间。 */
  startMs: number;
  endMs: number;
}

/** 词面规范化：去首尾标点/符号 + 小写。返回空串视为不可命中。 */
export function normalizeFillerToken(text: string): string {
  return text.trim().replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "").toLowerCase();
}

interface TermPattern {
  term: string;
  tokens: string[];
}

function compileTerms(terms: readonly string[]): TermPattern[] {
  return terms
    .map((term) => ({ term, tokens: term.trim().split(/\s+/u).map(normalizeFillerToken).filter(Boolean) }))
    .filter((pattern) => pattern.tokens.length > 0)
    .sort((a, b) => b.tokens.length - a.tokens.length);
}

/**
 * 检测填充词，返回命中列表（不修改文档）。
 * @param terms 自定义词表；缺省用 DEFAULT_FILLER_TERMS。传空数组 = 关闭检测。
 */
export function detectFillers(doc: TranscriptDoc, terms: readonly string[] = DEFAULT_FILLER_TERMS): FillerMatch[] {
  const patterns = compileTerms(terms);
  if (patterns.length === 0) return [];
  const index = buildTranscriptTextIndex(doc);
  const locationById = new Map(index.words.map((location) => [location.word.id, location]));
  const matches: FillerMatch[] = [];

  doc.paragraphs.forEach((paragraph, paragraphIndex) => {
    paragraph.sentences.forEach((sentence, sentenceIndex) => {
      const normalized = sentence.words.map((word) => normalizeFillerToken(word.text));
      let cursor = 0;
      while (cursor < sentence.words.length) {
        const hit = patterns.find(
          (pattern) =>
            cursor + pattern.tokens.length <= sentence.words.length &&
            pattern.tokens.every((token, i) => token === normalized[cursor + i]),
        );
        if (!hit) {
          cursor += 1;
          continue;
        }
        const locations: TranscriptWordLocation[] = [];
        for (let i = cursor; i < cursor + hit.tokens.length; i += 1) {
          const location = locationById.get(sentence.words[i].id);
          if (location) locations.push(location);
        }
        const first = locations[0];
        const last = locations[locations.length - 1];
        matches.push({
          term: hit.term,
          wordIds: locations.map((l) => l.word.id),
          paragraphIndex,
          sentenceIndex,
          wordIndex: cursor,
          wordCount: hit.tokens.length,
          startOffset: first?.startOffset ?? 0,
          endOffset: last?.endOffset ?? first?.startOffset ?? 0,
          startMs: first?.word.startMs ?? 0,
          endMs: last?.word.endMs ?? first?.word.startMs ?? 0,
        });
        cursor += hit.tokens.length;
      }
    });
  });
  return matches;
}

/**
 * 标记填充词：返回新文档，命中词置 filler=true，未命中词清除该标记（幂等，可换词表重跑）。
 * 只标记不删除——离剪由用户操作（transcript-ops）决定。
 */
export function markFillers(doc: TranscriptDoc, terms: readonly string[] = DEFAULT_FILLER_TERMS): TranscriptDoc {
  const matched = new Set(detectFillers(doc, terms).flatMap((match) => match.wordIds));
  return {
    ...doc,
    paragraphs: doc.paragraphs.map((paragraph) => ({
      ...paragraph,
      sentences: paragraph.sentences.map((sentence) => ({
        ...sentence,
        words: sentence.words.map((word) => {
          const filler = matched.has(word.id) ? true : undefined;
          return { ...word, filler };
        }),
      })),
    })),
  };
}
