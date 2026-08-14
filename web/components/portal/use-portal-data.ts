"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchPortalOverview, fetchShowcaseWorks, type PortalOverview, type ShowcaseWorkCard } from "./portal-api";

export type PortalOverviewState = "idle" | "loading" | "ready" | "empty" | "error";
export type ShowcaseWorksState = "initial-loading" | "refreshing" | "appending" | "ready" | "empty" | "error" | "exhausted";

export function usePortalData() {
  const [summaryState, setSummaryState] = useState<PortalOverviewState>("idle");
  const [summary, setSummary] = useState<PortalOverview | null>(null);
  const [summaryError, setSummaryError] = useState<unknown>(null);
  const [works, setWorks] = useState<ShowcaseWorkCard[]>([]);
  const [worksState, setWorksState] = useState<ShowcaseWorksState>("initial-loading");
  const [worksError, setWorksError] = useState<unknown>(null);
  const [filter, setFilter] = useState({ categoryId: "", query: "" });
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  // summary 与 works 是两条独立数据流，各自持有独立的取消控制器与序列号，
  // 互不打断：works 的刷新不得 abort 在途的 overview，否则 overview 永久卡 loading。
  const summaryRef = useRef<{ id: number; controller: AbortController | null }>({ id: 0, controller: null });
  const worksRef = useRef<{ id: number; key: string; controller: AbortController | null }>({ id: 0, key: "", controller: null });

  const loadSummary = useCallback(async () => {
    summaryRef.current.controller?.abort();
    const controller = new AbortController();
    const id = ++summaryRef.current.id;
    summaryRef.current = { id, controller };
    setSummaryState("loading");
    setSummaryError(null);
    try {
      const value = await fetchPortalOverview(controller.signal);
      if (summaryRef.current.id !== id) return;
      setSummary(value);
      // 仅当用户尚未发起独立的作品查询时，才用 overview 内嵌的首屏作品播种 works；
      // 否则晚到的 overview 会覆盖用户已选的分类/搜索结果。
      if (worksRef.current.id === 0) {
        setFilter({ categoryId: "", query: "" });
        setWorks(value.works.items);
        setNextCursor(value.works.nextCursor);
        setWorksState(value.works.items.length === 0 ? "empty" : value.works.hasMore ? "ready" : "exhausted");
      }
      setSummaryState(hasPortalContent(value) ? "ready" : "empty");
    } catch (error) {
      if (summaryRef.current.id !== id || isAbortError(error)) return;
      setSummary(null);
      setSummaryError(error);
      setSummaryState("error");
      if (worksRef.current.id === 0) {
        setWorks([]);
        setNextCursor(undefined);
        setWorksError(error);
        setWorksState("error");
      }
    }
  }, []);

  useEffect(() => {
    void loadSummary();
    return () => summaryRef.current.controller?.abort();
  }, [loadSummary]);

  const refreshWorks = useCallback(async (categoryId: string, query: string) => {
    const key = worksKey(categoryId, query);
    worksRef.current.controller?.abort();
    const controller = new AbortController();
    const id = ++worksRef.current.id;
    worksRef.current = { id, key, controller };
    setFilter({ categoryId, query });
    setWorksState("refreshing");
    setWorksError(null);
    try {
      const value = await fetchShowcaseWorks({ categoryId, query }, controller.signal);
      if (!isCurrentWorks(id, key)) return;
      setWorks(value.items);
      setNextCursor(value.nextCursor);
      setWorksState(value.items.length === 0 ? "empty" : value.hasMore ? "ready" : "exhausted");
    } catch (error) {
      if (!isCurrentWorks(id, key) || isAbortError(error)) return;
      setWorksError(error);
      setWorksState("error");
    }

    function isCurrentWorks(currentId: number, currentKey: string) {
      return worksRef.current.id === currentId && worksRef.current.key === currentKey;
    }
  }, []);

  const appendWorks = useCallback(async () => {
    const { categoryId, query } = filter;
    if (!nextCursor || worksState === "appending" || worksState === "refreshing") return;
    const key = worksKey(categoryId, query);
    worksRef.current.controller?.abort();
    const controller = new AbortController();
    const id = ++worksRef.current.id;
    worksRef.current = { id, key, controller };
    setWorksState("appending");
    setWorksError(null);
    try {
      const value = await fetchShowcaseWorks({ categoryId, query, cursor: nextCursor }, controller.signal);
      if (!isCurrentWorks(id, key)) return;
      setWorks((current) => [...current, ...value.items]);
      setNextCursor(value.nextCursor);
      setWorksState(value.items.length === 0 && !value.hasMore ? "exhausted" : value.hasMore ? "ready" : "exhausted");
    } catch (error) {
      if (!isCurrentWorks(id, key) || isAbortError(error)) return;
      setWorksError(error);
      setWorksState("error");
    }

    function isCurrentWorks(currentId: number, currentKey: string) {
      return worksRef.current.id === currentId && worksRef.current.key === currentKey;
    }
  }, [filter, nextCursor, worksState]);

  return {
    summary,
    summaryState,
    summaryError,
    works,
    worksState,
    worksError,
    filter,
    nextCursor,
    reload: loadSummary,
    refreshWorks,
    appendWorks,
  };
}

// 结构化 key，避免分隔符字符碰撞（query 可含任意字符）。
function worksKey(categoryId: string, query: string) {
  return JSON.stringify([categoryId, query]);
}

function hasPortalContent(summary: PortalOverview) {
  return summary.banners.length > 0 || summary.skills.length > 0 || summary.categories.length > 0 || summary.works.items.length > 0 || summary.recentProjects.length > 0;
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}
