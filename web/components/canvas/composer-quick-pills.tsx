"use client";

import { useState } from "react";
import { Bot, Clapperboard, FolderOpen, Parentheses, Plus, Sparkles, Tag, Wand2, Wrench, X } from "lucide-react";
import { ComposerIconButton, ComposerPill } from "./composer-shell";
import { ComposerAssetPicker, type AssetPickItem, type AssetPickerMode } from "./composer-asset-picker";
import { cn } from "@/lib/utils";
import type { CreativeCatalogItem, CreativeCatalogKind } from "@/lib/zhiying/creative-catalog-api";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";

/**
 * 媒体 Composer 顶部快捷动作行：
 * - 图片：参考/标记/风格收成单行图标（文字只留 aria-label/title），不换行；
 *   当前值摘要（风格名）走 tooltip，预设摘要由宿主在同一行右对齐渲染。
 * - 视频/音频：沿用带文字的 pill（低频入口，语义靠文字更清楚）。
 */
export function ComposerQuickPills({
  isImage, isVideo, isAudio, referenceOn, setReferenceOn, markOn, setMarkOn,
  draftOn, onDraftToggle,
  selectedEffect, selectedCamera, selectedStyle, setSelectedStyle, setCatalogOpen,
  selectedTool, onClearTool,
  assetPickerOpen, setAssetPickerOpen, pickableNodes, assetLibrary, onPickAsset, insertToken,
}: {
  isImage: boolean; isVideo: boolean; isAudio: boolean;
  referenceOn: boolean; setReferenceOn: (value: boolean | ((v: boolean) => boolean)) => void;
  markOn: boolean; setMarkOn: (value: boolean | ((v: boolean) => boolean)) => void;
  /** G14 草稿两段式：仅视频行显示「草稿」开关。 */
  draftOn?: boolean; onDraftToggle?: () => void;
  selectedEffect: CreativeCatalogItem | null;
  selectedCamera: CreativeCatalogItem | null;
  selectedStyle: CreativeCatalogItem | null;
  setSelectedStyle: (value: CreativeCatalogItem | null) => void;
  setCatalogOpen: (value: CreativeCatalogKind | null) => void;
  selectedTool?: CreativeCatalogItem | null;
  onClearTool?: () => void;
  assetPickerOpen: boolean; setAssetPickerOpen: (open: boolean) => void;
  pickableNodes: WorkflowNode[]; assetLibrary?: AssetLibrary | null;
  onPickAsset: (item: AssetPickItem) => void;
  insertToken: (token: string) => void;
}) {
  const [pickerMode, setPickerMode] = useState<AssetPickerMode>("all");
  const openPicker = (mode: AssetPickerMode) => {
    setPickerMode(mode);
    setAssetPickerOpen(true);
  };
  const closePicker = () => {
    setAssetPickerOpen(false);
    setPickerMode("all");
  };
  const activeClass = "bg-surface-hover text-ink";
  return (
    <div className={cn("relative flex items-center", isImage ? "gap-0.5" : "flex-wrap gap-1")} data-composer-quick-pills>
      {isImage ? <>
        <ComposerIconButton label="参考" title="参考：开启后点画布节点或选素材" aria-pressed={referenceOn} className={cn("sm:size-7", referenceOn && activeClass)} onClick={() => { setReferenceOn((v) => !v); closePicker(); }}>
          <Plus className="size-3.5" />
        </ComposerIconButton>
        <ComposerIconButton label="标记" title="标记：开启后在引用缩略图上拖框" aria-pressed={markOn} className={cn("sm:size-7", markOn && activeClass)} onClick={() => setMarkOn((v) => !v)}>
          <Tag className="size-3.5" />
        </ComposerIconButton>
        <ComposerIconButton label="工具" title={selectedTool ? `工具：${selectedTool.name}` : "工具"} aria-pressed={Boolean(selectedTool)} className={cn("sm:size-7", selectedTool && activeClass)} onClick={() => setCatalogOpen("workbench_tool")}>
          <Wrench className="size-3.5" />
        </ComposerIconButton>
        {selectedTool ? <ComposerIconButton label="清除工具" className="sm:size-7" onClick={onClearTool}><X className="size-3.5" /></ComposerIconButton> : null}
        <ComposerIconButton label="风格" title={selectedStyle ? `风格：${selectedStyle.name}` : "风格"} aria-pressed={Boolean(selectedStyle)} className={cn("sm:size-7", selectedStyle && activeClass)} onClick={() => setCatalogOpen("style_preset")}>
          <Sparkles className="size-3.5" />
        </ComposerIconButton>
        {selectedStyle ? <ComposerIconButton label="清除风格" className="sm:size-7" onClick={() => setSelectedStyle(null)}><X className="size-3.5" /></ComposerIconButton> : null}
      </> : null}
      {isVideo ? <>
        <ComposerPill icon={<Plus className="size-3" />} label="参考" active={referenceOn} onClick={() => { setReferenceOn((v) => !v); closePicker(); }} />
        <ComposerPill icon={<Tag className="size-3" />} label="标记" active={markOn} onClick={() => setMarkOn((v) => !v)} />
        <ComposerPill icon={<Wand2 className="size-3" />} label={selectedEffect?.name ?? "特效"} active={Boolean(selectedEffect)} onClick={() => setCatalogOpen("effect")} />
        <ComposerPill icon={<Bot className="size-3" />} label="角色库" onClick={() => openPicker("character")} />
        <ComposerPill icon={<Sparkles className="size-3" />} label={selectedCamera?.name ?? "运镜"} active={Boolean(selectedCamera)} onClick={() => setCatalogOpen("camera_move")} />
        {onDraftToggle ? <ComposerPill icon={<Clapperboard className="size-3" />} label="草稿" active={draftOn === true} onClick={onDraftToggle} /> : null}
      </> : null}
      {isAudio ? <>
        <ComposerPill icon={<span className="font-mono text-[10px] leading-none">&lt;#&gt;</span>} label="停顿" onClick={() => insertToken("<#>")} />
        <ComposerPill icon={<Parentheses className="size-3" />} label="语气词" onClick={() => insertToken("()")} />
      </> : null}
      {referenceOn ? <ComposerIconButton label="选素材" title="从素材库选择引用" className="sm:size-7" onClick={() => openPicker("all")}><FolderOpen className="size-3.5" /></ComposerIconButton> : null}
      <ComposerAssetPicker open={assetPickerOpen} mode={pickerMode} nodes={pickableNodes} library={assetLibrary} onPick={onPickAsset} onClose={closePicker} />
    </div>
  );
}
