"use client";

import { useState } from "react";
import { Bot, Clapperboard, Parentheses, Plus, Sparkles, Tag, Wand2 } from "lucide-react";
import { ComposerPill } from "./composer-shell";
import { ComposerAssetPicker, type AssetPickItem, type AssetPickerMode } from "./composer-asset-picker";
import type { CreativeCatalogItem, CreativeCatalogKind } from "@/lib/zhiying/creative-catalog-api";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";

export function ComposerQuickPills({
  isImage, isVideo, isAudio, referenceOn, setReferenceOn, markOn, setMarkOn,
  draftOn, onDraftToggle,
  selectedEffect, selectedCamera, selectedStyle, setSelectedStyle, setCatalogOpen,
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
  return (
    <div className="relative flex flex-wrap items-center gap-1">
      {isImage ? <>
        <ComposerPill icon={<Plus className="size-3" />} label="参考" active={referenceOn} onClick={() => { setReferenceOn((v) => !v); closePicker(); }} />
        <ComposerPill icon={<Tag className="size-3" />} label="标记" active={markOn} onClick={() => setMarkOn((v) => !v)} />
        <ComposerPill icon={<Sparkles className="size-3" />} label={selectedStyle?.name ?? "风格"} active={Boolean(selectedStyle)} onClick={() => setCatalogOpen("style_preset")} />
        {selectedStyle ? <button type="button" className="text-[10px] text-ink-floor hover:text-ink" onClick={() => setSelectedStyle(null)}>清除风格</button> : null}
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
      {referenceOn ? (
        <button type="button" className="text-[10px] text-accent-info/90 hover:text-accent-info" onClick={() => openPicker("all")}>
          选素材
        </button>
      ) : null}
      {referenceOn ? <span className="text-[10px] text-ink-floor">参考 ON：点画布节点或选素材</span> : null}
      {markOn ? <span className="text-[10px] text-ink-floor">标记 ON：在引用缩略图上拖框</span> : null}
      <ComposerAssetPicker open={assetPickerOpen} mode={pickerMode} nodes={pickableNodes} library={assetLibrary} onPick={onPickAsset} onClose={closePicker} />
    </div>
  );
}
