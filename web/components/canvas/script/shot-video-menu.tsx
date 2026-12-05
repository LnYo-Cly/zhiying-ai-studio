"use client";

import { useMemo } from "react";
import { ChevronDown, Clapperboard, Film, Image as ImageIcon, Layers, Link2, Sparkles, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { VIDEO_MODE_ITEMS, type ShotVideoMode } from "./shot-video-mode";
import { useScriptPanelExtras } from "./script-panel-extras";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";

const MODE_ICONS: Record<ShotVideoMode, LucideIcon> = {
  "text-to-video": Sparkles,
  "first-frame": ImageIcon,
  "first-last-frame": Link2,
  "multi-reference": Layers,
  "reference-video": Film,
};

/**
 * T2「视频」按钮的模式选择（dropdown 五模式）：
 * 无画面默认文生视频、有画面默认首帧驱动（标「默认」）；
 * 首尾帧需承接上镜；参考视频二级选择全量候选 = 本镜 result 视频 + 画布 video 节点
 * （panel videoNodes 经 extras context 直送，按 nodeId 去重、本镜在前）。
 */
export function ShotVideoMenu({ busy, hasFrame, matchCut, hasRefs, videoCandidates, onPick }: {
  busy: boolean;
  hasFrame: boolean;
  /** continuityFromPrev === match-cut（首尾帧模式前置）。 */
  matchCut: boolean;
  /** 角色/场景/构图任一存在（多图参考前置）。 */
  hasRefs: boolean;
  /** 本镜已生成的视频候选（参考视频模式的 motion 参考）。 */
  videoCandidates: { nodeId: string; url?: string }[];
  onPick: (mode: ShotVideoMode, referenceVideoNodeId?: string) => void;
}) {
  const extras = useScriptPanelExtras();
  // 全量视频候选：本镜 result 视频 + 画布 video 节点（panel 的 videoNodes prop，drawer 侧接线）
  const allVideoCandidates = useMemo(() => {
    const global = (extras.videoNodes ?? []).filter((v) => !videoCandidates.some((c) => c.nodeId === v.nodeId));
    return [...videoCandidates, ...global];
  }, [extras.videoNodes, videoCandidates]);
  const defaultMode: ShotVideoMode = hasFrame ? "first-frame" : "text-to-video";
  const disabledOf = (mode: ShotVideoMode) =>
    mode === "first-frame" ? !hasFrame
      : mode === "first-last-frame" ? !matchCut
        : mode === "multi-reference" ? !hasRefs
          : mode === "reference-video" ? allVideoCandidates.length === 0 : false;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={(
        <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={busy} aria-label="选择视频生成模式" />
      )}>
        <Clapperboard className="size-3" />视频
        <ChevronDown className="size-2.5 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56 p-1" data-shot-video-menu>
        {VIDEO_MODE_ITEMS.map(({ mode, label, hint }) => {
          const Icon = MODE_ICONS[mode];
          const head = (
            <>
              <Icon className="size-3.5 shrink-0 text-ink-floor" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-1 font-semibold text-ink-soft">
                  {label}
                  {mode === defaultMode ? <span className="rounded bg-accent-info/15 px-1 text-[11px] font-bold text-accent-info">默认</span> : null}
                </span>
                <span className="truncate text-[11px] text-ink-floor">{hint}</span>
              </span>
            </>
          );
          if (mode === "reference-video") {
            return (
              <div key={mode}>
                <DropdownMenuSeparator className="my-0.5" />
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger disabled={disabledOf(mode)} className="gap-2 py-1.5 text-xs">
                    {head}
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-44 p-1">
                    {allVideoCandidates.map((c, j) => (
                      <DropdownMenuItem key={c.nodeId} className="gap-2 py-1 text-[11px]" onClick={() => onPick("reference-video", c.nodeId)}>
                        {c.url ? <DeliveryImage src={c.url} alt="" className="size-7 shrink-0 rounded object-cover" /> : <Film className="size-3.5 shrink-0" />}
                        视频 {j + 1}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              </div>
            );
          }
          return (
            <DropdownMenuItem key={mode} disabled={disabledOf(mode)} className="gap-2 py-1.5 text-[12px]" onClick={() => onPick(mode)}>
              {head}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
