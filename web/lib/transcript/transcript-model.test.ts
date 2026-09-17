import assert from "node:assert/strict";
import { test } from "vitest";

import {
  TRANSCRIPT_SCHEMA_VERSION,
  checkTranscriptDoc,
  createTranscriptDoc,
  isTranscriptDocValid,
  iterTranscriptWords,
  paragraphTimeRange,
  parseTranscript,
  serializeTranscript,
  transcriptContentEndMs,
  transcriptWordCount,
  type TranscriptDoc,
  type TranscriptParagraph,
  type TranscriptSentence,
  type TranscriptWord,
} from "./transcript-model";

let seq = 0;
const nid = (prefix: string) => `${prefix}_${(seq += 1)}`;

function word(text: string, startMs: number, endMs: number, patch: Partial<TranscriptWord> = {}): TranscriptWord {
  return { id: nid("w"), text, startMs, endMs, confidence: 1, ...patch };
}

function sentence(...words: TranscriptWord[]): TranscriptSentence {
  return { id: nid("s"), words };
}

function paragraph(speakerId: string, ...sentences: TranscriptSentence[]): TranscriptParagraph {
  return { id: nid("p"), speakerId, sentences };
}

function doc(patch: Partial<TranscriptDoc> = {}): TranscriptDoc {
  return {
    schemaVersion: TRANSCRIPT_SCHEMA_VERSION,
    id: "doc_1",
    title: "样例",
    durationMs: 10000,
    speakers: [
      { id: "s1", label: "说话人 1" },
      { id: "s2", label: "说话人 2" },
    ],
    paragraphs: [
      paragraph("s1", sentence(word("你好，", 0, 400), word("世界。", 500, 900))),
      paragraph("s2", sentence(word("早上", 1500, 1900), word("好。", 1920, 2200))),
    ],
    ...patch,
  };
}

test("健康文档体检通过且字段齐全", () => {
  const d = doc();
  assert.deepEqual(checkTranscriptDoc(d), []);
  assert.equal(isTranscriptDocValid(d), true);
  assert.equal(d.schemaVersion, 1);
  assert.equal(transcriptWordCount(d), 4);
  assert.equal(transcriptContentEndMs(d), 2200);
});

test("序列化往返：serialize → parse 深度相等", () => {
  const d = doc({ title: "往返" });
  const parsed = parseTranscript(serializeTranscript(d));
  assert.deepEqual(parsed, d);
});

test("parse 拒绝：null / 非 JSON / 错误 schemaVersion / 不变量违例", () => {
  assert.equal(parseTranscript(null), null);
  assert.equal(parseTranscript("not json"), null);
  assert.equal(parseTranscript(JSON.stringify({ schemaVersion: 99, id: "x", paragraphs: [] })), null);
  const bad = doc();
  bad.paragraphs[0].sentences[0].words[0].endMs = -1;
  assert.equal(parseTranscript(JSON.stringify(bad)), null);
});

test("体检捕获：非整数毫秒 / endMs<startMs / 时间倒挂 / 超 durationMs", () => {
  const d = doc();
  const words = d.paragraphs[0].sentences[0].words;
  words[0].startMs = 0.5;
  words[1].startMs = 300; // 早于前词 startMs(0.5→仍 0.5)？先修回整数再看倒挂
  const codes = checkTranscriptDoc(d).map((issue) => issue.code);
  assert.ok(codes.includes("word.time.int"));

  const d2 = doc();
  d2.paragraphs[0].sentences[0].words[0].endMs = -5;
  assert.ok(checkTranscriptDoc(d2).some((issue) => issue.code === "word.time.range"));

  const d3 = doc();
  d3.paragraphs[1].sentences[0].words[0].startMs = 100; // 前词 startMs=500
  assert.ok(checkTranscriptDoc(d3).some((issue) => issue.code === "word.time.order"));

  const d4 = doc({ durationMs: 2000 });
  assert.ok(checkTranscriptDoc(d4).some((issue) => issue.code === "word.time.duration"));
});

test("体检捕获：未登记 speaker / 空句 / 重复 id / 置信度越界", () => {
  const d = doc();
  d.paragraphs[1].speakerId = "ghost";
  assert.ok(checkTranscriptDoc(d).some((issue) => issue.code === "paragraph.speaker.missing"));

  const d2 = doc();
  d2.paragraphs[0].sentences.push({ id: nid("s"), words: [] });
  assert.ok(checkTranscriptDoc(d2).some((issue) => issue.code === "sentence.empty"));

  const d3 = doc();
  d3.paragraphs[1].sentences[0].words[0].id = d3.paragraphs[0].sentences[0].words[0].id;
  assert.ok(checkTranscriptDoc(d3).some((issue) => issue.code === "id.dup"));

  const d4 = doc();
  d4.paragraphs[0].sentences[0].words[0].confidence = 1.7;
  assert.ok(checkTranscriptDoc(d4).some((issue) => issue.code === "word.confidence"));
});

test("iterTranscriptWords 按文档顺序产出定位信息", () => {
  const refs = [...iterTranscriptWords(doc())];
  assert.deepEqual(
    refs.map((ref) => [ref.paragraphIndex, ref.sentenceIndex, ref.wordIndex, ref.word.text]),
    [
      [0, 0, 0, "你好，"],
      [0, 0, 1, "世界。"],
      [1, 0, 0, "早上"],
      [1, 0, 1, "好。"],
    ],
  );
});

test("paragraphTimeRange 取首词 start 至末词 end；空段返回 null", () => {
  const d = doc();
  assert.deepEqual(paragraphTimeRange(d.paragraphs[0]), { startMs: 0, endMs: 900 });
  assert.equal(paragraphTimeRange({ id: "p", speakerId: "s1", sentences: [] }), null);
});

test("createTranscriptDoc 填默认值", () => {
  const d = createTranscriptDoc({ id: "doc_x" });
  assert.equal(d.schemaVersion, 1);
  assert.equal(d.durationMs, 0);
  assert.deepEqual(d.speakers, []);
  assert.deepEqual(d.paragraphs, []);
});
