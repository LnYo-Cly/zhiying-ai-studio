import assert from "node:assert/strict";
import { test } from "vitest";

import type { TranscriptDoc, TranscriptParagraph, TranscriptSentence, TranscriptWord } from "./transcript-model";
import { TRANSCRIPT_SCHEMA_VERSION } from "./transcript-model";
import { transcriptText } from "./transcript-mapping";
import { DEFAULT_FILLER_TERMS, detectFillers, markFillers, normalizeFillerToken } from "./transcript-filler";

let seq = 0;
const nid = (prefix: string) => `${prefix}_${(seq += 1)}`;

const word = (text: string, startMs: number, endMs: number): TranscriptWord => ({ id: nid("w"), text, startMs, endMs, confidence: 1 });
const sentence = (...words: TranscriptWord[]): TranscriptSentence => ({ id: nid("s"), words });
const paragraph = (speakerId: string, ...sentences: TranscriptSentence[]): TranscriptParagraph => ({ id: nid("p"), speakerId, sentences });

/**
 * "呃， 我 觉得 那个， 方案 就是， 可行。 嗯， 对吧"
 *  [0,2) [3,4) [5,7) [8,11) [12,14) [15,18) [19,22) [23,25) [26,28)
 */
function doc(): TranscriptDoc {
  return {
    schemaVersion: TRANSCRIPT_SCHEMA_VERSION,
    id: "doc_1",
    title: "",
    durationMs: 9000,
    speakers: [{ id: "s1", label: "A" }],
    paragraphs: [
      paragraph(
        "s1",
        sentence(
          word("呃，", 0, 300),
          word("我", 400, 550),
          word("觉得", 600, 900),
          word("那个，", 950, 1300),
          word("方案", 1400, 1700),
          word("就是，", 1750, 2100),
          word("可行。", 2200, 2600),
          word("嗯，", 2700, 3000),
          word("对吧", 3100, 3400),
        ),
      ),
    ],
  };
}

test("默认词表检出中英填充词，标点/大小写规范化生效", () => {
  const d: TranscriptDoc = {
    ...doc(),
    paragraphs: [
      paragraph("s1", sentence(word("Um,", 0, 300), word("hold", 400, 700), word("on.", 800, 1100))),
      paragraph("s1", sentence(word("那个", 1500, 1900), word("想法", 2000, 2400))),
    ],
  };
  const matches = detectFillers(d);
  assert.deepEqual(matches.map((m) => m.term), ["um", "那个"]);
  assert.equal(matches[0].wordIds.length, 1);
  assert.equal(matches[0].startMs, 0);
  assert.equal(matches[0].endMs, 300);
  // 偏移指向规范文本中的词面
  const text = transcriptText(d);
  assert.equal(text.slice(matches[0].startOffset, matches[0].endOffset), "Um,");
});

test("中文样例句命中多个填充词且携带定位", () => {
  const matches = detectFillers(doc());
  assert.deepEqual(matches.map((m) => m.term), ["呃", "那个", "就是", "嗯", "对吧"]);
  const first = matches[0];
  assert.equal(first.paragraphIndex, 0);
  assert.equal(first.sentenceIndex, 0);
  assert.equal(first.wordIndex, 0);
  assert.equal(first.wordCount, 1);
  assert.equal(first.startOffset, 0);
  assert.equal(first.endOffset, 2);
});

test("多词项命中整组词且不跨界", () => {
  const d: TranscriptDoc = {
    ...doc(),
    paragraphs: [
      paragraph(
        "s1",
        sentence(word("you", 0, 200), word("know,", 220, 500), word("this", 550, 800)),
        sentence(word("你知道", 900, 1200), word("的", 1210, 1300)),
      ),
    ],
  };
  const matches = detectFillers(d);
  assert.deepEqual(matches.map((m) => m.term), ["you know", "你知道"]);
  assert.equal(matches[0].wordCount, 2);
  assert.equal(matches[0].wordIds.length, 2);
  assert.equal(matches[0].startMs, 0);
  assert.equal(matches[0].endMs, 500);
});

test("多词项不跨句界：you/know 分居两句不命中", () => {
  const d: TranscriptDoc = {
    ...doc(),
    paragraphs: [paragraph("s1", sentence(word("you.", 0, 200)), sentence(word("know", 300, 500)))],
  };
  assert.deepEqual(detectFillers(d), []);
});

test("最长匹配优先：『就是说』整项命中而非只中『就是』", () => {
  const d: TranscriptDoc = { ...doc(), paragraphs: [paragraph("s1", sentence(word("就是说，", 0, 400), word("对", 500, 700)))] };
  const matches = detectFillers(d);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].term, "就是说");
});

test("自定义词表替换默认表；空词表关闭检测", () => {
  const d = doc();
  assert.deepEqual(detectFillers(d, []).length, 0);
  const custom = detectFillers(d, ["方案"]);
  assert.deepEqual(custom.map((m) => m.term), ["方案"]);
});

test("markFillers 只标记不删除：命中词置 filler，未命中清标记，原文档不变", () => {
  const d = doc();
  const marked = markFillers(d);
  const flags = marked.paragraphs[0].sentences[0].words.map((w) => [w.text, w.filler === true]);
  assert.deepEqual(flags, [
    ["呃，", true],
    ["我", false],
    ["觉得", false],
    ["那个，", true],
    ["方案", false],
    ["就是，", true],
    ["可行。", false],
    ["嗯，", true],
    ["对吧", true],
  ]);
  assert.equal(marked.paragraphs[0].sentences[0].words.length, 9); // 无删除
  assert.equal(d.paragraphs[0].sentences[0].words[0].filler, undefined); // 输入未变
  // 换词表重跑清掉旧标记
  const rerun = markFillers(marked, ["方案"]);
  assert.equal(rerun.paragraphs[0].sentences[0].words[0].filler, undefined);
  assert.equal(rerun.paragraphs[0].sentences[0].words[4].filler, true);
});

test("normalizeFillerToken 去首尾标点并小写", () => {
  assert.equal(normalizeFillerToken("  Um, "), "um");
  assert.equal(normalizeFillerToken("那个。"), "那个");
  assert.equal(normalizeFillerToken("，"), "");
});

test("默认词表覆盖任务要求的中英常见项", () => {
  for (const term of ["um", "uh", "呃", "嗯", "那个", "就是"]) {
    assert.ok(DEFAULT_FILLER_TERMS.includes(term), `缺少默认项 ${term}`);
  }
});
