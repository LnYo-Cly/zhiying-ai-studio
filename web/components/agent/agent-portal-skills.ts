"use client";

// 公开技能目录分页拉取（GET /api/v1/portal/skills?query&cursor&limit，真实游标）。
// 供技能库 Dialog 与输入区 `/`、`、` 快捷选择共用同一份目录数据语义；
// 后端当前实现 query 只匹配 name/description，分类由已加载条目在前端派生，
// 分类数只代表已加载页，不伪装成全库总量。

import { useCallback, useRef, useState } from "react";
import { api } from "@/lib/auth/auth-client";
import { mapSkill, type PortalSkill } from "./agent-skill-cards";

export type PortalSkillsStatus = "idle" | "loading" | "ready" | "error";

export type PortalSkillsState = {
  skills: PortalSkill[];
  status: PortalSkillsStatus;
  hasMore: boolean;
  /** 服务端检索词（query 参数原样回传，区分「未搜索」与「搜索无结果」）。 */
  query: string;
  /** 已加载条目的真实分类（去重、按出现序），空串归入「未分类」。 */
  categories: string[];
  loadMore: () => void;
  /** 重新以 query 拉第一页（清空旧列表）。 */
  search: (query: string) => void;
  retry: () => void;
};

const DEFAULT_LIMIT = 60;

type Page = { items?: unknown[]; nextCursor?: string | null; hasMore?: boolean };

function categoriesOf(skills: PortalSkill[]): string[] {
  const seen = new Set<string>();
  for (const skill of skills) seen.add(skill.category?.trim() ? skill.category!.trim() : "未分类");
  return [...seen];
}

export function usePortalSkills(limit = DEFAULT_LIMIT): PortalSkillsState & { ensureLoaded: () => void } {
  const [skills, setSkills] = useState<PortalSkill[]>([]);
  const [status, setStatus] = useState<PortalSkillsStatus>("idle");
  const [hasMore, setHasMore] = useState(false);
  const [query, setQuery] = useState("");
  const cursorRef = useRef<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const lastQueryRef = useRef("");

  const fetchPage = useCallback(async (nextQuery: string, cursor: string | null, append: boolean) => {
    if (append && requestRef.current) return;
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    setStatus("loading");
    try {
      const params = new URLSearchParams({ limit: String(limit) });
      if (nextQuery) params.set("query", nextQuery);
      if (cursor) params.set("cursor", cursor);
      const page = await api<Page>(`/api/v1/portal/skills?${params}`, { signal: request.signal });
      if (request.signal.aborted) return;
      const items = (page.items ?? []).map(mapSkill).filter((item): item is PortalSkill => Boolean(item));
      setSkills((current) => append ? [...current, ...items] : items);
      cursorRef.current = page.nextCursor ?? null;
      setHasMore(Boolean(page.hasMore));
      setStatus("ready");
    } catch {
      if (request.signal.aborted) return;
      if (!append) setSkills([]);
      setStatus("error");
    } finally {
      if (requestRef.current === request) requestRef.current = null;
    }
  }, [limit]);

  const search = useCallback((nextQuery: string) => {
    const normalized = nextQuery.trim();
    lastQueryRef.current = normalized;
    setQuery(normalized);
    cursorRef.current = null;
    setHasMore(false);
    void fetchPage(normalized, null, false);
  }, [fetchPage]);

  const loadMore = useCallback(() => {
    if (!hasMore || requestRef.current) return;
    void fetchPage(lastQueryRef.current, cursorRef.current, true);
  }, [fetchPage, hasMore]);

  const retry = useCallback(() => {
    cursorRef.current = null;
    void fetchPage(lastQueryRef.current, null, false);
  }, [fetchPage]);

  /** 懒加载入口：弹层/斜杠建议首次需要数据时调用，重复调用不重复请求。 */
  const ensureLoaded = useCallback(() => {
    if (status === "idle" && !requestRef.current) void fetchPage(lastQueryRef.current, null, false);
  }, [fetchPage, status]);

  return { skills, status, hasMore, query, categories: categoriesOf(skills), loadMore, search, retry, ensureLoaded };
}
