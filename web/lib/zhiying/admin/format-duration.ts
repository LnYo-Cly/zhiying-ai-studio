/** 管理台耗时展示：ms → 可读（66.8s / 2.1 分），null 用 —。 */
export function formatDurationMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const value = Math.max(0, ms);
  if (value < 1000) return `${Math.round(value)} ms`;
  // 10 分钟内保留秒（审查基线：66766ms → 66.8s）
  if (value < 600_000) {
    const seconds = value / 1000;
    const text = seconds >= 100 ? seconds.toFixed(0) : seconds.toFixed(1);
    return `${text.replace(/\.0$/, "")}s`;
  }
  if (value < 3_600_000) {
    const minutes = value / 60_000;
    return `${minutes.toFixed(1).replace(/\.0$/, "")} 分`;
  }
  const hours = value / 3_600_000;
  return `${hours.toFixed(1).replace(/\.0$/, "")} 时`;
}
