"use client";

import { useEffect } from "react";

import { hydrateTheme } from "@/lib/theme/theme-store";

/**
 * 全站主题同步（挂在根 layout）：首帧后把持久化的明暗模式与皮肤主题包写到
 * documentElement。门户 `/`、画布 `/canvas`、设置 `/settings` 共用同一份状态，
 * 离开画布不会再被卸载路径重置回深色。
 */
export function ThemeSync() {
  useEffect(() => {
    hydrateTheme();
  }, []);
  return null;
}
