"use client";

/**
 * 图片悬浮工具条的扩展菜单：
 *  - 处理▾：本地算法组（裁剪/宫格切分/调整尺寸/标注/旋转）+ 查看节点派生（全景/调色/对比）
 *    + 编辑副本（空图片节点 + 原图参考输入）+ 专用算法缺口（去背景/AI图层拆分，显式不可用）；
 *  - 编辑▾：模型编辑组（文字编辑/表情/质感/多角度/打光/设定图），
 *    走 zhiying:composer-edit 真实编辑链路，不冒充本地算法。
 * 动作串协议见 node-media-toolbar-actions.ts（transform|/view-create|/edit-prompt|）。
 */
import { useState } from "react";
import {
  Brush,
  ChevronDown,
  CopyPlus,
  Crop,
  Grid3x3,
  ImagePlus,
  Layers,
  Mountain,
  Palette,
  Proportions,
  RotateCcw,
  RotateCw,
  ScanFace,
  Sparkles,
  Wand2,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { IMAGE_MODEL_EDIT_PRESETS, type ImageModelEditKey } from "./image-edit-presets";
import { AnnotateEditor, CropEditor } from "./image-toolbar-editors";
import type { NormalizedRect } from "./image-transform";
import type { AnnotateStroke } from "./image-transform-render";

const itemClass = "flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs text-ink transition hover:bg-surface-hover";
const menuItemClass = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-ink transition hover:bg-surface-hover";
const disabledItemClass = "flex w-full cursor-not-allowed items-center gap-2 rounded-md px-2 py-1.5 text-xs text-ink-floor opacity-60";

type ProcessTool = "crop" | "annotate" | null;

/** 处理▾：本地变换 + 查看节点派生 + 专用算法缺口（不可用项写明缺什么）。 */
export function ImageProcessMenu({ onAction, resolveImageSrc }: {
  onAction: (action: string) => void;
  resolveImageSrc: () => string | null;
}) {
  const [open, setOpen] = useState(false);
  const [tool, setTool] = useState<ProcessTool>(null);
  const [src, setSrc] = useState<string | null>(null);

  const openTool = (next: Exclude<ProcessTool, null>) => {
    const url = resolveImageSrc();
    if (!url) return;
    setSrc(url);
    setTool(next);
  };
  const apply = (action: string) => {
    setOpen(false);
    setTool(null);
    onAction(action);
  };
  const back = () => setTool(null);

  const localItems = [
    { id: "crop", label: "裁剪", icon: Crop, run: () => openTool("crop") },
    { id: "annotate", label: "标注", icon: Brush, run: () => openTool("annotate") },
    { id: "slice-2", label: "宫格切分 2×2", icon: Grid3x3, run: () => apply(`transform|slice|${JSON.stringify({ cols: 2, rows: 2 })}`) },
    { id: "slice-3", label: "宫格切分 3×3", icon: Grid3x3, run: () => apply(`transform|slice|${JSON.stringify({ cols: 3, rows: 3 })}`) },
    { id: "resize-0.5", label: "尺寸 50%", icon: Proportions, run: () => apply(`transform|resize|${JSON.stringify({ scale: 0.5 })}`) },
    { id: "resize-1.5", label: "尺寸 150%", icon: Proportions, run: () => apply(`transform|resize|${JSON.stringify({ scale: 1.5 })}`) },
    { id: "rotate-left", label: "向左转 90°", icon: RotateCcw, run: () => apply(`transform|rotate|${JSON.stringify({ direction: "left" })}`) },
    { id: "rotate-right", label: "向右转 90°", icon: RotateCw, run: () => apply(`transform|rotate|${JSON.stringify({ direction: "right" })}`) },
    { id: "edit-copy", label: "创建编辑副本", icon: CopyPlus, run: () => apply("edit-copy") },
    { id: "resize-2", label: "尺寸 200%", icon: Proportions, run: () => apply(`transform|resize|${JSON.stringify({ scale: 2 })}`) },
  ] as const;
  const viewItems = [
    { label: "全景图 · 球面", icon: Mountain, run: () => apply("view-create|panorama|spherical") },
    { label: "全景图 · 柱面", icon: Mountain, run: () => apply("view-create|panorama|cylindrical") },
    { label: "调色节点", icon: Palette, run: () => apply("view-create|colorgrade") },
    { label: "对比节点", icon: ImagePlus, run: () => apply("view-create|compare") },
  ] as const;
  const unavailable = [
    { label: "去背景", icon: ScanFace, reason: "缺专用去背/抠图模型服务" },
    { label: "AI 图层拆分", icon: Layers, reason: "缺图层拆分模型服务" },
  ] as const;

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setTool(null); }}>
      <PopoverTrigger className={itemClass} aria-label="处理" title="本地处理 / 查看节点">
        <Crop className="size-3.5 shrink-0 opacity-90" />
        <span className="whitespace-nowrap">处理</span>
        <ChevronDown className="size-3 shrink-0 opacity-70" />
      </PopoverTrigger>
      <PopoverContent className={`${tool ? "w-auto" : "w-52"} p-1`} align="center">
        {tool === "crop" && src ? (
          <CropEditor src={src} onBack={back} onApply={(rect: NormalizedRect) => apply(`transform|crop|${JSON.stringify({ rect })}`)} />
        ) : tool === "annotate" && src ? (
          <AnnotateEditor src={src} onBack={back} onApply={(strokes: AnnotateStroke[]) => apply(`transform|annotate|${JSON.stringify({ strokes })}`)} />
        ) : (
          <>
            <div className="px-2 pb-0.5 pt-1 text-[11px] font-semibold text-ink-floor">本地处理</div>
            {localItems.map(({ id, label, icon: Icon, run }) => (
              <button key={id} type="button" className={menuItemClass} onClick={run}>
                <Icon className="size-3.5 text-ink-muted" aria-hidden />
                {label}
              </button>
            ))}
            <div className="mx-1 my-1 border-t border-line-soft" />
            <div className="px-2 pb-0.5 text-[11px] font-semibold text-ink-floor">查看节点</div>
            {viewItems.map(({ label, icon: Icon, run }) => (
              <button key={label} type="button" className={menuItemClass} onClick={run}>
                <Icon className="size-3.5 text-ink-muted" aria-hidden />
                {label}
              </button>
            ))}
            <div className="mx-1 my-1 border-t border-line-soft" />
            {unavailable.map(({ label, icon: Icon, reason }) => (
              <span key={label} className={disabledItemClass} title={`${reason}（未实现）`} aria-disabled="true">
                <Icon className="size-3.5 shrink-0" aria-hidden />
                <span className="shrink-0">{label}</span>
                <span className="ml-auto truncate text-[11px]">{reason}</span>
              </span>
            ))}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

const MODEL_EDIT_ITEMS: { key: ImageModelEditKey; label: string }[] = [
  { key: "text-edit", label: "文字编辑" },
  { key: "expression", label: "表情调整" },
  { key: "texture", label: "质感调整" },
  { key: "angle", label: "多角度" },
  { key: "relight", label: "打光" },
  { key: "character-sheet", label: "设定图" },
];

const GRID_SECTIONS: Array<{ title: string; items: Array<{ key: ImageModelEditKey; label: string }> }> = [
  {
    title: "宫格生成",
    items: [
      { key: "nine-grid", label: "多机位九宫格" },
      { key: "four-grid", label: "剧情推演四宫格" },
      { key: "grid-25", label: "25宫格连贯分镜" },
    ],
  },
  {
    title: "设定图",
    items: [
      { key: "face-three-view", label: "角色脸部三视图" },
      { key: "product-three-view", label: "产品三视图" },
      { key: "character-three-view", label: "角色三视图" },
    ],
  },
  {
    title: "光影推演",
    items: [
      { key: "light-correction", label: "电影级光影校正" },
      { key: "projection-after", label: "画面推演·3秒后" },
      { key: "projection-before", label: "画面推演·5秒前" },
    ],
  },
];

/** 宫格▾：九宫格/三视图/推演组——同走 Composer 提交。 */
export function ImageGridMenu({ onAction }: { onAction: (action: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={itemClass} aria-label="宫格生成" title="宫格生成（Composer 提交）">
        <Grid3x3 className="size-3.5 shrink-0 opacity-90" />
        <span className="whitespace-nowrap">宫格</span>
        <ChevronDown className="size-3 shrink-0 opacity-70" />
      </PopoverTrigger>
      <PopoverContent className="w-52 p-1" align="center">
        {GRID_SECTIONS.map((section, index) => (
          <div key={section.title}>
            {index > 0 ? <div className="mx-1 my-1 border-t border-line-soft" /> : null}
            <div className="px-2 pb-0.5 pt-1 text-[11px] font-semibold text-ink-floor">{section.title}</div>
            {section.items.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                className={menuItemClass}
                title={IMAGE_MODEL_EDIT_PRESETS[key]}
                onClick={() => { setOpen(false); onAction(`edit-prompt|${key}`); }}
              >
                <Sparkles className="size-3.5 text-ink-muted" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** 编辑▾：模型编辑组——每项打开 Composer 预填编辑提示词（真实模型任务）。 */
export function ImageModelEditMenu({ onAction }: { onAction: (action: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={itemClass} aria-label="模型编辑" title="模型编辑（Composer 提交）">
        <Wand2 className="size-3.5 shrink-0 opacity-90" />
        <span className="whitespace-nowrap">编辑</span>
        <ChevronDown className="size-3 shrink-0 opacity-70" />
      </PopoverTrigger>
      <PopoverContent className="w-52 p-1" align="center">
        <div className="px-2 pb-0.5 pt-1 text-[11px] font-semibold text-ink-floor">模型编辑（经 Composer 提交）</div>
        {MODEL_EDIT_ITEMS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            className={menuItemClass}
            title={IMAGE_MODEL_EDIT_PRESETS[key]}
            onClick={() => { setOpen(false); onAction(`edit-prompt|${key}`); }}
          >
            <Sparkles className="size-3.5 text-ink-muted" aria-hidden />
            {label}
          </button>
        ))}
        <div className="mx-1 my-1 border-t border-line-soft" />
        <button
          type="button"
          className={menuItemClass}
          title={IMAGE_MODEL_EDIT_PRESETS["ai-panorama"]}
          onClick={() => { setOpen(false); onAction("edit-prompt|ai-panorama"); }}
        >
          <Mountain className="size-3.5 text-ink-muted" aria-hidden />
          AI 生成全景图
        </button>
      </PopoverContent>
    </Popover>
  );
}
