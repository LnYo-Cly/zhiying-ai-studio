/**
 * 多参考图排序纯函数工具（零依赖、不可变）：
 * 供 ComposerReferenceCards 与 ShotRefsBlock / CompositionSlot 共用。
 */

/** 将数组元素从 fromIndex 移至 toIndex，返回新数组；越界或同位不修改顺序。 */
export function reorderList<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  const length = items.length;
  if (length <= 1) return [...items];
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)) return [...items];
  if (fromIndex < 0 || fromIndex >= length || toIndex < 0 || toIndex >= length || fromIndex === toIndex) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/** 将指定索引的参考图置顶为首位（#1 首参考）。 */
export function moveToFront<T>(items: readonly T[], index: number): T[] {
  return reorderList(items, index, 0);
}

/** 将指定索引的参考图按偏移量 delta（如 -1 左移 / +1 右移）移动，自动钳制在有效边界内。 */
export function moveByDelta<T>(items: readonly T[], index: number, delta: number): T[] {
  const length = items.length;
  if (length <= 1 || !Number.isInteger(index) || index < 0 || index >= length || !Number.isInteger(delta) || delta === 0) {
    return [...items];
  }
  const target = Math.max(0, Math.min(length - 1, index + delta));
  return reorderList(items, index, target);
}

/** 统一参考权重序号徽标文案（首张高亮标「#1 首参考」，后续标「#2」「#3」…）。 */
export function formatRefRankBadge(index: number): {
  rank: number;
  label: string;
  shortLabel: string;
  isPrimary: boolean;
} {
  const rank = index + 1;
  const isPrimary = index === 0;
  return {
    rank,
    label: isPrimary ? "#1 首参考" : `#${rank}`,
    shortLabel: `#${rank}`,
    isPrimary,
  };
}
