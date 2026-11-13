import { expect, test } from "vitest";

import { AUDIO_WAVEFORM_BUCKETS, resamplePeaks } from "./audio-waveform";

test("降采样长度恒等于桶数（含默认桶数）", () => {
  expect(resamplePeaks(new Float32Array(48000), 64)).toHaveLength(64);
  expect(resamplePeaks(new Float32Array(1000), 128)).toHaveLength(128);
  expect(resamplePeaks(new Float32Array(1000))).toHaveLength(AUDIO_WAVEFORM_BUCKETS);
});

test("归一化到 0..1：最响的桶为 1，其余按比例，不放大底噪", () => {
  const samples = [0.1, -0.5, 0.25];
  expect(resamplePeaks(samples, 3)).toEqual([0.2, 1, 0.5]);
  const quiet = resamplePeaks([0.001, 0.002], 2);
  expect(Math.max(...quiet)).toBe(1);
  expect(quiet[0]).toBeCloseTo(0.5, 6);
});

test("空输入返回全 0 而不是空数组（渲染侧不必分支）", () => {
  expect(resamplePeaks([], 8)).toEqual(new Array(8).fill(0));
  expect(resamplePeaks(new Float32Array(0), 4)).toEqual([0, 0, 0, 0]);
});

test("全静音不产生 NaN/Infinity", () => {
  const peaks = resamplePeaks(new Float32Array(512), 16);
  expect(peaks).toHaveLength(16);
  expect(peaks.every((peak) => peak === 0)).toBe(true);
});

test("采样少于桶数时逐桶复用采样，不留空柱", () => {
  const peaks = resamplePeaks([1], 4);
  expect(peaks).toEqual([1, 1, 1, 1]);
});

test("桶数为 0 退化空数组", () => {
  expect(resamplePeaks([0.4, 0.6], 0)).toEqual([]);
});
