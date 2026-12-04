"use client";

import { useState, type MouseEventHandler } from "react";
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
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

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
  defaultCompact = false,
}: {
  onOpenMenu: MouseEventHandler<HTMLButtonElement>;
  onEmptyTemplate?: (flow: string) => void;
  defaultCompact?: boolean;
}) {
  const [compact, setCompact] = useState(defaultCompact);

  if (compact) {
    return (
      <div
        data-canvas-quickstart-compact="true"
        className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-line bg-surface-panel/95 px-3.5 py-2.5 shadow-pop backdrop-blur-md"
      >
        <span className="px-1 text-xs font-semibold text-ink-soft">从一个节点开始</span>
        <Button
          type="button"
          size="sm"
          onClick={onOpenMenu}
          className="h-8 rounded-lg bg-canvas-emphasis px-3 text-xs font-semibold text-canvas-emphasis-foreground hover:opacity-90"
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
          className="h-8 rounded-lg px-2.5 text-xs text-ink-muted hover:bg-surface-hover hover:text-ink"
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
      className="pointer-events-auto w-full max-w-[660px] rounded-2xl border border-line bg-surface-panel/95 p-5 text-left shadow-pop backdrop-blur-md sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Badge
            variant="secondary"
            className="gap-1.5 border border-line-soft bg-surface-card px-2.5 py-0.5 text-[11px] font-semibold text-canvas-emphasis"
          >
            <Sparkles className="size-3" aria-hidden="true" />
            3 分钟快速出片
          </Badge>
          <h2 className="mt-2.5 text-lg font-bold tracking-[-0.015em] text-ink">从一个节点开始</h2>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            选用一套成熟起手模板直接展开节点流，或在画布上添加空白节点自由编排。
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded="true"
          onClick={() => setCompact(true)}
          className="h-7 shrink-0 rounded-lg px-2 text-xs text-ink-muted hover:bg-surface-hover hover:text-ink"
        >
          <ChevronUp className="size-3.5" aria-hidden="true" />
          收起引导
        </Button>
      </div>

      <ol
        aria-label="三步出片流程"
        className="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-line-soft bg-surface-card/75 px-3 py-2.5 sm:grid-cols-3 sm:gap-1"
      >
        {QUICKSTART_STEPS.map((step, index) => (
          <li key={step.index} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2">
              <span
                className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular-nums ${step.active ? "bg-canvas-emphasis text-canvas-emphasis-foreground" : "border border-line-strong bg-surface-panel text-ink-muted"}`}
              >
                {step.index}
              </span>
              <span className={`truncate text-xs ${step.active ? "font-semibold text-ink" : "font-medium text-ink-muted"}`}>
                {step.title}
              </span>
            </span>
            {index < QUICKSTART_STEPS.length - 1 ? (
              <ChevronRight className="hidden size-3.5 shrink-0 text-ink-floor sm:block" aria-hidden="true" />
            ) : null}
          </li>
        ))}
      </ol>

      {onEmptyTemplate ? (
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2" data-canvas-empty-templates>
          {QUICKSTART_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => onEmptyTemplate(template.flow)}
              className="group flex flex-col gap-2 rounded-xl border border-line-soft bg-surface-card/90 p-3.5 text-left transition-[background-color,border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-canvas-emphasis/60 hover:bg-surface-card hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canvas-emphasis/50 active:translate-y-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-line-soft bg-surface-node text-ink-soft transition-colors duration-150 group-hover:border-canvas-emphasis/40 group-hover:text-canvas-emphasis">
                  <template.icon className="size-4" aria-hidden="true" />
                </span>
                <Badge
                  variant="outline"
                  className="border-line-soft bg-surface-panel/80 text-[10px] font-medium text-ink-muted"
                >
                  {template.modality}
                </Badge>
              </div>
              <div className="min-w-0">
                <span className="flex items-center justify-between gap-1.5 text-[13px] font-semibold text-ink">
                  <span className="truncate">{template.label}</span>
                  <ArrowRight
                    className="size-3.5 shrink-0 text-ink-floor opacity-0 transition-[opacity,transform] duration-150 group-hover:translate-x-0.5 group-hover:text-canvas-emphasis group-hover:opacity-100 group-focus-visible:opacity-100"
                    aria-hidden="true"
                  />
                </span>
                <p className="mt-1 line-clamp-2 text-[11px] leading-[1.45] text-ink-muted">
                  {template.hint}
                </p>
              </div>
            </button>
          ))}
        </div>
      ) : null}

      <Separator className="my-4 bg-line-soft" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            onClick={onOpenMenu}
            className="h-9 rounded-xl bg-canvas-emphasis px-4 text-xs font-semibold text-canvas-emphasis-foreground transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98]"
          >
            <Plus data-icon="inline-start" />
            添加空白节点
          </Button>
          <span className="hidden text-[11px] text-ink-floor sm:inline">双击画布空白处也可快速创建</span>
        </div>
        <Link
          href="/settings"
          className="group inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-ink-muted transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canvas-emphasis/40"
        >
          <KeyRound className="size-3.5 text-canvas-emphasis" aria-hidden="true" />
          <span>配置 BYOK 密钥</span>
          <ArrowRight className="size-3 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
