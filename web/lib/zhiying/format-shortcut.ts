// 快捷键 hint 的平台化展示：descriptor 一律用 Mac 字形规范书写（⌘=主修饰键、⇧、⌥），
// Apple 平台原样显示，Windows/Linux 映射为 Ctrl/Shift/Alt 文案并按 Windows 习惯排序。

const GLYPH_LABELS: Record<string, "Ctrl" | "Shift" | "Alt"> = { "⌘": "Ctrl", "⇧": "Shift", "⌥": "Alt" };
const MODIFIER_ORDER = { Ctrl: 0, Alt: 1, Shift: 2 } as const;

/** 运行时平台串；userAgentData → platform → userAgent 逐层回退，SSR/测试环境为 ""。 */
export function detectPlatform(): string {
  if (typeof navigator === "undefined") return "";
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return nav.userAgentData?.platform || nav.platform || nav.userAgent || "";
}

export function isApplePlatform(platform: string = detectPlatform()): boolean {
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/**
 * "⇧⌘Z" → macOS 原样；非 Apple → "Ctrl+Shift+Z"（修饰键按 Ctrl→Alt→Shift 规范排序）。
 * 不含字形的 descriptor（"0"、"双击画布"）原样返回。
 */
export function formatShortcut(descriptor: string, platform: string = detectPlatform()): string {
  if (isApplePlatform(platform)) return descriptor;
  const modifiers = new Set(
    [...descriptor].filter((ch) => ch in GLYPH_LABELS).map((ch) => GLYPH_LABELS[ch]),
  );
  const key = descriptor.replace(/[⌘⇧⌥]/gu, "").trim();
  const ordered = [...modifiers].sort((a, b) => MODIFIER_ORDER[a] - MODIFIER_ORDER[b]);
  return key ? [...ordered, key].join("+") : ordered.join("+");
}
