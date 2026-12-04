"use client";

import { Copy, Download, FileJson, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import {
  countExportableShots,
  serializeStoryboardCsv,
  serializeStoryboardJson,
  serializeStoryboardMarkdown,
  storyboardExportFilename,
  type StoryboardExportFormat,
} from "@/lib/zhiying/storyboard-export";
import type { ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";

function downloadTextFile(text: string, filename: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** 分镜表对称导出下拉菜单（Markdown / CSV / JSON / 一键复制 Markdown）。 */
export function StoryboardExportMenu({ content }: { content: ScriptNodeContentV2 }) {
  const count = countExportableShots(content);
  if (count === 0) return null;

  const triggerDownload = (format: StoryboardExportFormat) => {
    const text = format === "markdown"
      ? serializeStoryboardMarkdown(content)
      : format === "csv"
        ? serializeStoryboardCsv(content)
        : serializeStoryboardJson(content);
    const mime = format === "json"
      ? "application/json;charset=utf-8"
      : format === "csv"
        ? "text/csv;charset=utf-8"
        : "text/markdown;charset=utf-8";
    downloadTextFile(text, storyboardExportFilename(format), mime);
    toast.add({ title: `已导出 ${count} 条分镜（${format.toUpperCase()}）` });
  };

  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(serializeStoryboardMarkdown(content));
      toast.add({ title: `已复制 ${count} 条分镜的 Markdown 表格` });
    } catch {
      toast.add({ title: "当前浏览器不允许访问剪贴板" });
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-storyboard-export-trigger
            className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink"
          />
        }
      >
        <Download className="size-3" />
        导出分镜
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuItem onClick={() => triggerDownload("markdown")}>
          <FileText className="size-3.5" /> Markdown (.md)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => triggerDownload("csv")}>
          <FileSpreadsheet className="size-3.5" /> CSV 表格 (.csv)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => triggerDownload("json")}>
          <FileJson className="size-3.5" /> JSON (.json)
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void copyMarkdown()}>
          <Copy className="size-3.5" /> 复制 Markdown 表格
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
