"use client";

import { useRef, useState, type MouseEventHandler } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronRight,
  ChevronUp,
  Clapperboard,
  Film,
  KeyRound,
  Plus,
  Scissors,
  Sparkles,
  Upload,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DRAMA_WORKFLOW_TEMPLATES } from "@/lib/zhiying/drama-workflow-templates";

export type QuickstartTemplate = {
  id: string;
  label: string;
  modality: string;
  hint: string;
  flow: string;
  icon: LucideIcon;
};

const QUICKSTART_STEPS = [
  { index: 1, title: "选模板或建节点", active: true },
  { index: 2, title: "配 BYOK / 模型", active: false },
  { index: 3, title: "草稿试拍转正片", active: false },
] as const;

// 四个模板均映射到 canvas-workspace handleEmptyTemplate 已实现的真实工作流（图生视频试拍复用含首尾帧→视频候选的 opening 骨架）。
export const QUICKSTART_TEMPLATES: QuickstartTemplate[] = [
  {
    id: "script-to-video",
    label: "剧本 → 分镜 → 视频",
    modality: "全链路",
    hint: "角色、场景、首尾帧与视频候选一次铺好",
    flow: "opening",
    icon: Clapperboard,
  },
  {
    id: "character-turnaround",
    label: "角色三视图定妆",
    modality: "图像资产",
    hint: "锁定正侧背三视图、表情与服装，保持跨镜一致",
    flow: "image-assets:character-portrait",
    icon: UserRound,
  },
  {
    id: "image-to-video",
    label: "图生视频试拍",
    modality: "首尾帧试拍",
    hint: "用首尾帧画面驱动动态镜头，低成本验证运镜节奏",
    flow: "opening",
    icon: Film,
  },
  {
    id: "smart-clip",
    label: "智能剪辑成片",
    modality: "剪辑合成",
    hint: "把生成片段与音频拖进时间线，快速完成成片",
    flow: "clip",
    icon: Scissors,
  },
];

export function CanvasQuickstartGuide({
  onOpenMenu,
  onEmptyTemplate,
  onImportWorkflow,
  defaultCompact = false,
}: {
  onOpenMenu: MouseEventHandler<HTMLButtonElement>;
  onEmptyTemplate?: (flow: string) => void;
  onImportWorkflow?: (file: File) => void;
  defaultCompact?: boolean;
}) {
  const [compact, setCompact] = useState(defaultCompact);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  if (compact) {
    return (
      <div
        data-canvas-quickstart-compact="true"
        className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-full bg-surface-panel/90 px-4 py-2 ring-1 ring-line/75 backdrop-blur-md"
      >
        <span className="px-1 text-xs font-semibold text-ink-soft">从一个节点开始</span>
        <Button
          type="button"
          size="sm"
          onClick={onOpenMenu}
          className="h-8 rounded-full bg-canvas-emphasis px-3.5 text-xs font-semibold text-canvas-emphasis-foreground hover:opacity-90"
        >
          <Plus data-icon="inline-start" />
          添加空白节点
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded="false"
          onClick={() => setCompact(false)}
          className="h-8 rounded-full px-2.5 text-xs text-ink-muted hover:bg-surface-hover hover:text-ink"
        >
          <Sparkles className="size-3.5" aria-hidden="true" />
          展开引导
        </Button>
      </div>
    );
  }

  return (
    <section
      aria-label="创作者起手引导"
      data-canvas-quickstart-guide="true"
      className="pointer-events-auto w-full max-w-[700px] rounded-2xl bg-surface-app/80 px-6 py-7 text-left backdrop-blur-md sm:px-8 sm:py-8"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.025em] text-ink">从一个节点开始</h2>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
              <Sparkles className="size-3 text-[var(--brand)]" aria-hidden="true" />
              3 分钟快速出片
            </span>
          </div>
          <p className="mt-1.5 text-[13px] leading-5 text-ink-muted">
            选用一套成熟起手模板直接展开节点流，或在画布上添加空白节点自由编排。
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded="true"
          onClick={() => setCompact(true)}
          className="h-7 shrink-0 rounded-full px-2.5 text-xs text-ink-muted hover:bg-ink/[0.06] hover:text-ink"
        >
          <ChevronUp className="size-3.5" aria-hidden="true" />
          收起引导
        </Button>
      </div>

      <ol
        aria-label="三步出片流程"
        className="mt-6 flex flex-col gap-2.5 border-t border-line-soft/75 pt-4 sm:flex-row sm:items-center sm:gap-3"
      >
        {QUICKSTART_STEPS.map((step, index) => (
          <li key={step.index} className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular-nums ${step.active ? "bg-canvas-emphasis text-canvas-emphasis-foreground" : "bg-ink/[0.08] text-ink-muted"}`}
            >
              {step.index}
            </span>
            <span className={`truncate text-xs ${step.active ? "font-semibold text-ink" : "font-medium text-ink-muted"}`}>
              {step.title}
            </span>
            {index < QUICKSTART_STEPS.length - 1 ? (
              <ChevronRight className="ml-auto hidden size-3.5 shrink-0 text-ink-floor/70 sm:block" aria-hidden="true" />
            ) : null}
          </li>
        ))}
      </ol>

      {onEmptyTemplate ? (
        <div
          className="mt-5 grid grid-cols-1 border-y border-line-soft/75 sm:grid-cols-2 sm:gap-x-6"
          data-canvas-empty-templates
        >
          {QUICKSTART_TEMPLATES.map((template, index) => (
            <button
              key={template.id}
              type="button"
              onClick={() => onEmptyTemplate(template.flow)}
              className={`group flex items-start gap-3 px-2 py-4 text-left transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:bg-ink/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canvas-emphasis/40 ${index < 2 ? "border-b border-line-soft/60" : index === 2 ? "border-b border-line-soft/60 sm:border-b-0" : ""}`}
            >
              <template.icon
                className="mt-0.5 size-[18px] shrink-0 text-ink-muted transition-colors duration-150 group-hover:text-[var(--brand)]"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-[14px] font-semibold tracking-[-0.01em] text-ink group-hover:text-[var(--brand)]">
                    {template.label}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-ink-floor">
                    {template.modality}
                    <ArrowRight
                      className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-ink"
                      aria-hidden="true"
                    />
                  </span>
                </span>
                <span className="mt-1 block line-clamp-2 text-[12px] leading-[1.45] text-ink-muted">
                  {template.hint}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {onEmptyTemplate ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs" data-canvas-drama-templates>
          <span className="text-[11px] text-ink-floor">行业预设：</span>
          {DRAMA_WORKFLOW_TEMPLATES.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onEmptyTemplate(preset.flow)}
              title={preset.description}
              className="inline-flex items-center gap-1 rounded-full bg-ink/[0.045] px-2.5 py-1 text-[11px] font-medium text-ink-soft transition-colors duration-150 hover:bg-ink/[0.1] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canvas-emphasis/40"
            >
              <span>{preset.label}</span>
              <ArrowRight className="size-3 text-ink-floor" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            onClick={onOpenMenu}
            className="h-9 rounded-full bg-canvas-emphasis px-5 text-xs font-semibold text-canvas-emphasis-foreground transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98]"
          >
            <Plus data-icon="inline-start" />
            添加空白节点
          </Button>
          {onImportWorkflow ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-quickstart-import
                onClick={() => importInputRef.current?.click()}
                className="h-9 rounded-full px-3.5 text-xs font-medium text-ink-soft hover:bg-ink/[0.06] hover:text-ink"
              >
                <Upload className="size-3.5" aria-hidden="true" />
                导入 .zhiying.json
              </Button>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,.zhiying.json,application/json"
                className="hidden"
                aria-label="从起手引导导入工作流文件"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) onImportWorkflow(file);
                }}
              />
            </>
          ) : null}
          <span className="hidden text-[11px] text-ink-floor sm:inline">支持拖拽 .zhiying.json 到画布</span>
        </div>
        <Link
          href="/settings"
          className="group inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors duration-150 hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canvas-emphasis/40"
        >
          <KeyRound className="size-3.5 text-canvas-emphasis" aria-hidden="true" />
          <span>配置 BYOK 密钥</span>
          <ArrowRight className="size-3 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
