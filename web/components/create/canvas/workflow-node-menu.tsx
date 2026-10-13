"use client";

import { History, Plus, Upload, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { workflowNodeTemplates, type WorkflowNodeKind, type WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { CANVAS_CREATABLE_NODE_KINDS, nodeKindMeta } from "./canvas-types";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Command, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

/**
 * 添加菜单徽标（影策 canvas-create-menu 对照：badge 为 muted tiny 右置）。
 * script 核心 / 转换 本地 / 3D-BOX 3D；影策文件夹「6 款」无对应 kind（知影无文件夹节点），不跟。
 */
export const NODE_MENU_BADGES: Partial<Record<WorkflowNodeKind, string>> = {
  script: "核心",
  "media-conversion": "本地",
  director: "3D",
};

export function WorkflowNodeMenu({
  anchorLabel,
  position,
  onClose,
  onPick,
  onPickResource,
}: {
  anchorLabel: string | null;
  position: WorkflowPoint | null;
  onClose: () => void;
  onPick: (kind: WorkflowNodeKind) => void;
  /** 资源组动作（§三.01 添加资源）。 */
  onPickResource: (action: "upload" | "history") => void;
}) {
  const [query, setQuery] = useState("");
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const normalizedQuery = query.trim().toLowerCase();
  // Keep the creation surface explicit and unique. The template registry also
  // contains legacy compatibility entries, which must never leak into menus.
  const visibleTemplates = useMemo(() => CANVAS_CREATABLE_NODE_KINDS
    .map((kind) => workflowNodeTemplates.find((template) => template.kind === kind))
    .filter((template): template is (typeof workflowNodeTemplates)[number] => Boolean(template))
    .filter((template) => !normalizedQuery || `${template.label} ${template.menuHint}`.toLowerCase().includes(normalizedQuery)), [normalizedQuery]);
  const anchorStyle = position ? { left: position.x, top: position.y } : { left: 98, top: "30%" };

  return (
    <>
      {/* 世界坐标锚点：随画布 pan/zoom 变换取屏幕位；弹层交给 Popover（外点/Esc 关闭、视口避让）+ Command（搜索框 + 键盘导航）。 */}
      <span ref={anchorRef} className="absolute block size-0" style={anchorStyle} data-menu-anchor aria-hidden="true" />
      <Popover open onOpenChange={(open) => { if (!open) onClose(); }}>
        <PopoverContent
          anchor={anchorRef}
          side="bottom"
          align="start"
          sideOffset={0}
          alignOffset={0}
          initialFocus={false}
          data-menu
          className="w-[244px] gap-0 overflow-hidden rounded-xl border border-line-strong bg-surface-popover/98 p-0 text-ink shadow-pop ring-0 backdrop-blur-xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line-soft px-3 py-2.5">
            <span className="truncate text-xs font-bold text-ink-soft">{anchorLabel ? `接在 ${anchorLabel} 后` : "添加节点"}</span>
            <button type="button" className="grid size-6 shrink-0 place-items-center rounded text-ink-floor transition hover:bg-surface-hover hover:text-ink" onClick={onClose} aria-label="关闭节点菜单">
              <X className="size-3.5" />
            </button>
          </div>
          <Command shouldFilter={false} className="rounded-none bg-transparent p-0">
            <div className="flex items-center gap-1 pr-2">
              <div className="min-w-0 flex-1">
                <CommandInput value={query} onValueChange={setQuery} placeholder="搜索节点" aria-label="搜索可添加节点" autoFocus className="text-[11px]" />
              </div>
              {query ? (
                <button type="button" className="grid size-4 shrink-0 place-items-center rounded hover:bg-surface-hover hover:text-ink" onClick={() => setQuery("")} aria-label="清空搜索">
                  <X className="size-3" />
                </button>
              ) : null}
            </div>
            <CommandList className="max-h-[308px] p-1">
              {visibleTemplates.length ? (
                <div className="py-1">
                  <div className="px-2 pb-1 pt-0.5 text-[10px] font-black text-ink-floor">节点类型</div>
                  {visibleTemplates.map((template) => {
                    const meta = nodeKindMeta[template.kind];
                    const Icon = meta.icon;
                    return (
                      <CommandItem
                        key={template.kind}
                        value={template.kind}
                        data-menu-item={template.kind}
                        onSelect={() => onPick(template.kind)}
                        className="group w-full gap-2 rounded-md px-2 py-1.5 text-xs transition data-selected:bg-surface-card data-selected:text-ink-soft [&>svg:last-child]:hidden"
                      >
                        <span className="grid size-4 shrink-0 place-items-center rounded border border-line-soft bg-surface-hover text-ink-muted">
                          <Icon className="size-2.5" />
                        </span>
                        <span className="min-w-0 flex-1 truncate font-medium text-ink-soft">{template.label}</span>
                        {NODE_MENU_BADGES[template.kind] ? (
                          <span data-menu-badge className="shrink-0 text-[10px] font-medium leading-none text-ink-floor">
                            {NODE_MENU_BADGES[template.kind]}
                          </span>
                        ) : null}
                        <Plus className="size-3 shrink-0 text-ink-floor transition group-hover:text-ink" />
                      </CommandItem>
                    );
                  })}
                </div>
              ) : null}
              <div className="mt-1 border-t border-line-soft py-1">
                <div className="px-2 pb-1 pt-0.5 text-[10px] font-black text-ink-floor">添加资源</div>
                <CommandItem value="__upload" className="w-full gap-2 rounded-md px-2 py-1.5 text-xs transition data-selected:bg-surface-card [&>svg:last-child]:hidden" onSelect={() => onPickResource("upload")}>
                  <span className="grid size-4 shrink-0 place-items-center rounded bg-surface-hover text-ink-floor"><Upload className="size-2.5" /></span>
                  <span className="min-w-0 flex-1 truncate font-medium text-ink-soft">上传</span>
                </CommandItem>
                <CommandItem value="__history" className="w-full gap-2 rounded-md px-2 py-1.5 text-xs transition data-selected:bg-surface-card [&>svg:last-child]:hidden" onSelect={() => onPickResource("history")}>
                  <span className="grid size-4 shrink-0 place-items-center rounded bg-surface-hover text-ink-floor"><History className="size-2.5" /></span>
                  <span className="min-w-0 flex-1 truncate font-medium text-ink-soft">从生成历史选择</span>
                </CommandItem>
              </div>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </>
  );
}
