"use client";

import { useRef, useState } from "react";
import {
  AudioLines,
  Brush,
  Captions,
  ChevronDown,
  Clapperboard,
  Download,
  Expand,
  Film,
  Frame,
  Highlighter,
  ImagePlay,
  Maximize2,
  RectangleHorizontal,
  RectangleVertical,
  RefreshCw,
  Sparkles,
  Square,
  Type,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { NodeRefineAction } from "./node-refine-actions";
import { ImageGridMenu, ImageModelEditMenu, ImageProcessMenu } from "./nodes/image/image-toolbar-menus";

const itemClass = "flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-ink transition hover:bg-surface-hover";
const menuItemClass = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] text-ink transition hover:bg-surface-hover";

/** LibTV §11.21 / 截图 20：有内容视频/图片选中时，宽于节点、居中的浮动顶栏。
 *  LibTV1.5 对齐：视频侧增 重拍▾(重拍本段+智能续写)/逐帧拉片▾/创意片头/尾帧→下镜；
 *  每项都接真实链路（node-media-toolbar-actions 分发 window 事件），无假按钮。 */
export function MediaNodeContentToolbar({
  kind,
  nodeId,
  refineActions,
  onAction,
}: {
  kind: "image" | "video";
  /** 页面级头条挂载时传：裁剪/标注编辑器底图改按 nodeId 从 document 查。 */
  nodeId?: string;
  /** G11 节点级 refine 动作（refine:* id，注册表 node-refine-actions.ts） */
  refineActions?: NodeRefineAction[];
  onAction: (action: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  // 裁剪/标注编辑器要显示当前图：卡内挂载时读祖先卡牌预览，页面级挂载时按 nodeId 查。
  // （单图/多图轮播两种预览壳；像素处理走 nodePrimaryImageUrl 原图，这里只用于编辑器底图）。
  const resolveImageSrc = () => {
    const scope = nodeId ? document.querySelector(`[data-node-id="${nodeId}"]`) : rootRef.current?.closest("[data-node-card]");
    const img = scope?.querySelector<HTMLImageElement>("[data-image-content-preview] img, [data-image-carousel-preview] img");
    return img?.currentSrc || img?.src || null;
  };
  const items = kind === "video"
    ? [
        { id: "tail-frame", label: "尾帧→下镜", icon: ImagePlay },
        { id: "subtitle", label: "字幕", icon: Captions },
        { id: "to-timeline", label: "送往智能剪辑", icon: Clapperboard },
        { id: "download", label: "下载", icon: Download, iconOnly: true },
        { id: "expand", label: "全屏", icon: Maximize2, iconOnly: true },
        { id: "extract-audio", label: "提取音频", icon: AudioLines },
      ]
    : [
        { id: "reshoot", label: "重渲", icon: RefreshCw },
        { id: "inpaint", label: "局部重绘", icon: Brush },
        // 高清/变体是 Composer 模型编辑（预填提示词），不是专用超分/变体算法——hint 如实说明。
        { id: "hd", label: "高清", icon: Highlighter, hint: "模型编辑：经 Composer 提交图像编辑模型，非专用超分算法" },
        { id: "vary", label: "变体", icon: Sparkles, hint: "模型编辑：经 Composer 提交图像编辑模型" },
        { id: "download", label: "下载", icon: Download, iconOnly: true },
        { id: "expand", label: "展开", icon: Expand, iconOnly: true },
      ];

  return (
    <div ref={rootRef} className="pointer-events-none absolute left-1/2 top-0 z-40 h-0 w-0" data-node-floating-ui data-media-content-toolbar>
      <div
        className="pointer-events-auto absolute left-1/2 top-[-70px] flex items-center gap-0.5 rounded-[12px] border border-line-strong bg-surface-toolbar px-1.5 py-1 shadow-card"
        style={{ transform: "translateX(-50%) scale(var(--canvas-inv-zoom, 1))", transformOrigin: "center bottom" }}
        role="toolbar"
        aria-label={kind === "video" ? "视频内容工具条" : "图片内容工具条"}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {kind === "video" ? <VideoReshootMenu onAction={onAction} /> : null}
        {kind === "video" ? <FrameStripMenu onAction={onAction} /> : null}
        {kind === "video" ? <TitleCardMenu onAction={onAction} /> : null}
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`${itemClass} ${"iconOnly" in item && item.iconOnly ? "w-8 justify-center px-0" : ""}`}
              aria-label={item.label}
              title={("hint" in item && item.hint) || item.label}
              onClick={(event) => {
                event.stopPropagation();
                onAction(item.id);
              }}
            >
              <Icon className="size-3.5 shrink-0 opacity-90" />
              {"iconOnly" in item && item.iconOnly ? null : <span className="whitespace-nowrap">{item.label}</span>}
            </button>
          );
        })}
        {refineActions?.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.id}
              type="button"
              className={itemClass}
              aria-label={action.label}
              title={action.hint ?? action.label}
              onClick={(event) => {
                event.stopPropagation();
                onAction(action.id);
              }}
            >
              <Icon className="size-3.5 shrink-0 opacity-90" />
              <span className="whitespace-nowrap">{action.label}</span>
            </button>
          );
        })}
        {kind === "image" ? <OutpaintMenu onMode={(mode) => onAction(`outpaint|${mode}`)} /> : null}
        {kind === "image" ? <ImageProcessMenu onAction={onAction} resolveImageSrc={resolveImageSrc} /> : null}
        {kind === "image" ? <ImageModelEditMenu onAction={onAction} /> : null}
        {kind === "image" ? <ImageGridMenu onAction={onAction} /> : null}
      </div>
    </div>
  );
}

const OUTPAINT_MODES = [
  { mode: "expand-4", label: "四向扩展", icon: Frame },
  { mode: "16:9", label: "横屏 16:9", icon: RectangleHorizontal },
  { mode: "9:16", label: "竖屏 9:16", icon: RectangleVertical },
  { mode: "1:1", label: "方形 1:1", icon: Square },
  { mode: "21:9", label: "宽幅 21:9", icon: Film },
] as const;

/** 扩图菜单：Popover 选目标布局，点击即回调并关闭。 */
function OutpaintMenu({ onMode }: { onMode: (mode: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={itemClass}
        aria-label="扩图"
        title="扩图"
      >
        <Frame className="size-3.5 shrink-0 opacity-90" />
        <span className="whitespace-nowrap">扩图</span>
      </PopoverTrigger>
      <PopoverContent className="w-36 p-1" align="center">
        {OUTPAINT_MODES.map(({ mode, label, icon: Icon }) => (
          <button
            key={mode}
            type="button"
            className={menuItemClass}
            onClick={() => {
              setOpen(false);
              onMode(mode);
            }}
          >
            <Icon className="size-3.5 text-ink-muted" aria-hidden />
            {label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/**
 * LibTV1.5「片段重拍▾」：重拍本段（同参数非破坏重渲，结果派生新节点）
 * + 智能续写（尾帧→新视频节点首帧参考，提示词可改后提交生成）。
 */
function VideoReshootMenu({ onAction }: { onAction: (action: string) => void }) {
  const [open, setOpen] = useState(false);
  const [continuePrompt, setContinuePrompt] = useState("承接上一镜的画面、人物与动作，镜头自然延续推进");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={itemClass}
        aria-label="重拍"
        title="重拍本段 / 智能续写"
      >
        <RefreshCw className="size-3.5 shrink-0 opacity-90" />
        <span className="whitespace-nowrap">重拍</span>
        <ChevronDown className="size-3 shrink-0 opacity-70" />
      </PopoverTrigger>
      <PopoverContent className="w-60 p-1.5" align="center">
        <button
          type="button"
          className={menuItemClass}
          onClick={() => {
            setOpen(false);
            onAction("reshoot");
          }}
        >
          <RefreshCw className="size-3.5 text-ink-muted" aria-hidden />
          <span className="flex flex-col items-start">
            重拍本段
            <span className="text-[10px] text-ink-floor">同参数重生成，结果落新节点</span>
          </span>
        </button>
        <div className="mt-1 border-t border-line-soft pt-1.5">
          <div className="px-2 pb-1 text-[10px] font-semibold text-ink-floor">智能续写（尾帧接首帧）</div>
          <textarea
            value={continuePrompt}
            onChange={(event) => setContinuePrompt(event.target.value)}
            rows={2}
            className="mx-1.5 w-[calc(100%-12px)] resize-none rounded-md border border-line bg-surface-node px-2 py-1 text-[12px] text-ink outline-none placeholder:text-ink-floor focus:border-line-strong"
            placeholder="续写提示词"
            aria-label="续写提示词"
            onPointerDown={(event) => event.stopPropagation()}
          />
          <button
            type="button"
            className={`${menuItemClass} mt-1 font-semibold`}
            disabled={!continuePrompt.trim()}
            onClick={() => {
              const prompt = continuePrompt.trim();
              if (!prompt) return;
              setOpen(false);
              onAction(`continue:${prompt}`);
            }}
          >
            <Sparkles className="size-3.5 text-ink-muted" aria-hidden />
            提交续写生成
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

const FRAME_STRIP_SPECS = [
  { spec: "endpoints", label: "首尾帧（2 帧）" },
  { spec: "2", label: "每 2 秒一帧" },
  { spec: "5", label: "每 5 秒一帧" },
  { spec: "10", label: "每 10 秒一帧" },
] as const;

/** LibTV1.5「逐帧拉片」：按间隔抽帧 → 图片资产节点（画廊多帧，可作参考）。 */
function FrameStripMenu({ onAction }: { onAction: (action: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={itemClass}
        aria-label="逐帧拉片"
        title="按间隔抽帧为图片节点"
      >
        <Film className="size-3.5 shrink-0 opacity-90" />
        <span className="whitespace-nowrap">拉片</span>
        <ChevronDown className="size-3 shrink-0 opacity-70" />
      </PopoverTrigger>
      <PopoverContent className="w-40 p-1" align="center">
        {FRAME_STRIP_SPECS.map(({ spec, label }) => (
          <button
            key={spec}
            type="button"
            className={menuItemClass}
            onClick={() => {
              setOpen(false);
              onAction(`frames:${spec}`);
            }}
          >
            <Film className="size-3.5 text-ink-muted" aria-hidden />
            {label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** LibTV1.5「创意片头」：首帧 + 片名排版 → canvas 合成片头图节点。 */
function TitleCardMenu({ onAction }: { onAction: (action: string) => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={itemClass}
        aria-label="创意片头"
        title="帧图+片名合成片头图"
      >
        <Type className="size-3.5 shrink-0 opacity-90" />
        <span className="whitespace-nowrap">片头</span>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-1.5" align="center">
        <div className="px-2 pb-1 text-[10px] font-semibold text-ink-floor">片名（叠在首帧图上合成片头）</div>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="mx-1.5 h-8 w-[calc(100%-12px)] rounded-md border border-line bg-surface-node px-2 text-[12px] text-ink outline-none placeholder:text-ink-floor focus:border-line-strong"
          placeholder="输入片名"
          aria-label="片名"
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter" && title.trim()) {
              setOpen(false);
              onAction(`title-card:${title.trim()}`);
            }
          }}
        />
        <button
          type="button"
          className={`${menuItemClass} mt-1 font-semibold`}
          disabled={!title.trim()}
          onClick={() => {
            const next = title.trim();
            if (!next) return;
            setOpen(false);
            onAction(`title-card:${next}`);
          }}
        >
          <Type className="size-3.5 text-ink-muted" aria-hidden />
          合成片头图
        </button>
      </PopoverContent>
    </Popover>
  );
}
