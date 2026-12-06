"use client";

// 输入区建议弹层（`/`、`、` 技能快捷选择）：Popover 自带 portal/outside-click/Escape，
// 键盘高亮由宿主 combobox 手势驱动。@ 引用建议由 TipTap suggestion 插件渲染
// （web/components/canvas/composer-rich-input-chrome 的 createSuggestionList），不再走本文件。

import { Popover, PopoverContent } from "@/components/ui/popover";
import type { PortalSkill } from "./agent-skill-cards";

export function SlashSkillPopover({ open, status, suggestions, activeIndex, onIndexChange, onPick, onDismiss, anchor }: {
  open: boolean;
  status: string;
  suggestions: PortalSkill[];
  activeIndex: number;
  onIndexChange: (index: number) => void;
  onPick: (skill: PortalSkill) => void;
  onDismiss: () => void;
  anchor: Element | null;
}) {
  return (
    <Popover open={open} onOpenChange={(next) => { if (!next) onDismiss(); }}>
      <PopoverContent side="top" align="start" anchor={anchor} initialFocus={false} finalFocus={false} className="w-64 p-1">
        <div id="skill-listbox" role="listbox" aria-label="技能建议" data-skill-listbox>
          {status === "loading" && !suggestions.length ? <p className="px-3 py-2 text-xs text-ink-muted">技能目录加载中…</p> : null}
          {status === "error" ? <p className="px-3 py-2 text-xs text-ink-muted">技能目录不可用</p> : null}
          {status === "ready" && !suggestions.length ? <p className="px-3 py-2 text-xs text-ink-muted">无匹配技能</p> : null}
          {suggestions.map((skill, index) => (
            <button
              key={skill.id}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              id={`skill-option-${index}`}
              data-skill-option={skill.id}
              className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-xs transition-[background-color,transform] duration-150 active:scale-[0.96] ${index === activeIndex ? "bg-surface-hover font-medium text-ink" : "text-ink-soft hover:bg-surface-hover"}`}
              onMouseEnter={() => onIndexChange(index)}
              onClick={() => onPick(skill)}
            >
              <span className="truncate">/{skill.name}</span>
              <span className="shrink-0 text-[10px] text-ink-floor">Skill</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
