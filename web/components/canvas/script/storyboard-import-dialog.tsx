"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  parseStoryboardImport,
  type ImportedStoryboardShot,
  type StoryboardImportFormat,
} from "@/lib/zhiying/storyboard-import";
import { StoryboardImportPreviewTable } from "./storyboard-import-preview";

const FORMAT_LABELS: Record<StoryboardImportFormat, string> = {
  json: "JSON",
  csv: "CSV",
  tsv: "TSV",
  markdown: "Markdown 表格",
  unknown: "未识别",
};

const SAMPLE_PLACEHOLDER = `粘贴 JSON / CSV / TSV 或 Markdown 表格，例如：
| 镜号 | 景别 | 运镜 | 画面 | 台词 | 角色 | 时长 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 全景 | 推镜 | 雨夜天台，霓虹倒映积水 | 今晚必须结束。 | 林晚 | 5s |`;

export type StoryboardImportMode = "append" | "replace";

export interface StoryboardImportDialogProps {
  open: boolean;
  existingShotCount: number;
  onImport: (shots: ImportedStoryboardShot[], mode: StoryboardImportMode) => void;
  onClose: () => void;
}

/** 分镜保真导入弹窗：支持粘贴或拖拽/上传 CSV / TSV / JSON / Markdown 表格，实时预览与追加/替换模式。 */
export function StoryboardImportDialog({
  open,
  existingShotCount,
  onImport,
  onClose,
}: StoryboardImportDialogProps) {
  const [rawText, setRawText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [mode, setMode] = useState<StoryboardImportMode>("append");
  const [dragActive, setDragActive] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const parsed = useMemo(() => parseStoryboardImport(rawText), [rawText]);

  const loadFile = async (file: File) => {
    setReadError(null);
    try {
      const content = await file.text();
      setRawText(content);
      setFileName(file.name);
    } catch {
      setReadError(`读取文件「${file.name}」失败，请直接复制内容粘贴`);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void loadFile(file);
  };

  const handleClose = () => {
    setDragActive(false);
    setReadError(null);
    onClose();
  };

  const handleConfirm = () => {
    if (!parsed.shots.length) return;
    onImport(parsed.shots, mode);
    setRawText("");
    setFileName(null);
    setReadError(null);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) handleClose(); }}>
      <DialogContent
        className="flex max-h-[86vh] w-[min(94vw,760px)] max-w-none flex-col gap-3 sm:max-w-[760px]"
        data-storyboard-import-dialog
      >
        <DialogHeader>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="size-4 text-canvas-emphasis" aria-hidden="true" />
            <DialogTitle>保真导入分镜</DialogTitle>
          </div>
          <DialogDescription>
            支持 JSON、CSV / TSV 与 Markdown 表格；自动识别中英文列头并完整保留镜号、景别、运镜、画面、提示词、台词、角色与时长。
          </DialogDescription>
        </DialogHeader>

        {/* 文件拖拽上传区 + 粘贴输入 */}
        <div
          className={`flex flex-col gap-2 rounded-xl border p-2.5 transition-colors ${
            dragActive
              ? "border-accent-info bg-accent-info/10"
              : "border-line-soft bg-surface-node/60"
          }`}
          onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          data-import-dropzone
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 border-line px-2.5 text-[11px] text-ink-soft hover:bg-surface-hover hover:text-ink"
              onClick={() => fileInputRef.current?.click()}
              data-import-file-btn
            >
              <Upload className="size-3.5" aria-hidden="true" />
              上传 .csv / .json / .md 文件
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.tsv,.json,.md,.markdown,.txt,text/csv,application/json,text/markdown"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void loadFile(file);
                e.target.value = "";
              }}
              data-import-file-input
            />
            {fileName ? (
              <Badge variant="secondary" className="gap-1 text-[10px]">
                {fileName}
                <button
                  type="button"
                  aria-label="清除导入文件"
                  className="ml-0.5 rounded hover:text-ink"
                  onClick={() => { setFileName(null); setRawText(""); }}
                >
                  <X className="size-2.5" />
                </button>
              </Badge>
            ) : (
              <span className="text-[11px] text-ink-floor">或将文件拖入此区域 / 直接粘贴表格文本</span>
            )}
            <div className="min-w-0 flex-1" />
            {rawText.trim() ? (
              <div className="flex items-center gap-1.5">
                <Badge
                  variant={parsed.format === "unknown" ? "outline" : "secondary"}
                  className="text-[10px]"
                  data-import-format={parsed.format}
                >
                  格式：{FORMAT_LABELS[parsed.format]}
                </Badge>
                {parsed.shots.length > 0 ? (
                  <Badge className="gap-1 bg-accent-success/15 text-[10px] text-accent-success" data-import-count={parsed.shots.length}>
                    <CheckCircle2 className="size-3" />
                    已解析 {parsed.shots.length} 镜
                  </Badge>
                ) : null}
                {parsed.warnings.length > 0 ? (
                  <Badge className="gap-1 bg-accent-warning/15 text-[10px] text-accent-warning" data-import-warning-count={parsed.warnings.length}>
                    <AlertTriangle className="size-3" />
                    {parsed.warnings.length} 条提示
                  </Badge>
                ) : null}
              </div>
            ) : null}
          </div>

          <Textarea
            value={rawText}
            onChange={(e) => { setRawText(e.target.value); setReadError(null); }}
            rows={5}
            placeholder={SAMPLE_PLACEHOLDER}
            aria-label="分镜导入内容"
            className="max-h-40 min-h-[104px] resize-y border-line-soft bg-surface-deep font-mono text-[11px] leading-5 text-ink placeholder:text-ink-floor"
            data-import-textarea
          />

          {readError ? (
            <p className="text-[11px] text-accent-danger" role="alert">{readError}</p>
          ) : null}
        </div>

        {/* 警告提示列表（若有部分字段回落或跳过行） */}
        {parsed.warnings.length > 0 ? (
          <div className="max-h-20 overflow-y-auto rounded-lg border border-accent-warning/30 bg-accent-warning/10 px-2.5 py-1.5 text-[11px] text-accent-warning" data-import-warnings>
            {parsed.warnings.slice(0, 6).map((w, idx) => (
              <p key={`${w.row}-${idx}`} className="leading-4">
                {w.row > 0 ? `第 ${w.row} 行：` : ""}{w.message}
              </p>
            ))}
            {parsed.warnings.length > 6 ? (
              <p className="text-[10px] opacity-80">…其余 {parsed.warnings.length - 6} 条提示已折叠</p>
            ) : null}
          </div>
        ) : null}

        {/* 实时解析预览表 */}
        <StoryboardImportPreviewTable shots={parsed.shots} />

        {/* 导入模式选择 */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-soft bg-surface-node/50 px-2.5 py-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-ink-muted">写入方式</span>
            <div className="inline-flex rounded-lg bg-surface-hover/60 p-0.5" role="group" aria-label="分镜导入模式">
              {([
                ["append", "追加到当前分镜"],
                ["replace", "替换当前分镜"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => setMode(value)}
                  data-import-mode={value}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    mode === value
                      ? "bg-surface-card text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {mode === "replace" && existingShotCount > 0 ? (
            <span className="text-[10px] text-accent-warning">将覆盖当前 {existingShotCount} 个已有镜头</span>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" className="text-xs" onClick={handleClose}>
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            className="text-xs"
            disabled={parsed.shots.length === 0}
            onClick={handleConfirm}
            data-import-confirm
          >
            导入 {parsed.shots.length > 0 ? `${parsed.shots.length} 个镜头` : "分镜"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** 轻量触发按钮 + 导入弹窗封装（与 ShotsComposeButton 同模式，保持 ShotsTab 精简）。 */
export function StoryboardImportButton({
  existingShotCount,
  onImport,
  onOpenChange,
  variant = "outline",
}: {
  existingShotCount: number;
  onImport: (shots: ImportedStoryboardShot[], mode: StoryboardImportMode) => void;
  onOpenChange?: (open: boolean) => void;
  variant?: "outline" | "default";
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    onOpenChange?.(open);
    return () => onOpenChange?.(false);
  }, [open, onOpenChange]);

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size="sm"
        className={variant === "outline"
          ? "h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink"
          : "h-7 gap-1.5 px-3 text-[11px]"}
        onClick={() => setOpen(true)}
        data-shots-import-trigger
      >
        <FileSpreadsheet className="size-3" aria-hidden="true" />
        导入分镜
      </Button>
      <StoryboardImportDialog
        open={open}
        existingShotCount={existingShotCount}
        onImport={onImport}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
