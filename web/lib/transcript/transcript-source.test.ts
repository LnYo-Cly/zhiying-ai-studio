import assert from "node:assert/strict";
import { test } from "vitest";

import { checkTranscriptDoc, transcriptContentEndMs } from "./transcript-model";
import { transcriptText } from "./transcript-mapping";
import {
  TranscriptSourceError,
  genericAsrJsonSource,
  normalizeGenericAsrTranscript,
  parseGenericAsrJson,
  type GenericAsrTranscript,
} from "./transcript-source";
import fixture from "./fixtures/generic-asr-sample.json";

test("通用 fixture 规范化：段落/断句/说话人/时长全部落位", () => {
  const doc = normalizeGenericAsrTranscript(fixture);
  assert.deepEqual(checkTranscriptDoc(doc), []);
  // 连续同说话人段合并：4 个 segment → 3 段
  assert.equal(doc.paragraphs.length, 3);
  assert.deepEqual(doc.paragraphs.map((p) => p.speakerId), ["host", "guest", "host"]);
  // 句读断句：host 段两句（"节目。"/"林澈。"各断一次）
  assert.deepEqual(doc.paragraphs.map((p) => p.sentences.length), [2, 1, 1]);
  assert.deepEqual(
    doc.speakers.map((s) => [s.id, s.label]),
    [
      ["host", "主持人"],
      ["guest", "嘉宾"],
    ],
  );
  assert.equal(doc.durationMs, 14200); // 取输入 durationMs（覆盖尾部留白）
  assert.equal(transcriptContentEndMs(doc), 10900);
  assert.equal(doc.paragraphs[0].sentences[0].words[0].text, "呃，");
  assert.equal(doc.paragraphs[0].sentences[0].words[0].id, "tr_w1");
  assert.ok(transcriptText(doc).startsWith("呃， 大家好， 欢迎"));
  // 英文句点断句：host 第二段独立成句
  assert.equal(transcriptText(doc).endsWith("so, tell us more."), true);
});

test("词级 speaker 覆盖段级；缺省说话人补登记", () => {
  const raw: GenericAsrTranscript = {
    segments: [
      {
        speaker: "a",
        words: [
          { text: "前段", startMs: 0, endMs: 300 },
          { text: "插话", startMs: 400, endMs: 700, speaker: "b" },
          { text: "收尾", startMs: 800, endMs: 1100 },
        ],
      },
    ],
  };
  const doc = normalizeGenericAsrTranscript(raw);
  assert.deepEqual(doc.paragraphs.map((p) => p.speakerId), ["a", "b", "a"]);
  assert.equal(doc.paragraphs[1].sentences[0].words[0].text, "插话");

  const noSpeaker = normalizeGenericAsrTranscript({ segments: [{ words: [{ text: "喂", startMs: 0, endMs: 100 }] }] });
  assert.equal(noSpeaker.paragraphs[0].speakerId, "spk_1");
  assert.deepEqual(noSpeaker.speakers, [{ id: "spk_1", label: "说话人 1" }]);
});

test("规范化清洗：毫秒取整 / endMs 钳制 / confidence 缺省与钳制 / 词按时间排序", () => {
  const doc = normalizeGenericAsrTranscript({
    segments: [
      {
        speaker: "a",
        words: [
          { text: "后", startMs: 500.6, endMs: 800.4, confidence: 92 },
          { text: "先", startMs: 100.4, endMs: 90 }, // endMs<startMs → 钳到 startMs
          { text: "中", startMs: 300, endMs: 450 }, // confidence 缺省 → 1
        ],
      },
    ],
  });
  const words = doc.paragraphs[0].sentences[0].words;
  assert.deepEqual(
    words.map((w) => [w.text, w.startMs, w.endMs, w.confidence]),
    [
      ["先", 100, 100, 1],
      ["中", 300, 450, 1],
      ["后", 501, 800, 1],
    ],
  );
  assert.deepEqual(checkTranscriptDoc(doc), []);
});

test("durationMs 缺省取内容末端；显式更小时被内容末端顶起", () => {
  const inferred = normalizeGenericAsrTranscript({ segments: [{ words: [{ text: "喂", startMs: 0, endMs: 800 }] }] });
  assert.equal(inferred.durationMs, 800);
  const lifted = normalizeGenericAsrTranscript({ durationMs: 100, segments: [{ words: [{ text: "喂", startMs: 0, endMs: 800 }] }] });
  assert.equal(lifted.durationMs, 800);
});

test("非法输入抛 TranscriptSourceError", () => {
  assert.throws(() => normalizeGenericAsrTranscript("x"), TranscriptSourceError);
  assert.throws(() => normalizeGenericAsrTranscript({}), TranscriptSourceError);
  assert.throws(() => normalizeGenericAsrTranscript({ segments: [{ words: [{ startMs: 0, endMs: 1 }] }] }), TranscriptSourceError);
  assert.throws(() => normalizeGenericAsrTranscript({ segments: [{ words: [{ text: "a", startMs: "0", endMs: 1 }] }] }), TranscriptSourceError);
  assert.throws(() => normalizeGenericAsrTranscript({ segments: "nope" }), TranscriptSourceError);
});

test("parseGenericAsrJson：坏 JSON 抛错，好 JSON 走规范化", () => {
  assert.throws(() => parseGenericAsrJson("{bad"), TranscriptSourceError);
  const doc = parseGenericAsrJson(JSON.stringify({ segments: [{ speaker: "a", words: [{ text: "好", startMs: 0, endMs: 200 }] }] }));
  assert.equal(doc.paragraphs.length, 1);
});

test("TranscriptSource 接口实现 + 选项生效", () => {
  assert.equal(genericAsrJsonSource.id, "generic-asr-json");
  const doc = genericAsrJsonSource.toTranscriptDoc(
    { segments: [{ speaker: "a", words: [{ text: "喂", startMs: 0, endMs: 100 }] }] },
    { docId: "doc_x", title: "片头", idPrefix: "ep1" },
  );
  assert.equal(doc.id, "doc_x");
  assert.equal(doc.title, "片头");
  assert.equal(doc.paragraphs[0].id, "ep1_p1");
  assert.equal(doc.paragraphs[0].sentences[0].words[0].id, "ep1_w1");
});

test("空 segments 产出空文档且体检通过", () => {
  const doc = normalizeGenericAsrTranscript({ durationMs: 3000, segments: [] });
  assert.equal(doc.durationMs, 3000);
  assert.deepEqual(doc.paragraphs, []);
  assert.deepEqual(checkTranscriptDoc(doc), []);
});
