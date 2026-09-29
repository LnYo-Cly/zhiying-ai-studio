"use client";

import { useState, type ReactNode } from "react";
import { Bot, Clapperboard, Ellipsis, FolderOpen, Parentheses, Plus, Sparkles, Tag, Wand2, X } from "lucide-react";
import { ComposerIconButton, ComposerPill } from "./composer-shell";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ComposerAssetPicker, type AssetPickItem, type AssetPickerMode } from "./composer-asset-picker";
import type { CreativeCatalogItem, CreativeCatalogKind } from "@/lib/zhiying/creative-catalog-api";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";

type PillSpec = {
  key: string;
  icon: ReactNode;
  label: string;
  active?: boolean;
  title: string;
  /** 弹层类动作（目录/素材库）选中后关掉「更多」菜单；开关类保持打开。 */
  closesMenu: boolean;
  run: () => void;
};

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
  const [moreOpen, setMoreOpen] = useState(false);
  const openPicker = (mode: AssetPickerMode) => {
    setPickerMode(mode);
    setAssetPickerOpen(true);
  };
  const closePicker = () => {
    setAssetPickerOpen(false);
    setPickerMode("all");
  };

  // 排序即收纳策略：激活项优先、其余按声明顺序，前 3 可见、余入「更多」。
  const pills: PillSpec[] = [];
  if (isImage) {
    pills.push(
      { key: "reference", icon: <Plus className="size-3" />, label: "参考", active: referenceOn, title: "参考开关：开启后点画布节点或选素材作为参考图", closesMenu: false, run: () => { setReferenceOn((v) => !v); closePicker(); } },
      { key: "mark", icon: <Tag className="size-3" />, label: "标记", active: markOn, title: "标记开关：开启后在引用缩略图上拖框标注", closesMenu: false, run: () => setMarkOn((v) => !v) },
      { key: "style", icon: <Sparkles className="size-3" />, label: selectedStyle?.name ?? "风格", active: Boolean(selectedStyle), title: "选择风格预设", closesMenu: true, run: () => setCatalogOpen("style_preset") },
    );
  }
  if (isVideo) {
    pills.push(
      { key: "reference", icon: <Plus className="size-3" />, label: "参考", active: referenceOn, title: "参考开关：开启后点画布节点或选素材作为参考", closesMenu: false, run: () => { setReferenceOn((v) => !v); closePicker(); } },
      { key: "mark", icon: <Tag className="size-3" />, label: "标记", active: markOn, title: "标记开关：开启后在引用缩略图上拖框标注", closesMenu: false, run: () => setMarkOn((v) => !v) },
      { key: "effect", icon: <Wand2 className="size-3" />, label: selectedEffect?.name ?? "特效", active: Boolean(selectedEffect), title: "选择特效", closesMenu: true, run: () => setCatalogOpen("effect") },
      { key: "character", icon: <Bot className="size-3" />, label: "角色库", title: "从角色库选择角色注入提示词", closesMenu: true, run: () => openPicker("character") },
      { key: "camera", icon: <Sparkles className="size-3" />, label: selectedCamera?.name ?? "运镜", active: Boolean(selectedCamera), title: "选择运镜预设", closesMenu: true, run: () => setCatalogOpen("camera_move") },
    );
    if (onDraftToggle) pills.push({ key: "draft", icon: <Clapperboard className="size-3" />, label: "草稿", active: draftOn === true, title: "草稿模式：先用低成本模型快速验证", closesMenu: false, run: onDraftToggle });
  }
  if (isAudio) {
    pills.push(
      { key: "pause", icon: <span className="font-mono text-xs leading-none">&lt;#&gt;</span>, label: "停顿", title: "插入停顿标记 <#>", closesMenu: false, run: () => insertToken("<#>") },
      { key: "tone", icon: <Parentheses className="size-3" />, label: "语气词", title: "插入语气词占位 ()", closesMenu: false, run: () => insertToken("()") },
    );
  }

  const ordered = [...pills].sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)) || pills.indexOf(a) - pills.indexOf(b));
  const visible = ordered.slice(0, 3);
  const overflow = ordered.slice(3);
  const runPill = (pill: PillSpec) => {
    pill.run();
    if (pill.closesMenu) setMoreOpen(false);
  };

  return (
    <div className="relative flex flex-wrap items-center gap-1" data-composer-pills>
      {visible.map((pill) => (
        <ComposerPill key={pill.key} icon={pill.icon} label={pill.label} active={pill.active} title={pill.title} onClick={() => runPill(pill)} />
      ))}
      {selectedStyle && isImage ? (
        <ComposerIconButton label="清除风格" className="size-[26px]" onClick={() => setSelectedStyle(null)}>
          <X className="size-3" />
        </ComposerIconButton>
      ) : null}
      {overflow.length ? (
        <Popover open={moreOpen} onOpenChange={setMoreOpen}>
          <PopoverTrigger render={<ComposerIconButton label="更多快捷操作" className="size-[26px] rounded-full" />}>
            <Ellipsis className="size-3.5" />
          </PopoverTrigger>
          <PopoverContent side="top" align="start" className="w-auto p-1" data-composer-pills-more>
            {overflow.map((pill) => (
              <button
                key={pill.key}
                type="button"
                className={`flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs transition-[background-color,color,transform] duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] ${pill.active ? "text-ink" : "text-ink-muted"}`}
                aria-pressed={pill.active}
                onClick={() => runPill(pill)}
              >
                {pill.icon}
                <span>{pill.label}</span>
                {pill.active ? <span className="ml-auto text-ink-floor">已开启</span> : null}
              </button>
            ))}
          </PopoverContent>
        </Popover>
      ) : null}
      {referenceOn ? (
        <ComposerIconButton label="选素材" className="size-[26px]" onClick={() => openPicker("all")}>
          <FolderOpen className="size-3.5" />
        </ComposerIconButton>
      ) : null}
      <ComposerAssetPicker open={assetPickerOpen} mode={pickerMode} nodes={pickableNodes} library={assetLibrary} onPick={onPickAsset} onClose={closePicker} />
    </div>
  );
}
