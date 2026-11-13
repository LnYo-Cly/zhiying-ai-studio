import type { ModelCatalogItem } from "./types";

export type ThinkingLevel = "OFF" | "LOW" | "MEDIUM" | "HIGH";

const ORDER: ThinkingLevel[] = ["OFF", "LOW", "MEDIUM", "HIGH"];
const LABELS: Record<ThinkingLevel, string> = {
  OFF: "关闭",
  LOW: "低",
  MEDIUM: "中",
  HIGH: "高",
};

/** UI options for the current model; empty means the selector must stay hidden. */
export function thinkingLevelOptions(model?: ModelCatalogItem | null): ThinkingLevel[] {
  const reasoning = model?.metadata?.reasoning;
  if (!reasoning || typeof reasoning !== "object" || Array.isArray(reasoning)) return [];
  const capability = reasoning as Record<string, unknown>;
  if (capability.supported !== true) return [];
  const declared = Array.isArray(capability.levels) ? capability.levels : [];
  const levels = new Set<ThinkingLevel>();
  for (const value of declared) {
    if (typeof value !== "string") continue;
    const level = value.trim().toUpperCase() as ThinkingLevel;
    if (ORDER.includes(level) && level !== "OFF") levels.add(level);
  }
  return ["OFF", ...ORDER.filter((level) => level !== "OFF" && levels.has(level))];
}

export function thinkingLevelLabel(level: ThinkingLevel): string {
  return LABELS[level];
}

export function asThinkingLevel(value: unknown): ThinkingLevel | null {
  return typeof value === "string" && ORDER.includes(value.toUpperCase() as ThinkingLevel)
    ? value.toUpperCase() as ThinkingLevel
    : null;
}
