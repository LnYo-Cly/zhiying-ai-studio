import assert from "node:assert/strict";
import { test } from "vitest";

import { detectPlatform, formatShortcut, isApplePlatform } from "./format-shortcut";

test("isApplePlatform 识别 Apple 与非 Apple 平台串", () => {
  assert.equal(isApplePlatform("MacIntel"), true);
  assert.equal(isApplePlatform("macOS"), true);
  assert.equal(isApplePlatform("iPhone"), true);
  assert.equal(isApplePlatform("Win32"), false);
  assert.equal(isApplePlatform("Linux x86_64"), false);
  assert.equal(isApplePlatform(""), false);
});

test("macOS 平台保留 ⌘⇧⌥ 字形原样", () => {
  assert.equal(formatShortcut("⌘Z", "MacIntel"), "⌘Z");
  assert.equal(formatShortcut("⇧⌘Z", "MacIntel"), "⇧⌘Z");
  assert.equal(formatShortcut("⌥⇧F", "macOS"), "⌥⇧F");
  assert.equal(formatShortcut("⇧1", "MacIntel"), "⇧1");
});

test("非 Apple 平台映射为 Ctrl/Shift/Alt 文案", () => {
  assert.equal(formatShortcut("⌘Z", "Win32"), "Ctrl+Z");
  assert.equal(formatShortcut("⇧⌘Z", "Win32"), "Ctrl+Shift+Z");
  assert.equal(formatShortcut("⌥⇧F", "Win32"), "Alt+Shift+F");
  assert.equal(formatShortcut("⇧1", "Linux x86_64"), "Shift+1");
  assert.equal(formatShortcut("⌥K", "Win32"), "Alt+K");
});

test("无字形 descriptor 原样返回", () => {
  assert.equal(formatShortcut("0", "Win32"), "0");
  assert.equal(formatShortcut("0", "MacIntel"), "0");
});

test("platform 缺省时走 navigator 探测（输出随运行平台一致）", () => {
  const expected = isApplePlatform(detectPlatform()) ? "⌘Z" : "Ctrl+Z";
  assert.equal(formatShortcut("⌘Z"), expected);
});
