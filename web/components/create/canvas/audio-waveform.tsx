"use client";

/** 音频卡片波形（Y11c-2 K10）：峰值由 resamplePeaks 归一化到 0..1，播放进度用颜色分段。
 *  SVG 单层，不引第三方图表库；peaks 为空时调用方不渲染本组件（回退装饰柱）。 */
export function AudioWaveform({ peaks, progress }: { peaks: number[]; progress: number }) {
  const count = peaks.length;
  if (count === 0) return null;
  const played = Math.round(Math.min(1, Math.max(0, progress)) * count);
  const bar = (peak: number, index: number) => {
    const height = Math.max(2, peak * 100);
    return { x: (index * 100) / count, y: (100 - height) / 2, width: (100 / count) * 0.72, height };
  };
  return (
    <svg data-audio-waveform data-waveform-bars={count} viewBox="0 0 100 100" preserveAspectRatio="none" className="h-14 w-full" aria-hidden="true" role="presentation">
      <g fill="var(--color-ink)" fillOpacity="0.26">
        {peaks.map((peak, index) => (index < played ? null : <rect key={index} {...bar(peak, index)} />))}
      </g>
      <g fill="var(--color-canvas-emphasis)" fillOpacity="0.92">
        {peaks.map((peak, index) => (index < played ? <rect key={index} {...bar(peak, index)} /> : null))}
      </g>
    </svg>
  );
}
