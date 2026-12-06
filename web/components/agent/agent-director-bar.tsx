"use client";

import { Check } from "lucide-react";
import { ComposerPill } from "@/components/canvas/composer-shell";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DIRECTOR_AUTO_ID,
  DIRECTOR_PERSONAS,
  DIRECTOR_QUICK_ACTIONS,
  directorPersonaById,
  type DirectorQuickAction,
} from "@/lib/zhiying/director-persona";

/**
 * LibTV 1.5 导演分身条（Agent composer 顶行）：人格 avatar 选择器 + 快捷动作 chips。
 * 纯展示/派发——人格状态与提交语义都在 AgentPanel；本条不自带任何生成逻辑。
 */
export function AgentDirectorBar({ personaId, onPersonaChange, onQuickAction, actionsDisabled }: {
  personaId: string;
  onPersonaChange: (id: string) => void;
  onQuickAction: (action: DirectorQuickAction) => void;
  /** Agent 忙/锁定时禁用快捷动作（人格切换仍可用，作用于下一次提交）。 */
  actionsDisabled?: boolean;
}) {
  const persona = directorPersonaById(personaId);
  return (
    <div className="flex items-center gap-1 px-1 pb-1.5" data-agent-director>
      <Popover>
        <PopoverTrigger
          render={<button type="button" className="flex h-6 items-center gap-1 rounded-full border border-line bg-surface-hover/40 py-0 pl-0.5 pr-1.5 text-[11px] font-bold text-ink-soft transition hover:bg-surface-hover" aria-label="导演角色" data-director-persona={persona.id} />}
        >
          <span className="grid size-5 place-items-center rounded-full border border-line-soft bg-surface-card text-[11px] leading-none">{persona.avatar}</span>
          {persona.id === DIRECTOR_AUTO_ID ? "导演" : persona.name}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-60 p-1.5">
          <p className="px-2 pb-1 pt-0.5 text-[10px] font-bold text-ink-floor">导演分身 · 人格预设</p>
          {DIRECTOR_PERSONAS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={persona.id === item.id}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong ${persona.id === item.id ? "bg-surface-hover text-ink" : "text-ink-soft"}`}
              onClick={() => onPersonaChange(item.id)}
              data-persona-option={item.id}
            >
              <span className="grid size-6 shrink-0 place-items-center rounded-full border border-line-soft bg-surface-card text-[12px] leading-none">{item.avatar}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{item.name}</span>
                <span className="block truncate text-[10px] font-normal text-ink-floor">{item.styleNote}</span>
              </span>
              {persona.id === item.id ? <Check className="size-3.5 shrink-0" /> : null}
            </button>
          ))}
        </PopoverContent>
      </Popover>
      <span className="mx-0.5 h-3.5 w-px shrink-0 bg-line-soft" />
      {DIRECTOR_QUICK_ACTIONS.map((action) => (
        <ComposerPill
          key={action.id}
          label={action.label}
          disabled={actionsDisabled}
          onClick={() => onQuickAction(action)}
          data-director-action={action.id}
        />
      ))}
    </div>
  );
}
