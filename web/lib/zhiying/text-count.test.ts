import assert from "node:assert/strict";
import { test } from "vitest";
import { countTextChars, countTextWords } from "./text-count";

test("empty text counts zero", () => {
  assert.equal(countTextChars(""), 0);
  assert.equal(countTextWords(""), 0);
});

test("CJK counts chars and words per character", () => {
  assert.equal(countTextChars("知影测试"), 4);
  assert.equal(countTextWords("知影测试"), 4);
});

test("latin counts words, apostrophes stay inside", () => {
  assert.equal(countTextWords("hello world"), 2);
  assert.equal(countTextWords("don't stop"), 2);
});

test("mixed CJK and latin", () => {
  assert.equal(countTextWords("知影 hello 42"), 2 + 1 + 1);
});

test("emoji counts one char and breaks latin words", () => {
  assert.equal(countTextChars("a🎬b"), 3);
  assert.equal(countTextWords("a🎬b"), 2);
  assert.equal(countTextWords("🎬"), 0);
});
