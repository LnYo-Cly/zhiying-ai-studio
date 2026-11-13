/** 音频波形峰值降采样（Y11c-2 K10）。
 *
 *  jsdom / Node 没有 AudioContext，解码不许进这里：本文件只吃 PCM 采样，
 *  是纯函数，长度/归一化/空输入都能直接单测。
 */

/** 波形柱数：64–128 区间取中，96 柱在卡片宽度下有足够细节又不至于挤成噪点。 */
export const AUDIO_WAVEFORM_BUCKETS = 96;

/**
 * 把 PCM 采样压成固定 `buckets` 段峰值，并按整段最大峰归一化到 0..1。
 * - 返回长度恒为 `buckets`：空输入给全 0，不返回空数组（渲染侧不必分支）。
 * - 归一化按全局最大峰：安静段落保留相对比例，不把底噪放大成满幅。
 * - `buckets <= 0` 退化为空数组（无柱可画）。
 */
export function resamplePeaks(samples: ArrayLike<number>, buckets: number = AUDIO_WAVEFORM_BUCKETS): number[] {
  const count = Math.max(0, Math.floor(buckets));
  const peaks = new Array<number>(count).fill(0);
  if (count === 0 || samples.length === 0) return peaks;
  for (let bucket = 0; bucket < count; bucket++) {
    const start = Math.floor((bucket * samples.length) / count);
    // 采样少于柱数时同一采样会落进多柱：至少取 1 个，避免空区间把波形挖空。
    const end = Math.max(start + 1, Math.floor(((bucket + 1) * samples.length) / count));
    let peak = 0;
    for (let index = start; index < end && index < samples.length; index++) {
      const value = Math.abs(samples[index]);
      if (value > peak) peak = value;
    }
    peaks[bucket] = peak;
  }
  const loudest = Math.max(...peaks);
  if (loudest <= 0) return peaks;
  return peaks.map((peak) => Math.min(1, peak / loudest));
}
