import assert from "node:assert/strict";
import { test } from "vitest";

import type { TranscriptDoc, TranscriptParagraph, TranscriptSentence, TranscriptWord } from "./transcript-model";
import { TRANSCRIPT_SCHEMA_VERSION } from "./transcript-model";
import {
  buildTranscriptTextIndex,
  mergeTimeRanges,
  snapTextRangeToWords,
  textRangeForTimeRange,
  timeRangesForTextRange,
  transcriptText,
  wordLocationAtOffset,
  wordLocationAtTime,
  wordsInTextRange,
  wordsInTimeRange,
} from "./transcript-mapping";

let seq = 0;
const nid = (prefix: string) => `${prefix}_${(seq += 1)}`;

const word = (text: string, startMs: number, endMs: number): TranscriptWord => ({ id: nid("w"), text, startMs, endMs, confidence: 1 });
const sentence = (...words: TranscriptWord[]): TranscriptSentence => ({ id: nid("s"), words });
const paragraph = (speakerId: string, ...sentences: TranscriptSentence[]): TranscriptParagraph => ({ id: nid("p"), speakerId, sentences });

/**
 * 布局（偏移为 UTF-16 码元）：
 * "大家好， 欢迎 今天 节目。\n\nhello, world."
 *  [0,4)  [5,7) [8,10) [11,14)      [16,22) [23,29)
 */
function doc(): TranscriptDoc {
  return {
    schemaVersion: TRANSCRIPT_SCHEMA_VERSION,
    id: "doc_1",
    title: "",
    durationMs: 5000,
    speakers: [
      { id: "s1", label: "A" },
      { id: "s2", label: "B" },
    ],
    paragraphs: [
      paragraph(
        "s1",
        sentence(word("大家好，", 0, 500), word("欢迎", 600, 1000)),
        sentence(word("今天", 1500, 1900), word("节目。", 2000, 2500)),
      ),
      paragraph("s2", sentence(word("hello,", 3000, 3400), word("world.", 3400, 3900))),
    ],
  };
}

test("规范文本与词偏移索引确定性生成", () => {
  const index = buildTranscriptTextIndex(doc());
  assert.equal(index.text, "大家好， 欢迎 今天 节目。\n\nhello, world.");
  assert.equal(transcriptText(doc()), index.text);
  assert.deepEqual(
    index.words.map((l) => [l.word.text, l.startOffset, l.endOffset]),
    [
      ["大家好，", 0, 4],
      ["欢迎", 5, 7],
      ["今天", 8, 10],
      ["节目。", 11, 14],
      ["hello,", 16, 22],
      ["world.", 23, 29],
    ],
  );
  assert.deepEqual(index.words.map((l) => [l.paragraphIndex, l.sentenceIndex, l.wordIndex]), [
    [0, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
    [0, 1, 1],
    [1, 0, 0],
    [1, 0, 1],
  ]);
});

test("wordLocationAtOffset：词内命中，连接符与越界返回 null", () => {
  const index = buildTranscriptTextIndex(doc());
  assert.equal(wordLocationAtOffset(index, 1)?.word.text, "大家好，");
  assert.equal(wordLocationAtOffset(index, 3)?.word.text, "大家好，");
  assert.equal(wordLocationAtOffset(index, 4), null); // 词间空格
  assert.equal(wordLocationAtOffset(index, 5)?.word.text, "欢迎");
  assert.equal(wordLocationAtOffset(index, 14), null); // 段间 \n\n
  assert.equal(wordLocationAtOffset(index, 29), null);
  assert.equal(wordLocationAtOffset(index, -1), null);
});

test("wordLocationAtTime：半开区间，间隙与越界返回 null", () => {
  const index = buildTranscriptTextIndex(doc());
  assert.equal(wordLocationAtTime(index, 0)?.word.text, "大家好，");
  assert.equal(wordLocationAtTime(index, 499)?.word.text, "大家好，");
  assert.equal(wordLocationAtTime(index, 550), null); // 词间空隙
  assert.equal(wordLocationAtTime(index, 600)?.word.text, "欢迎");
  assert.equal(wordLocationAtTime(index, 3400)?.word.text, "world."); // 相接归后词
  assert.equal(wordLocationAtTime(index, 4000), null);
});

test("wordsInTextRange：部分相交即命中，空区间不命中", () => {
  const index = buildTranscriptTextIndex(doc());
  assert.deepEqual(wordsInTextRange(index, 3, 9).map((l) => l.word.text), ["大家好，", "欢迎", "今天"]);
  assert.deepEqual(wordsInTextRange(index, 4, 5), []); // 只覆盖连接符
  assert.deepEqual(wordsInTextRange(index, 6, 6), []);
});

test("snapTextRangeToWords 吸附到词边界；未命中词返回 null", () => {
  const index = buildTranscriptTextIndex(doc());
  assert.deepEqual(snapTextRangeToWords(index, 3, 9), { start: 0, end: 10 });
  assert.deepEqual(snapTextRangeToWords(index, 17, 25), { start: 16, end: 29 });
  assert.equal(snapTextRangeToWords(index, 4, 5), null);
});

test("文本区间 → 时间区间：保留词间空隙，相接词合并", () => {
  const index = buildTranscriptTextIndex(doc());
  // "欢迎 今天" → [600,1000] 与 [1500,1900]，中间空隙不并
  assert.deepEqual(timeRangesForTextRange(index, 5, 10), [
    { startMs: 600, endMs: 1000 },
    { startMs: 1500, endMs: 1900 },
  ]);
  // "hello, world." 两词时间相接 → 合并 [3000,3900]
  assert.deepEqual(timeRangesForTextRange(index, 16, 29), [{ startMs: 3000, endMs: 3900 }]);
  assert.deepEqual(timeRangesForTextRange(index, 4, 5), []);
});

test("时间区间 → 文本区间：覆盖全部相交词的最小范围", () => {
  const index = buildTranscriptTextIndex(doc());
  assert.deepEqual(textRangeForTimeRange(index, 650, 1800), { start: 5, end: 10 });
  assert.deepEqual(textRangeForTimeRange(index, 0, 5000), { start: 0, end: 29 });
  assert.equal(textRangeForTimeRange(index, 2600, 2900), null); // 无词空隙
  assert.equal(textRangeForTimeRange(index, 100, 100), null);
});

test("wordsInTimeRange 按相交过滤", () => {
  const index = buildTranscriptTextIndex(doc());
  assert.deepEqual(wordsInTimeRange(index, 450, 650).map((l) => l.word.text), ["大家好，", "欢迎"]);
  assert.deepEqual(wordsInTimeRange(index, 1000, 1500), []); // 恰在两端边界不命中
});

test("mergeTimeRanges：排序、合并相接、丢弃零长", () => {
  assert.deepEqual(
    mergeTimeRanges([
      { startMs: 900, endMs: 1200 },
      { startMs: 0, endMs: 400 },
      { startMs: 400, endMs: 900 },
      { startMs: 500, endMs: 500 },
      { startMs: 2000, endMs: 2100 },
    ]),
    [
      { startMs: 0, endMs: 1200 },
      { startMs: 2000, endMs: 2100 },
    ],
  );
});

test("空文档索引为空", () => {
  const empty: TranscriptDoc = { schemaVersion: TRANSCRIPT_SCHEMA_VERSION, id: "e", title: "", durationMs: 0, speakers: [], paragraphs: [] };
  const index = buildTranscriptTextIndex(empty);
  assert.equal(index.text, "");
  assert.deepEqual(index.words, []);
});
