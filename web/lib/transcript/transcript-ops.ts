/**
 * 文本编辑操作 → 剪辑指令（编辑即剪辑）。
 * 语义约定（模型层裁决，下游可按需重解释）：
 * - 操作坐标 = 规范文本偏移（见 transcript-mapping），对原始文档取词；
 * - 词粒度吸附：选区与词部分相交即整词生效，不做词内裁剪；
 * - delete → 覆盖词各自的媒体时段离剪（cut），词间停顿作为真实留白保留为 keep；
 * - replace → 覆盖时段整段离剪（含词间停顿），新词摊分该时段占位（真实配音/重排属 E2b+）；
 * - 多个 op 独立作用于原文档坐标，重叠处取并集；
 * - 指令序列覆盖 [0, doc.durationMs]：cut 的补集即 keep，保留真实空隙。
 */
import { paragraphTimeRange, type TimeRange, type TranscriptDoc, type TranscriptParagraph, type TranscriptSentence, type TranscriptWord } from "./transcript-model";
import { buildTranscriptTextIndex, mergeTimeRanges, wordsInTextRange, type TranscriptTextIndex, type TranscriptWordLocation } from "./transcript-mapping";

export type TranscriptEditOp =
  | { kind: "delete"; start: number; end: number }
  | { kind: "replace"; start: number; end: number; text: string };

export type ClipInstructionKind = "keep" | "cut";

export interface ClipInstruction {
  kind: ClipInstructionKind;
  startMs: number;
  endMs: number;
}

export interface TranscriptEditPlan {
  /** 应用文本编辑后的新文档（移除被覆盖词、插入替换词、清理空句/空段）。 */
  doc: TranscriptDoc;
  /** 覆盖 [0, 原文档 durationMs] 的有序 keep/cut 序列。 */
  instructions: ClipInstruction[];
}

/** cut 区间集 → 覆盖 [0, durationMs] 的 keep/cut 指令序列（补集即 keep）。 */
export function cutRangesToInstructions(cuts: readonly TimeRange[], durationMs: number): ClipInstruction[] {
  const instructions: ClipInstruction[] = [];
  if (durationMs <= 0) return instructions;
  const push = (kind: ClipInstructionKind, startMs: number, endMs: number) => {
    if (endMs > startMs) instructions.push({ kind, startMs, endMs });
  };
  let cursor = 0;
  for (const cut of mergeTimeRanges(cuts)) {
    const startMs = Math.max(0, cut.startMs);
    const endMs = Math.min(durationMs, cut.endMs);
    if (endMs <= startMs) continue;
    push("keep", cursor, startMs);
    push("cut", startMs, endMs);
    cursor = endMs;
  }
  push("keep", cursor, durationMs);
  return instructions;
}

interface ResolvedOp {
  op: TranscriptEditOp;
  /** 覆盖到的词（原文档索引内）。 */
  covered: TranscriptWordLocation[];
  /** replace 产生的待插入词面；delete 或无有效文本时为空。 */
  tokens: string[];
}

function resolveOps(index: TranscriptTextIndex, ops: readonly TranscriptEditOp[]): ResolvedOp[] {
  const textLength = index.text.length;
  return ops.map((op) => {
    const start = Math.max(0, Math.min(op.start, textLength));
    const end = Math.max(start, Math.min(op.end, textLength));
    const covered = wordsInTextRange(index, start, end);
    const tokens = op.kind === "replace" ? op.text.split(/\s+/u).filter(Boolean) : [];
    return { op, covered, tokens };
  });
}

/**
 * 一个 op 覆盖词产生的 cut 区间：
 * - delete：逐词精确离剪（词间停顿是真实留白，不随删词离剪）；
 * - replace：覆盖时段整段离剪（与 spreadTokens 摊分区间一致，含词间停顿）。
 */
function coveredCutRanges(resolved: ResolvedOp): TimeRange[] {
  if (resolved.covered.length === 0) return [];
  if (resolved.op.kind === "replace") {
    let startMs = Infinity;
    let endMs = -Infinity;
    for (const location of resolved.covered) {
      if (location.word.startMs < startMs) startMs = location.word.startMs;
      if (location.word.endMs > endMs) endMs = location.word.endMs;
    }
    return [{ startMs, endMs }];
  }
  return resolved.covered.map((location) => ({ startMs: location.word.startMs, endMs: location.word.endMs }));
}

/** 文本编辑 ops → cut/keep 指令（只算媒体面，不改文档）。 */
export function editsToClipInstructions(doc: TranscriptDoc, ops: readonly TranscriptEditOp[]): ClipInstruction[] {
  const index = buildTranscriptTextIndex(doc);
  const cuts = resolveOps(index, ops).flatMap((resolved) => coveredCutRanges(resolved));
  return cutRangesToInstructions(cuts, doc.durationMs);
}

interface InsertionJob {
  /** 插入锚点：在该词原位置之前落词；null = 追加到文档末尾。 */
  anchorWordId: string | null;
  order: number;
  words: TranscriptWord[];
}

/** 覆盖时段摊分给 n 个新词：每个词等长切片（毫秒整数，首尾对齐区间端点）。 */
function spreadTokens(tokens: readonly string[], startMs: number, endMs: number, idPrefix: string): TranscriptWord[] {
  const span = Math.max(0, endMs - startMs);
  return tokens.map((text, i) => ({
    id: `${idPrefix}_${i}`,
    text,
    startMs: startMs + Math.round((i * span) / tokens.length),
    endMs: startMs + Math.round(((i + 1) * span) / tokens.length),
    confidence: 1,
  }));
}

function planInsertions(index: TranscriptTextIndex, resolved: readonly ResolvedOp[]): InsertionJob[] {
  const jobs: InsertionJob[] = [];
  resolved.forEach((item, order) => {
    if (item.tokens.length === 0) return;
    if (item.covered.length > 0) {
      const startMs = Math.min(...item.covered.map((l) => l.word.startMs));
      const endMs = Math.max(...item.covered.map((l) => l.word.endMs));
      jobs.push({
        anchorWordId: item.covered[0].word.id,
        order,
        words: spreadTokens(item.tokens, startMs, endMs, `w_edit${order}`),
      });
      return;
    }
    // 纯插入（未覆盖任何词）：锚到偏移之后的首个词，零时长占位。
    const after = Math.max(0, Math.min(item.op.start, index.text.length));
    const anchor = index.words.find((location) => location.endOffset > after) ?? null;
    const at = anchor ? anchor.word.startMs : index.words[index.words.length - 1]?.word.endMs ?? 0;
    jobs.push({ anchorWordId: anchor?.word.id ?? null, order, words: spreadTokens(item.tokens, at, at, `w_edit${order}`) });
  });
  return jobs;
}

/** 应用文本编辑：删词/删段/替换作用于文档结构，返回新文档 + 剪辑指令。 */
export function applyTranscriptEdits(doc: TranscriptDoc, ops: readonly TranscriptEditOp[]): TranscriptEditPlan {
  const index = buildTranscriptTextIndex(doc);
  const resolved = resolveOps(index, ops);
  const removedIds = new Set(resolved.flatMap((item) => item.covered.map((l) => l.word.id)));
  const jobs = planInsertions(index, resolved);
  const jobsByAnchor = new Map<string, InsertionJob[]>();
  const tailJobs: InsertionJob[] = [];
  for (const job of jobs) {
    if (job.anchorWordId === null) {
      tailJobs.push(job);
    } else {
      const list = jobsByAnchor.get(job.anchorWordId) ?? [];
      list.push(job);
      jobsByAnchor.set(job.anchorWordId, list);
    }
  }

  const paragraphs: TranscriptParagraph[] = [];
  doc.paragraphs.forEach((paragraph) => {
    const sentences: TranscriptSentence[] = [];
    paragraph.sentences.forEach((sentence) => {
      const words: TranscriptWord[] = [];
      sentence.words.forEach((word) => {
        for (const job of jobsByAnchor.get(word.id) ?? []) words.push(...job.words);
        if (!removedIds.has(word.id)) words.push(word);
      });
      if (words.length > 0) sentences.push({ ...sentence, words });
    });
    if (sentences.length > 0) paragraphs.push({ ...paragraph, sentences });
  });
  // 末尾追加的替换词落进最后一个段落的末尾句；文档为空时落成默认段。
  const tailWords = tailJobs.flatMap((job) => job.words);
  if (tailWords.length > 0) {
    const last = paragraphs[paragraphs.length - 1];
    const speakerId = last?.speakerId ?? doc.speakers[0]?.id ?? "spk_1";
    if (last) {
      const lastSentence = last.sentences[last.sentences.length - 1];
      last.sentences[last.sentences.length - 1] = { ...lastSentence, words: [...lastSentence.words, ...tailWords] };
    } else {
      paragraphs.push({ id: "p_edit_tail", speakerId, sentences: [{ id: "s_edit_tail", words: tailWords }] });
    }
  }

  const cuts = resolved.flatMap((item) => coveredCutRanges(item));
  return {
    doc: { ...doc, paragraphs },
    instructions: cutRangesToInstructions(cuts, doc.durationMs),
  };
}

/** 按说话人筛选：返回只含指定说话人段落的新文档（speakers 同步收窄）。 */
export function filterTranscriptBySpeakers(doc: TranscriptDoc, keepSpeakerIds: readonly string[]): TranscriptDoc {
  const keep = new Set(keepSpeakerIds);
  return {
    ...doc,
    speakers: doc.speakers.filter((speaker) => keep.has(speaker.id)),
    paragraphs: doc.paragraphs.filter((paragraph) => keep.has(paragraph.speakerId)),
  };
}

/** 说话人筛选 → cut/keep：未保留说话人的整段时间离剪。 */
export function speakerFilterInstructions(doc: TranscriptDoc, keepSpeakerIds: readonly string[]): ClipInstruction[] {
  const keep = new Set(keepSpeakerIds);
  const cuts = doc.paragraphs
    .filter((paragraph) => !keep.has(paragraph.speakerId))
    .map((paragraph) => paragraphTimeRange(paragraph))
    .filter((range): range is TimeRange => range !== null);
  return cutRangesToInstructions(cuts, doc.durationMs);
}
