import assert from "node:assert/strict";
import { test } from "vitest";

import type { TranscriptDoc, TranscriptParagraph, TranscriptSentence, TranscriptWord } from "./transcript-model";
import { TRANSCRIPT_SCHEMA_VERSION, checkTranscriptDoc, serializeTranscript } from "./transcript-model";
import { transcriptText } from "./transcript-mapping";
import {
  applyTranscriptEdits,
  cutRangesToInstructions,
  editsToClipInstructions,
  filterTranscriptBySpeakers,
  speakerFilterInstructions,
  type ClipInstruction,
} from "./transcript-ops";

let seq = 0;
const nid = (prefix: string) => `${prefix}_${(seq += 1)}`;

const word = (text: string, startMs: number, endMs: number): TranscriptWord => ({ id: nid("w"), text, startMs, endMs, confidence: 1 });
const sentence = (...words: TranscriptWord[]): TranscriptSentence => ({ id: nid("s"), words });
const paragraph = (speakerId: string, ...sentences: TranscriptSentence[]): TranscriptParagraph => ({ id: nid("p"), speakerId, sentences });

/**
 * 与 mapping 测试同布局：
 * "大家好， 欢迎 今天 节目。\n\nhello, world."  （durationMs 5000）
 *  [0,4)    [5,7) [8,10) [11,14)      [16,22)  [23,29)
 *  [0,500]  [600,1000] [1500,1900] [2000,2500] [3000,3400] [3400,3900]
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

const kinds = (instructions: ClipInstruction[]) => instructions.map((i) => `${i.kind}:${i.startMs}-${i.endMs}`);

test("删词 → cut 该词时段，keep 为补集", () => {
  assert.deepEqual(kinds(editsToClipInstructions(doc(), [{ kind: "delete", start: 5, end: 7 }])), [
    "keep:0-600",
    "cut:600-1000",
    "keep:1000-5000",
  ]);
});

test("选区与词部分相交 → 整词生效（词粒度吸附）", () => {
  assert.deepEqual(kinds(editsToClipInstructions(doc(), [{ kind: "delete", start: 3, end: 6 }])), [
    "cut:0-500",
    "keep:500-600",
    "cut:600-1000",
    "keep:1000-5000",
  ]);
});

test("删段（跨段选区）→ 两侧各自成 cut，空隙保留为 keep", () => {
  assert.deepEqual(kinds(editsToClipInstructions(doc(), [{ kind: "delete", start: 10, end: 20 }])), [
    "keep:0-2000",
    "cut:2000-2500",
    "keep:2500-3000",
    "cut:3000-3400",
    "keep:3400-5000",
  ]);
});

test("替换 → 覆盖时段同样离剪", () => {
  assert.deepEqual(kinds(editsToClipInstructions(doc(), [{ kind: "replace", start: 8, end: 14, text: "此刻 完毕。" }])), [
    "keep:0-1500",
    "cut:1500-2500",
    "keep:2500-5000",
  ]);
});

test("空区间删除为无操作，全程 keep", () => {
  assert.deepEqual(kinds(editsToClipInstructions(doc(), [{ kind: "delete", start: 6, end: 6 }])), ["keep:0-5000"]);
});

test("cutRangesToInstructions：cut 越界裁剪、durationMs=0 返回空", () => {
  assert.deepEqual(kinds(cutRangesToInstructions([{ startMs: -100, endMs: 600 }], 5000)), ["cut:0-600", "keep:600-5000"]);
  assert.deepEqual(cutRangesToInstructions([{ startMs: 0, endMs: 10 }], 0), []);
});

test("applyTranscriptEdits：删词后文档文本更新且不变量仍成立，原文档不变", () => {
  const d = doc();
  const before = serializeTranscript(d);
  const { doc: edited, instructions } = applyTranscriptEdits(d, [{ kind: "delete", start: 5, end: 7 }]);
  assert.equal(transcriptText(edited), "大家好， 今天 节目。\n\nhello, world.");
  assert.deepEqual(checkTranscriptDoc(edited), []);
  assert.deepEqual(kinds(instructions), ["keep:0-600", "cut:600-1000", "keep:1000-5000"]);
  assert.equal(serializeTranscript(d), before); // 输入未变
});

test("applyTranscriptEdits：删整句清句、删整段清段", () => {
  const onlyFirstSentence = applyTranscriptEdits(doc(), [{ kind: "delete", start: 8, end: 14 }]).doc;
  assert.equal(transcriptText(onlyFirstSentence), "大家好， 欢迎\n\nhello, world.");
  assert.equal(onlyFirstSentence.paragraphs[0].sentences.length, 1);

  const onlyFirstParagraph = applyTranscriptEdits(doc(), [{ kind: "delete", start: 16, end: 29 }]).doc;
  assert.equal(transcriptText(onlyFirstParagraph), "大家好， 欢迎 今天 节目。");
  assert.equal(onlyFirstParagraph.paragraphs.length, 1);
});

test("applyTranscriptEdits：替换词摊分覆盖时段、id 唯一、落在覆盖起点", () => {
  const { doc: edited } = applyTranscriptEdits(doc(), [{ kind: "replace", start: 8, end: 14, text: "此刻 完毕。" }]);
  assert.equal(transcriptText(edited), "大家好， 欢迎 此刻 完毕。\n\nhello, world.");
  const inserted = edited.paragraphs[0].sentences[1].words;
  assert.deepEqual(
    inserted.map((w) => [w.text, w.startMs, w.endMs]),
    [
      ["此刻", 1500, 2000],
      ["完毕。", 2000, 2500],
    ],
  );
  assert.notEqual(inserted[0].id, inserted[1].id);
  assert.deepEqual(checkTranscriptDoc(edited), []);
});

test("applyTranscriptEdits：空选区替换 = 纯插入，零时长词锚到后词", () => {
  const { doc: edited } = applyTranscriptEdits(doc(), [{ kind: "replace", start: 4, end: 4, text: "插播" }]);
  const sentenceWords = edited.paragraphs[0].sentences[0].words.map((w) => w.text);
  assert.deepEqual(sentenceWords, ["大家好，", "插播", "欢迎"]);
  const inserted = edited.paragraphs[0].sentences[0].words[1];
  assert.equal(inserted.startMs, 600);
  assert.equal(inserted.endMs, 600);
  assert.deepEqual(checkTranscriptDoc(edited), []);
});

test("applyTranscriptEdits：多 op 按原文档坐标独立取词", () => {
  const { doc: edited, instructions } = applyTranscriptEdits(doc(), [
    { kind: "delete", start: 5, end: 7 },
    { kind: "delete", start: 16, end: 29 },
  ]);
  assert.equal(transcriptText(edited), "大家好， 今天 节目。");
  assert.deepEqual(kinds(instructions), ["keep:0-600", "cut:600-1000", "keep:1000-3000", "cut:3000-3900", "keep:3900-5000"]);
});

test("说话人筛选：文档收窄 + 未保留说话人整段离剪", () => {
  const d = doc();
  const filtered = filterTranscriptBySpeakers(d, ["s1"]);
  assert.deepEqual(filtered.speakers.map((s) => s.id), ["s1"]);
  assert.equal(filtered.paragraphs.length, 1);
  assert.equal(filtered.durationMs, 5000);
  assert.equal(transcriptText(filtered), "大家好， 欢迎 今天 节目。");
  // 输入未变
  assert.equal(d.paragraphs.length, 2);

  assert.deepEqual(kinds(speakerFilterInstructions(d, ["s1"])), ["keep:0-3000", "cut:3000-3900", "keep:3900-5000"]);
  assert.deepEqual(kinds(speakerFilterInstructions(d, ["s1", "s2"])), ["keep:0-5000"]);
  assert.deepEqual(kinds(speakerFilterInstructions(d, [])), [
    "cut:0-2500",
    "keep:2500-3000",
    "cut:3000-3900",
    "keep:3900-5000",
  ]);
});
