"use client";

import { ThemeProvider } from "next-themes";

/**
 * 主题提供者。class 策略（`.dark`）与 globals.css 的
 * `@custom-variant dark (&:is(.dark *))` 及暗房阶梯变量（sf / ln / ik 三组）对齐。
 * 深色为默认，保持既有观感；system 让首次访问跟随系统偏好。
 */
export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      {children}
    </ThemeProvider>
  );
}
