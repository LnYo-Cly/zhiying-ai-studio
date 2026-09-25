"use client";

import { Music } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { TrackClip } from "./timeline-model";

export type TimelineBgmOption = { nodeId: string; assetId?: string; label: string; srcUrl?: string };

/**
 * BGM 选择器（工具条 Popover）：全片背景音乐占用音频轨 BGM 槽位；
 * 选中态按当前 bgmClip.assetId 高亮，「无 BGM」清除槽位。
 */
export function TimelineBgmPicker({ bgmClip, bgmLabel, bgmOptions, readOnly, onChoose }: {
  bgmClip?: TrackClip;
  bgmLabel?: string;
  bgmOptions?: TimelineBgmOption[];
  readOnly?: boolean;
  onChoose: (option?: TimelineBgmOption) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button" size="sm" variant="outline" disabled={readOnly}
            className={`h-7 max-w-[120px] gap-1 truncate text-xs ${bgmClip ? "border-accent-info/40 text-accent-info" : ""}`}
            aria-label="选择 BGM"
          />
        }
      >
        <Music className="size-3 shrink-0" /> <span className="truncate">{bgmLabel ?? "BGM"}</span>
      </PopoverTrigger>
      <PopoverContent className="w-56 gap-1" align="end">
        <p className="px-1 pb-1 text-[11px] font-bold text-ink-muted">全片背景音乐（音频轨 BGM 槽位）</p>
        {(bgmOptions ?? []).length === 0 ? (
          <p className="px-1 py-1.5 text-[11px] text-ink-floor">画布暂无可选音频节点</p>
        ) : (
          <>
            <Button type="button" size="sm" variant={bgmClip ? "ghost" : "secondary"} className="w-full justify-start text-xs" onClick={() => onChoose(undefined)}>无 BGM</Button>
            {(bgmOptions ?? []).map((option) => (
              <Button
                key={option.nodeId}
                type="button" size="sm"
                variant={option.assetId && option.assetId === bgmClip?.assetId ? "secondary" : "ghost"}
                className="w-full justify-start truncate text-xs"
                onClick={() => onChoose(option)}
              >
                {option.label}
              </Button>
            ))}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
