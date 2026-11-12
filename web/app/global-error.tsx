"use client";

import { useEffect } from "react";
import {
  isDynamicModuleLoadError,
  readChunkReloadMarker,
  sessionMarkerStore,
  shouldAutoReloadChunkError,
  writeChunkReloadMarker,
} from "@/lib/zhiying/load-error-recovery";

/** 根布局错误边界：替换 root layout，必须自带 html/body 与内联样式（globals.css 此时不加载）。 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const chunkFailure = isDynamicModuleLoadError(error);
  useEffect(() => {
    const store = sessionMarkerStore();
    if (!shouldAutoReloadChunkError(error, readChunkReloadMarker(store))) return;
    writeChunkReloadMarker(store);
    window.location.reload();
  }, [error]);

  return (
    <html lang="zh-CN">
      <body style={{ margin: 0, minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "#0b0b0f", color: "#f5f5f7", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ width: "100%", maxWidth: 460, borderRadius: 16, border: "1px solid rgba(255,255,255,.12)", background: "rgba(255,255,255,.03)", padding: "32px 28px" }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>页面加载遇到问题</h1>
          <p style={{ margin: "12px 0 0", fontSize: 14, lineHeight: 1.7, color: "rgba(245,245,247,.65)" }}>
            {chunkFailure
              ? "部分页面资源未能加载，通常与网络波动或版本更新有关。可以重试当前页面，或刷新后重新载入。"
              : "当前页面暂时无法显示，请重试或刷新页面。如果持续出现，请稍后再来。"}
          </p>
          <div style={{ display: "flex", gap: 12, marginTop: 24, flexWrap: "wrap" }}>
            <button type="button" onClick={reset} style={{ padding: "10px 18px", borderRadius: 10, border: 0, cursor: "pointer", fontSize: 14, fontWeight: 600, background: "#6366f1", color: "#fff" }}>重试</button>
            <button type="button" onClick={() => window.location.reload()} style={{ padding: "10px 18px", borderRadius: 10, border: "1px solid rgba(255,255,255,.2)", cursor: "pointer", fontSize: 14, fontWeight: 600, background: "transparent", color: "#f5f5f7" }}>刷新页面</button>
          </div>
        </div>
      </body>
    </html>
  );
}
