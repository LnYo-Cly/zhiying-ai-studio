import assert from "node:assert/strict";
import { test } from "vitest";
import { formatSrtTimestamp, serializeSrt } from "./srt";
import type { TranscriptSegment } from "./transcription";

test("timestamps pad and clamp", () => {
  assert.equal(formatSrtTimestamp(0), "00:00:00,000");
  assert.equal(formatSrtTimestamp(61.5), "00:01:01,500");
  assert.equal(formatSrtTimestamp(3723.007), "01:02:03,007");
  assert.equal(formatSrtTimestamp(-3), "00:00:00,000");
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

test("empty segments serialize empty", () => {
  assert.equal(serializeSrt([]), "");
});
