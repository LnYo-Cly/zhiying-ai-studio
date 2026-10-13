"use client";

// 共享 @ 引用命令面板（对齐影策 canvas-resource-mention 已核实行为）：
// - ui/Popover 负责锚定/碰撞/Esc/焦点归还；ui/Command(cmdk) 负责搜索框、
//   role=option/aria-selected 语义与面板内键盘导航；分组用 CommandGroup+计数。
// - 无查询词按 source 分组显示计数；有查询词转为跨来源平铺（匹配 label/kind/
//   kindLabel/description），零命中渲染空态而不是残留分组。
// - 厚行 = 图标/缩略瓦片 + 标题（技能行带「技能」徽章）+ 描述 + meta/v{n}·{n} 文件，
//   字段缺席即不渲染，不伪造版本或文件数。
// - 来源色：item.color ?? 调色板[hash31(colorKey ?? source)]，同一来源/技能 id 稳定同色。
// - 键盘契约：↑↓/Enter/Esc 由宿主输入框持有（TipTap suggestion 经 handleRef 命令式
//   键控，Agent 经受控 activeIndex），面板只渲染高亮；IME 组词由宿主与 cmdk 各自拦截。
// - 搜索隔离：面板搜索框只改本地过滤词，不回写宿主草稿/@query；宿主 query 变化才重置初值。

import { useCallback, useEffect, useImperativeHandle, useMemo, useState, type ReactNode, type Ref } from "react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { DeliveryImage } from "./asset-delivery-media";
import { cn } from "@/lib/utils";

/** 面板行项契约：id/label/kind 必有，source 为分组键，其余字段缺席即不渲染。 */
export type ComposerCommandItem = {
  id: string;
  /** 标题（行内主文案；mention 宿主展示为 @label）。 */
  label: string;
  /** 右侧弱徽章文本 + 搜索匹配字段。 */
  kind: string;
  /** 本地化 kind 展示文本（如 raw kind=image → 图片）；缺省用 kind。 */
  kindLabel?: string;
  /** 分组键：node/skill/asset/param/output/…；未知键排在已知组后、以原值为组名。 */
  source: string;
  description?: string | null;
  /** 版本与文件数徽章（影策参考行尾元信息），缺省不渲染。 */
  version?: string | number | null;
  fileCount?: number | null;
  /** 追加的元信息片段（分类等），与 version/fileCount 以 · 连接。 */
  meta?: string | null;
  /** 缩略瓦片（缺省用来源色块 + kind 首字）。 */
  previewUrl?: string | null;
  /** 自定义瓦片图标（优先于色块，次于 previewUrl）。 */
  icon?: ReactNode;
  /** 显式行色；缺省按 colorKey ?? source 稳定取色。 */
  color?: string | null;
  /** 行色种子（技能行传 skillId）；缺省取 source。 */
  colorKey?: string | null;
  /** 失效行（如入边已删的 token 候选）：降透明度但仍可选。 */
  stale?: boolean;
};

/** 行由调用方决定；缺省 renderItem = 厚行（瓦片+标题+描述+元信息）。 */
export type ComposerCommandRenderItem<T extends ComposerCommandItem> = (item: T) => ReactNode;

export type ComposerCommandMenuHandle = {
  /** ↑↓ 环绕移动高亮、Enter 选中当前项；返回 true = 已消费，其他键一律 false 交还调用方。 */
  onKeyDown: (event: { key: string }) => boolean;
};

/** 影策参考 8 色板（技能行按 skillId 哈希取色；其余来源按 source 取色）。 */
export const COMMAND_ACCENT_PALETTE = [
  "#8b5cf6",
  "#0ea5e9",
  "#14b8a6",
  "#f59e0b",
  "#ec4899",
  "#84cc16",
  "#f97316",
  "#06b6d4",
] as const;

/** 与影策参考一致的取色：n = n*31 + charCode，取模 8 色板。 */
export function commandSourceColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return COMMAND_ACCENT_PALETTE[Math.abs(hash) % COMMAND_ACCENT_PALETTE.length];
}

const SOURCE_ORDER = ["node", "skill", "asset", "param", "output"] as const;
const SOURCE_LABELS: Record<string, string> = {
  node: "画布节点",
  skill: "技能库",
  asset: "素材库",
  param: "参数预设",
  output: "生成物",
};

export function commandSourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

const matchesQuery = (item: ComposerCommandItem, query: string) =>
  item.label.toLowerCase().includes(query)
  || item.kind.toLowerCase().includes(query)
  || (item.kindLabel ?? "").toLowerCase().includes(query)
  || (item.description ?? "").toLowerCase().includes(query)
  || commandSourceLabel(item.source).toLowerCase().includes(query);

/**
 * 面板统一的排序/过滤口径（宿主键盘 Enter 索引必须与渲染序一致）：
 * 有查询词 → 跨来源平铺（保持入参序）；无查询词 → 按 source 分组序平铺。
 */
export function orderCommandItems<T extends ComposerCommandItem>(items: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (q) return items.filter((item) => matchesQuery(item, q));
  const rank = (source: string) => {
    const index = SOURCE_ORDER.indexOf(source as (typeof SOURCE_ORDER)[number]);
    return index < 0 ? SOURCE_ORDER.length : index;
  };
  return [...items].sort((a, b) => rank(a.source) - rank(b.source));
}

export type CommandMenuGroup<T extends ComposerCommandItem> = { source: string; label: string; items: T[] };

/** 把 orderCommandItems 的平铺序再切成组（计数 = 组内条数，由面板现算）。 */
export function commandMenuGroups<T extends ComposerCommandItem>(ordered: readonly T[]): CommandMenuGroup<T>[] {
  const groups: CommandMenuGroup<T>[] = [];
  for (const item of ordered) {
    const last = groups[groups.length - 1];
    if (last && last.source === item.source) last.items.push(item);
    else groups.push({ source: item.source, label: commandSourceLabel(item.source), items: [item] });
  }
  return groups;
}

export function commandItemAccent(item: ComposerCommandItem): string {
  return item.color ?? commandSourceColor(item.colorKey ?? item.source);
}

const itemMetaLine = (item: ComposerCommandItem) =>
  [item.meta, item.version != null ? `v${item.version}` : null, item.fileCount != null ? `${item.fileCount} 文件` : null]
    .filter(Boolean)
    .join(" · ");

/** 默认厚行：瓦片 + 标题（技能徽章）+ 描述 + meta/version/fileCount 行。 */
function CommandMenuRow<T extends ComposerCommandItem>({ item }: { item: T }) {
  const accent = commandItemAccent(item);
  const meta = itemMetaLine(item);
  return (
    <>
      <span
        className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md"
        style={item.previewUrl ? undefined : { backgroundColor: `${accent}1f`, color: accent }}
        aria-hidden="true"
      >
        {item.previewUrl ? (
          <DeliveryImage src={item.previewUrl} alt="" className="size-full object-cover" loading="lazy" />
        ) : (
          item.icon ?? <span className="text-[11px] font-bold">{(item.kindLabel ?? item.kind).slice(0, 1)}</span>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13px] font-semibold text-ink">{item.label}</span>
          {item.source === "skill" ? (
            <span className="shrink-0 rounded border border-line px-1 text-[9px] font-bold text-ink-muted">技能</span>
          ) : null}
          <span className="ml-auto shrink-0 text-[10px] text-ink-floor">{item.kindLabel ?? item.kind}</span>
        </span>
        {item.description ? <span className="truncate text-[11px] leading-4 text-ink-muted">{item.description}</span> : null}
        {meta ? <span className="truncate text-[11px] leading-4 text-ink-floor">{meta}</span> : null}
      </span>
    </>
  );
}

export function ComposerCommandMenu<T extends ComposerCommandItem>({
  open,
  onDismiss,
  anchor,
  side = "top",
  sideOffset = 6,
  items,
  query,
  onQueryChange,
  onSelect,
  activeIndex,
  onActiveIndexChange,
  handleRef,
  placeholder = "搜索节点、素材或技能",
  emptyText = "暂无匹配项",
  listAriaLabel = "引用建议",
  optionIdPrefix = "command-option",
  popupId,
  className,
  renderItem,
}: {
  open: boolean;
  /** 弹层请求关闭（outside-click/Esc）；宿主决定 dismissed 语义。 */
  onDismiss?: () => void;
  /** 锚点：宿主输入元素或 TipTap clientRect 虚拟锚。 */
  anchor?: Element | { getBoundingClientRect: () => DOMRect } | null;
  side?: "top" | "bottom";
  sideOffset?: number;
  items: readonly T[];
  /** 宿主草稿尾词：面板搜索框的初值；宿主草稿变化时重置。 */
  query: string;
  /** 面板搜索框变化通知（宿主据此对齐键盘序）；不回写草稿。 */
  onQueryChange?: (query: string) => void;
  onSelect: (item: T) => void;
  /** 受控高亮位（宿主持有键盘时必传）；缺省内部自管（TipTap 宿主）。 */
  activeIndex?: number;
  onActiveIndexChange?: (index: number) => void;
  /** TipTap suggestion 宿主的命令式键盘句柄。 */
  handleRef?: Ref<ComposerCommandMenuHandle>;
  placeholder?: string;
  emptyText?: ReactNode;
  listAriaLabel?: string;
  /** 行内容器 id 前缀：宿主 combobox 的 aria-activedescendant 需要可预测引用。 */
  optionIdPrefix?: string;
  /** 弹层 id：宿主 combobox 的 aria-controls 引用。 */
  popupId?: string;
  className?: string;
  renderItem?: ComposerCommandRenderItem<T>;
}) {
  // 搜索隔离：面板内输入只改本地过滤词，宿主草稿/@query 保持不变。
  const [search, setSearch] = useState(query);
  useEffect(() => { setSearch(query); }, [query]);
  const handleSearchChange = useCallback((next: string) => {
    setSearch(next);
    onQueryChange?.(next);
  }, [onQueryChange]);

  const ordered = useMemo(() => orderCommandItems(items, search), [items, search]);
  const groups = useMemo(() => (search.trim() ? null : commandMenuGroups(ordered)), [ordered, search]);
  const controlled = activeIndex !== undefined;
  const [internalIndex, setInternalIndex] = useState(0);
  // 数据/查询词变化时复位内部高亮（受控宿主的复位由宿主自己 effect 持有）。
  useEffect(() => {
    if (!controlled) setInternalIndex(0);
  }, [controlled, ordered]);

  const count = ordered.length;
  const index = count ? Math.min(Math.max(controlled ? (activeIndex ?? 0) : internalIndex, 0), count - 1) : -1;
  const setActive = useCallback(
    (next: number) => {
      if (controlled) onActiveIndexChange?.(next);
      else setInternalIndex(next);
    },
    [controlled, onActiveIndexChange],
  );
  const itemValue = (item: ComposerCommandItem) => `${item.source}:${item.id}`;
  const flatIndexOf = useMemo(() => new Map(ordered.map((item, i) => [item, i])), [ordered]);

  useImperativeHandle(
    handleRef,
    () => ({
      onKeyDown: (event) => {
        if (!count) return false;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          setActive((((index < 0 ? 0 : index) + (event.key === "ArrowDown" ? 1 : -1)) + count) % count);
          return true;
        }
        if (event.key === "Enter") {
          const item = ordered[Math.max(0, index)];
          if (item) onSelect(item);
          return true;
        }
        return false;
      },
    }),
    [handleRef, count, index, ordered, onSelect, setActive],
  );

  const renderRow = (item: T) => (
    <CommandItem
      key={itemValue(item)}
      value={itemValue(item)}
      onSelect={() => onSelect(item)}
      data-command-item={item.id}
      data-accent-color={commandItemAccent(item)}
      className={cn(
        // 行悬停只改背景：显式压掉 CommandItem 的选中态文字/图标换色（[&>svg]:hidden 藏掉尾部占位 CheckIcon）。
        "items-start gap-2.5 rounded-lg px-2.5 py-2 data-selected:bg-surface-hover [&>svg]:hidden [&_svg]:text-current!",
        item.stale && "opacity-55",
      )}
    >
      {/* cmdk 行 id 由库内部生成；宿主 combobox 的 aria-activedescendant 需要可预测 id，落在行内容容器上。 */}
      <span id={`${optionIdPrefix}-${flatIndexOf.get(item) ?? 0}`} className="contents">
        {(renderItem ?? ((entry: T) => <CommandMenuRow item={entry} />))(item)}
      </span>
    </CommandItem>
  );
  return (
    <Popover open={open} onOpenChange={(next) => { if (!next) onDismiss?.(); }}>
      <PopoverContent
        side={side}
        align="start"
        sideOffset={sideOffset}
        anchor={anchor}
        initialFocus={false}
        finalFocus={false}
        id={popupId}
        className={cn("w-80 gap-0 overflow-hidden rounded-xl p-0", className)}
        data-composer-command-menu
      >
        <Command
          shouldFilter={false}
          loop
          value={index >= 0 ? itemValue(ordered[index]) : ""}
          onValueChange={(value) => {
            const next = ordered.findIndex((item) => itemValue(item) === value);
            if (next >= 0) setActive(next);
          }}
          className="bg-transparent"
          aria-label={listAriaLabel}
        >
          <CommandInput value={search} onValueChange={handleSearchChange} placeholder={placeholder} />
          {/* 行区拦截 mousedown：点选不抢宿主输入框/编辑器焦点（与旧列表一致）。 */}
          <CommandList aria-label={listAriaLabel} className="max-h-[18rem]" onMouseDown={(event) => event.preventDefault()}>
            <CommandEmpty>{emptyText}</CommandEmpty>
            {groups
              ? groups.map((group) => (
                  <CommandGroup
                    key={group.source}
                    heading={
                      <span className="flex w-full items-baseline gap-1.5">
                        <span>{group.label}</span>
                        <small className="text-ink-floor">{group.items.length}</small>
                      </span>
                    }
                  >
                    {group.items.map((item) => renderRow(item))}
                  </CommandGroup>
                ))
              : ordered.map((item) => renderRow(item))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
