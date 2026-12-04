import assert from "node:assert/strict";
import { test } from "vitest";
import { formatSrtTimestamp, parseSrt, parseSrtTimestamp, serializeSrt } from "./srt";
import type { TranscriptSegment } from "./transcription";

test("timestamps pad and clamp", () => {
  assert.equal(formatSrtTimestamp(0), "00:00:00,000");
  assert.equal(formatSrtTimestamp(61.5), "00:01:01,500");
  assert.equal(formatSrtTimestamp(3723.007), "01:02:03,007");
  assert.equal(formatSrtTimestamp(-3), "00:00:00,000");
});

test("parseSrtTimestamp handles comma, dot, short form, and rejects invalid", () => {
  assert.equal(parseSrtTimestamp("00:01:01,500"), 61.5);
  assert.equal(parseSrtTimestamp("01:02:03.007"), 3723.007);
  assert.equal(parseSrtTimestamp("02:10,25"), 130.25);
  assert.equal(parseSrtTimestamp("00:61:00,000"), null);
  assert.equal(parseSrtTimestamp("invalid"), null);
});

test("segments serialize with 1-based index and speaker prefix", () => {
  const segments: TranscriptSegment[] = [
    { id: "a", start: 0, end: 1.5, text: "你好" },
    { id: "b", start: 2, end: 3, text: "世界", speaker: "甲" },
  ];
  assert.equal(
    serializeSrt(segments),
    "1\n00:00:00,000 --> 00:00:01,500\n你好\n\n2\n00:00:02,000 --> 00:00:03,000\n甲：世界\n",
  );
});

test("parseSrt round-trips BOM, CRLF, multi-line captions, and skips malformed blocks", () => {
  const raw = "\ufeff1\r\n00:00:00,500 --> 00:00:02,250\r\n第一行\r\n第二行\r\n\r\nbad block without arrow\r\n\r\n2\r\n00:00:05.000 --> 00:00:04.000\r\n倒置时间跳过\r\n\r\n3\r\n00:00:03,000 --> 00:00:05,500\r\n林澈：天亮了。\r\n";
  const parsed = parseSrt(raw);
  assert.deepEqual(parsed, [
    { id: "srt_1", start: 0.5, end: 2.25, text: "第一行\n第二行" },
    { id: "srt_2", start: 3, end: 5.5, text: "林澈：天亮了。" },
  ]);
  assert.equal(
    serializeSrt(parsed),
    "1\n00:00:00,500 --> 00:00:02,250\n第一行\n第二行\n\n2\n00:00:03,000 --> 00:00:05,500\n林澈：天亮了。\n",
  );
});

test("empty segments serialize empty and empty srt parses empty", () => {
  assert.equal(serializeSrt([]), "");
  assert.deepEqual(parseSrt("   \n\n"), []);
});
