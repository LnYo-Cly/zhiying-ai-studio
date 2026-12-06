"use client";

import { useEffect, useState } from "react";
import { CircleAlert, Loader2 } from "lucide-react";

import { ScrollArea } from "@/components/ui/scroll-area";
import {
  listProjectActivity,
  type ProjectActivityCategory,
  type ProjectActivityItem,
} from "@/lib/zhiying/project-activity-api";

const FILTERS: { value: ProjectActivityCategory | "all"; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "generation", label: "生成" },
  { value: "canvas", label: "画布" },
  { value: "comment", label: "评论" },
];

const CATEGORY_LABELS: Record<ProjectActivityCategory, string> = {
  generation: "生成",
  canvas: "画布",
  comment: "评论",
};

/** C2 项目活动流：挂载即拉一次，分类在本地过滤（后端一次给够 40 条）。 */
export function ProjectActivityPanel({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<ProjectActivityItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<ProjectActivityCategory | "all">("all");

  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setFailed(false);
    listProjectActivity(projectId)
      .then((activity) => {
        if (!cancelled) setItems(activity.items);
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(true);
        setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const visible = (items ?? []).filter((item) => filter === "all" || item.category === filter);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2" data-project-activity>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="项目动态分类筛选">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            data-activity-filter={option.value}
            aria-pressed={filter === option.value}
            onClick={() => setFilter(option.value)}
            className={`rounded border px-1.5 py-0.5 text-[11px] transition ${
              filter === option.value
                ? "border-line-strong bg-surface-hover text-ink"
                : "border-line-soft text-ink-muted hover:bg-surface-hover hover:text-ink"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      {items === null ? (
        <p className="flex items-center gap-1.5 px-1 py-2 text-[11px] text-ink-floor">
          <Loader2 className="size-3 animate-spin" /> 加载中…
        </p>
      ) : failed ? (
        <p className="flex items-center gap-1.5 px-1 py-2 text-[11px] text-ink-floor">
          <CircleAlert className="size-3" /> 加载项目动态失败，请稍后重试
        </p>
      ) : visible.length === 0 ? (
        <p className="px-1 py-2 text-[11px] text-ink-floor">
          {items.length === 0 ? "暂无项目动态" : "该分类下暂无动态"}
        </p>
      ) : (
        <ScrollArea className="h-80">
          <ul className="flex flex-col gap-1 pr-2">
            {visible.map((item) => (
              <li
                key={item.id}
                data-activity-item={item.category}
                className="rounded border border-line-soft px-2 py-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="shrink-0 rounded bg-surface-hover px-1 py-0.5 text-[11px] text-ink-muted">
                      {CATEGORY_LABELS[item.category]}
                    </span>
                    <span className="truncate text-[11px] font-semibold text-ink">
                      {item.actorName || "系统"}
                    </span>
                  </span>
                  <time className="shrink-0 text-[11px] text-ink-floor" dateTime={item.occurredAt}>
                    {formatRelativeTime(item.occurredAt)}
                  </time>
                </div>
                <p className="mt-0.5 text-[11px] text-ink-soft">{item.summary}</p>
                {item.detail ? (
                  <p className="line-clamp-2 text-[11px] text-ink-floor">{item.detail}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
    </div>
  );
}

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return date.toLocaleDateString("zh-CN");
}
