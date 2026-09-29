"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { deliveryRefFromUrl, isAssetDeliveryUrlExpiring, resolveAssetDeliveryUrls } from "@/lib/zhiying/canvas-media-persist";

type PreviewPhase = "idle" | "refreshing" | "refreshed" | "stale" | "failed";
type PreviewState = {
  key: string;
  url: string;
  phase: PreviewPhase;
  /** 本次进入 refreshing 的触发方；stale/failed 阶段的语义差分用（auto=临近过期主动签 / error=媒体元素报错兜底）。 */
  trigger: "auto" | "error";
};

/**
 * 签名投递地址（300s TTL）的渲染时续签 hook：
 * - 临近过期（deliver 侧 30s 余量）主动重签，换源不中断展示；refreshed 态随新地址老化可再次主动续签。
 * - 媒体元素 error → 强制重签一次；换源后再 error 才进 failed（正常 broken 态）。
 * - projectId/assetId 缺省时从 canonical 投递 URL 自身反推（旧文档未写回稳定引用的兜底）。
 * - 并发去重不在这里做：resolveAssetDeliveryUrls 对同资产在途请求共享 Promise。
 */
export function useAssetDeliveryPreviewUrl(projectId?: string, assetId?: string, sourceUrl = "") {
  const derived = deliveryRefFromUrl(sourceUrl);
  const pid = projectId || derived?.projectId;
  const aid = assetId || derived?.assetId;
  const key = `${pid ?? ""}\u0000${aid ?? ""}\u0000${sourceUrl}`;
  const [state, setState] = useState<PreviewState | null>(null);
  const current = state?.key === key ? state : { key, url: sourceUrl, phase: "idle" as const, trigger: "auto" as const };
  const currentRef = useRef(current);
  currentRef.current = current;

  const refresh = useCallback((forceRefresh: boolean) => {
    const previous = currentRef.current;
    if (previous.phase === "refreshing" || previous.phase === "failed") return;
    // 换源成功后媒体仍报错 → 该源的兜底重试已用掉，进 failed。
    if (previous.phase === "refreshed" && forceRefresh) {
      const failed = { ...previous, phase: "failed" as const };
      currentRef.current = failed;
      setState(failed);
      return;
    }
    // stale = 主动续签失败过（不打紧：旧地址可能还能放）；error 兜底仍放行一次。
    if (previous.phase === "stale" && !forceRefresh) return;
    if (!pid || !aid) {
      const next = { ...previous, phase: forceRefresh ? "failed" as const : "stale" as const };
      currentRef.current = next;
      setState(next);
      return;
    }
    const pending = { ...previous, phase: "refreshing" as const, trigger: forceRefresh ? "error" as const : "auto" as const };
    currentRef.current = pending;
    setState(pending);
    void resolveAssetDeliveryUrls(pid, [aid], { forceRefresh })
      .then(([url]) => {
        const phase: PreviewPhase = url && url !== previous.url ? "refreshed" : forceRefresh ? "failed" : "stale";
        const next = { ...previous, url: phase === "refreshed" ? url : previous.url, phase };
        currentRef.current = next;
        setState(next);
      })
      .catch(() => {
        const next = { ...previous, phase: forceRefresh ? "failed" as const : "stale" as const };
        currentRef.current = next;
        setState(next);
      });
  }, [pid, aid]);

  const onError = useCallback(() => refresh(true), [refresh]);
  const onLoad = useCallback(() => {
    const previous = currentRef.current;
    if (previous.key !== key || previous.phase !== "refreshed") return;
    const ready = { ...previous, phase: "idle" as const };
    currentRef.current = ready;
    setState(ready);
  }, [key]);

  useEffect(() => {
    if ((current.phase === "idle" || current.phase === "refreshed") && current.url && isAssetDeliveryUrlExpiring(current.url)) refresh(false);
  }, [current.phase, current.url, key, refresh]);

  return {
    src: current.url,
    /** 任意在途续签（主动 or 兜底）。 */
    refreshing: current.phase === "refreshing",
    /** 媒体 error 触发的兜底换源中——可用于把已报错媒体临时替换为加载态。 */
    retrying: current.phase === "refreshing" && current.trigger === "error",
    /** 兜底重试已耗尽：渲染正常 broken 态。 */
    failed: current.phase === "failed",
    onError,
    onLoad,
  };
}
