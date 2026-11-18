"use client";

import { Badge } from "@/components/ui/badge";
import type { GenerationTaskRow } from "@/lib/zhiying/admin/ops-monitor";

function isLink(uri: string) {
  return /^https?:\/\//i.test(uri);
}

/** Y9-G14 展开详情：完整提示词摘要与原始参考媒体。 */
export function TaskExpandedDetail({ task }: { task: GenerationTaskRow }) {
  const references = task.referenceUris ?? [];

  return (
    <div className="grid gap-3 px-3 py-2 md:grid-cols-2">
      <section>
        <div className="text-[11px] font-bold text-muted-foreground">提示词摘要</div>
        {task.promptSummary ? (
          <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-foreground">
            {task.promptSummary}
          </p>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">—（该任务未携带提示词）</p>
        )}
      </section>

      <section>
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
          原始参考媒体
          <Badge variant="outline">{references.length}</Badge>
        </div>
        {references.length ? (
          <ul className="mt-1 space-y-1">
            {references.map((uri, index) => (
              <li key={`${uri}-${index}`} className="truncate text-xs">
                {uri === "[inline-media]" ? (
                  <Badge variant="secondary">内联媒体（已省略 base64）</Badge>
                ) : uri.startsWith("asset:") ? (
                  <Badge variant="outline" className="font-mono">{uri}</Badge>
                ) : isLink(uri) ? (
                  <a
                    href={uri}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary underline-offset-2 hover:underline"
                    title={uri}
                  >
                    {uri}
                  </a>
                ) : (
                  <span className="font-mono text-muted-foreground" title={uri}>{uri}</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">—（无参考媒体）</p>
        )}
      </section>

      {task.error?.message ? (
        <section className="md:col-span-2">
          <div className="text-[11px] font-bold text-destructive">错误</div>
          <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-card p-2 text-[11px] text-destructive">
            {task.error.message}
          </pre>
        </section>
      ) : null}
    </div>
  );
}
