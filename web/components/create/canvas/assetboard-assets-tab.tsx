"use client";

import { useMemo, useState, type ComponentType } from "react";
import Image from "next/image";
import { Clapperboard, ChevronDown, ChevronRight, Folder, FolderOpen, ImageIcon, MapPin, Search, SlidersHorizontal, UserRound } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { AssetLibrary, ReferenceImageAsset } from "@/lib/zhiying/asset-model";
import { toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";

type AssetFolderId = "reference-images" | "characters" | "scenes" | "storyboard-shots";
type AssetIcon = ComponentType<{ className?: string }>;
type AssetEntry = {
  id: string;
  label: string;
  kindLabel: string;
  summary: string;
  thumbnail: string | null;
  icon: AssetIcon;
  canCreateNode: boolean;
};

export type AssetboardFolder = {
  id: AssetFolderId;
  label: string;
  items: AssetEntry[];
};

const FOLDER_META: Array<{ id: AssetFolderId; label: string }> = [
  { id: "reference-images", label: "参考图" },
  { id: "characters", label: "角色卡" },
  { id: "scenes", label: "场景卡" },
  { id: "storyboard-shots", label: "分镜" },
];

function normalized(value: string) {
  return value.trim().toLocaleLowerCase();
}

function referenceRoleLabel(asset: ReferenceImageAsset) {
  const labels: Record<ReferenceImageAsset["role"], string> = {
    "character-front": "角色正面",
    "character-side": "角色侧面",
    "character-back": "角色背面",
    expression: "表情",
    pose: "姿态",
    costume: "服装",
    "scene-background": "场景背景",
    style: "风格",
    "first-frame": "首帧",
    "tail-frame": "尾帧",
    generic: "参考图",
  };
  return labels[asset.role];
}

/** 列表缩略图归一化：/api/ → /api/backend 代理；storage:// 等不可达 scheme → null 走图标占位（D1）。 */
function thumb(uri: string | undefined): string | null {
  if (!uri) return null;
  return toBrowserAssetUrl(uri) || null;
}

function referenceEntry(asset: ReferenceImageAsset): AssetEntry {
  return {
    id: asset.id,
    label: asset.label,
    kindLabel: referenceRoleLabel(asset),
    summary: [asset.notes, ...asset.tags].filter(Boolean).join(" "),
    thumbnail: thumb(asset.uri),
    icon: ImageIcon,
    canCreateNode: true,
  };
}

export function getAssetboardFolders(library: AssetLibrary, query: string): AssetboardFolder[] {
  const search = normalized(query);
  const references = library.referenceImages.map(referenceEntry);
  const referenceById = new Map(library.referenceImages.map((asset) => [asset.id, asset]));
  const folders: AssetboardFolder[] = [
    {
      id: "reference-images",
      label: "参考图",
      items: references,
    },
    {
      id: "characters",
      label: "角色卡",
      items: library.characters.map((character) => ({
        id: character.id,
        label: character.name,
        kindLabel: "角色卡",
        summary: [character.oneLine, character.visualIdentity, character.personality].filter(Boolean).join(" "),
        thumbnail: thumb(referenceById.get(character.referenceImageIds.front)?.uri),
        icon: UserRound,
        canCreateNode: false,
      })),
    },
    {
      id: "scenes",
      label: "场景卡",
      items: library.scenes.map((scene) => ({
        id: scene.id,
        label: scene.name,
        kindLabel: "场景卡",
        summary: [scene.location, scene.mood, scene.lighting, scene.style].filter(Boolean).join(" · "),
        thumbnail: thumb(referenceById.get(scene.backgroundRefId)?.uri),
        icon: MapPin,
        canCreateNode: false,
      })),
    },
    {
      id: "storyboard-shots",
      label: "分镜",
      items: library.storyboardShots.map((shot) => ({
        id: shot.id,
        label: shot.title,
        kindLabel: "分镜",
        summary: `${shot.targetSeconds} 秒 · ${shot.modelPreference}`,
        thumbnail: null,
        icon: Clapperboard,
        canCreateNode: false,
      })),
    },
  ];
  if (!search) return folders;
  return folders
    .map((folder) => ({
      ...folder,
      items: folder.items.filter((item) => normalized([item.label, item.kindLabel, item.summary].join(" ")).includes(search)),
    }))
    .filter((folder) => folder.items.length > 0);
}

export function AssetboardAssetsTab({ library, query, onQueryChange, onCreateAssetNode }: {
  library: AssetLibrary;
  query: string;
  onQueryChange: (value: string) => void;
  onCreateAssetNode?: (assetId: string) => void;
}) {
  const [collapsedFolders, setCollapsedFolders] = useState<Set<AssetFolderId>>(new Set());
  const [folderFilter, setFolderFilter] = useState<AssetFolderId | "all">("all");
  const folders = useMemo(() => getAssetboardFolders(library, query), [library, query]);
  const visibleFolders = folderFilter === "all" ? folders : folders.filter((folder) => folder.id === folderFilter);
  const visibleCount = visibleFolders.reduce((total, folder) => total + folder.items.length, 0);

  const toggleFolder = (id: AssetFolderId) => setCollapsedFolders((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  return (
    <div className="flex size-full min-h-0 flex-col text-ink" data-assetboard-assets-tab>
      <div className="shrink-0 border-b border-line-soft px-3 pb-2.5 pt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold tracking-wide text-ink">资产库</h2>
          <div className="inline-flex h-7 rounded-md bg-surface-input p-0.5" role="group" aria-label="资产域">
            <button type="button" className="rounded px-2.5 text-[11px] font-semibold text-ink shadow-sm" aria-pressed="true">个人</button>
            <button type="button" className="rounded px-2.5 text-[11px] font-medium text-ink-floor" disabled aria-disabled="true" title="当前资产接口未提供 Agent 域数据">Agent</button>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-1.5">
          <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg bg-surface-input px-2.5 text-ink-floor focus-within:ring-1 focus-within:ring-line-strong">
            <Search className="size-3.5 shrink-0" />
            <Input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="请输入搜索内容" aria-label="搜索资产" className="h-7 border-0 bg-transparent px-0 text-[11px] shadow-none focus-visible:ring-0" />
          </label>
          <DropdownMenu>
            <DropdownMenuTrigger render={<button type="button" className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-floor transition hover:bg-surface-hover hover:text-ink focus-visible:ring-2 focus-visible:ring-line-strong" aria-label="筛选资产类型" title="筛选资产类型" />}>
              <SlidersHorizontal className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" data-left-panel-overlay className="min-w-32">
              <DropdownMenuRadioGroup value={folderFilter} onValueChange={(value) => setFolderFilter(value as AssetFolderId | "all")}>
                <DropdownMenuRadioItem value="all">全部类型</DropdownMenuRadioItem>
                {FOLDER_META.map((folder) => <DropdownMenuRadioItem key={folder.id} value={folder.id}>{folder.label}</DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2" data-assetboard-folder-tree>
        {visibleFolders.map((folder) => {
          const open = !collapsedFolders.has(folder.id);
          const FolderIcon = open ? FolderOpen : Folder;
          return (
            <section key={folder.id} className="mb-1" data-asset-folder={folder.id}>
              <button type="button" onClick={() => toggleFolder(folder.id)} className="flex h-8 w-full items-center gap-1.5 rounded-md px-2 text-left transition hover:bg-surface-hover" aria-expanded={open} aria-label={`${open ? "收起" : "展开"}${folder.label}文件夹`}>
                {open ? <ChevronDown className="size-3 text-ink-floor" /> : <ChevronRight className="size-3 text-ink-floor" />}
                <FolderIcon className="size-3.5 text-ink-muted" />
                <span className="text-[11px] font-semibold text-ink-soft">{folder.label}</span>
                <span className="ml-auto text-[10px] tabular-nums text-ink-floor">{folder.items.length}</span>
              </button>
              {open ? folder.items.map((item) => <AssetEntryRow key={item.id} item={item} onCreateAssetNode={onCreateAssetNode} />) : null}
            </section>
          );
        })}
        {!visibleFolders.length ? <div className="px-4 py-12 text-center text-xs leading-5 text-ink-floor">没有匹配的资产</div> : null}
      </div>
      <div className="flex h-9 shrink-0 items-center justify-between border-t border-line-soft px-3 text-[11px] text-ink-floor">
        <span>共 {visibleCount} 项资产</span>
        {folderFilter !== "all" || query.trim() ? <span>已筛选</span> : null}
      </div>
    </div>
  );
}

function AssetEntryRow({ item, onCreateAssetNode }: { item: AssetEntry; onCreateAssetNode?: (assetId: string) => void }) {
  const canCreate = item.canCreateNode && Boolean(onCreateAssetNode);
  const createNode = () => { if (canCreate) onCreateAssetNode?.(item.id); };
  return (
    <div
      className={`group mb-1 flex min-h-14 items-center gap-2 rounded-lg px-1.5 py-1 transition-colors ${canCreate ? "cursor-grab hover:bg-surface-hover/60 active:cursor-grabbing" : "hover:bg-surface-hover/40"}`}
      draggable={canCreate}
      data-asset-entry={item.id}
      onDoubleClick={createNode}
      onDragStart={(event) => {
        if (!canCreate) return;
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData("application/x-zhiying-asset", item.id);
        // 可投递资产均为参考图：kind 标记供时间线轨道 dragover 过滤。
        event.dataTransfer.setData("application/x-zhiying-kind-image", "1");
        event.dataTransfer.setData("text/plain", item.label);
      }}
    >
      {item.thumbnail ? <span className="relative size-10 shrink-0 overflow-hidden rounded-[10px] bg-surface-deep"><Image src={item.thumbnail} alt="" fill sizes="40px" unoptimized className="object-cover" /></span> : <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-surface-input"><item.icon className="size-4 text-ink-muted" /></span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-ink-soft">{item.label}</span>
        <span className="mt-0.5 block truncate text-[10px] text-ink-floor">{item.summary || item.kindLabel}</span>
      </span>
      {canCreate ? <button type="button" onClick={createNode} className="grid size-7 shrink-0 place-items-center rounded-md text-ink-floor opacity-0 transition hover:bg-surface-card hover:text-ink focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-line-strong group-hover:opacity-100" aria-label={`将 ${item.label} 放入画布`} title="放入画布"><ChevronRight className="size-3.5" /></button> : null}
    </div>
  );
}
