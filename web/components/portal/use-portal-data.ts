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
  const requestRef = useRef<{ id: number; key: string; controller: AbortController | null }>({ id: 0, key: "", controller: null });

  const loadSummary = useCallback(async () => {
    requestRef.current.controller?.abort();
    const controller = new AbortController();
    const id = ++requestRef.current.id;
    requestRef.current = { id, key: "summary", controller };
    setSummaryState("loading");
    setSummaryError(null);
    setWorksState("initial-loading");
    try {
      const value = await fetchPortalOverview(controller.signal);
      if (!isCurrent(id, "summary")) return;
      setSummary(value);
      setFilter({ categoryId: "", query: "" });
      setWorks(value.works.items);
      setNextCursor(value.works.nextCursor);
      setWorksState(value.works.items.length === 0 ? "empty" : value.works.hasMore ? "ready" : "exhausted");
      setSummaryState(hasPortalContent(value) ? "ready" : "empty");
    } catch (error) {
      if (!isCurrent(id, "summary") || isAbortError(error)) return;
      setSummary(null);
      setWorks([]);
      setNextCursor(undefined);
      setSummaryError(error);
      setWorksError(error);
      setSummaryState("error");
      setWorksState("error");
    }
  }, []);

  useEffect(() => {
    void loadSummary();
    return () => requestRef.current.controller?.abort();
  }, [loadSummary]);

  const refreshWorks = useCallback(async (categoryId: string, query: string) => {
    const key = `${categoryId}\u0000${query}`;
    requestRef.current.controller?.abort();
    const controller = new AbortController();
    const id = ++requestRef.current.id;
    requestRef.current = { id, key, controller };
    setFilter({ categoryId, query });
    setWorksState("refreshing");
    setWorksError(null);
    try {
      const value = await fetchShowcaseWorks({ categoryId, query }, controller.signal);
      if (!isCurrent(id, key)) return;
      setWorks(value.items);
      setNextCursor(value.nextCursor);
      setWorksState(value.items.length === 0 ? "empty" : value.hasMore ? "ready" : "exhausted");
    } catch (error) {
      if (!isCurrent(id, key) || isAbortError(error)) return;
      setWorksError(error);
      setWorksState("error");
    }
  }, []);

  const appendWorks = useCallback(async () => {
    const { categoryId, query } = filter;
    if (!nextCursor || worksState === "appending" || worksState === "refreshing") return;
    const key = `${categoryId}\u0000${query}`;
    requestRef.current.controller?.abort();
    const controller = new AbortController();
    const id = ++requestRef.current.id;
    requestRef.current = { id, key, controller };
    setWorksState("appending");
    setWorksError(null);
    try {
      const value = await fetchShowcaseWorks({ categoryId, query, cursor: nextCursor }, controller.signal);
      if (!isCurrent(id, key)) return;
      setWorks((current) => [...current, ...value.items]);
      setNextCursor(value.nextCursor);
      setWorksState(value.items.length === 0 && !value.hasMore ? "exhausted" : value.hasMore ? "ready" : "exhausted");
    } catch (error) {
      if (!isCurrent(id, key) || isAbortError(error)) return;
      setWorksError(error);
      setWorksState("error");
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

  function isCurrent(id: number, key: string) {
    return requestRef.current.id === id && requestRef.current.key === key;
  }
}

function hasPortalContent(summary: PortalOverview) {
  return summary.banners.length > 0 || summary.skills.length > 0 || summary.categories.length > 0 || summary.works.items.length > 0 || summary.recentProjects.length > 0;
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}
