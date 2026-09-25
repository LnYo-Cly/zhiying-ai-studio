"use client";

/**
 * 生成确认偏好（P-D 成本知情）：「不再询问」持久化。
 * 节点 Composer 与 Agent request_generation 审批共用同一份偏好。
 */

export const GENERATION_AUTO_ALLOW_KEY = "zhiying.generation.autoAllow";

export function readGenerationAutoAllow(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(GENERATION_AUTO_ALLOW_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeGenerationAutoAllow(value: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GENERATION_AUTO_ALLOW_KEY, value ? "1" : "0");
  } catch {
    // localStorage 不可用时静默降级：仅本次会话不再自动放行（不落盘）。
  }
}
