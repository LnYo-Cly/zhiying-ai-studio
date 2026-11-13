"use client";

import { Brain } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PromptInputButton } from "@/components/ai-elements/prompt-input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import {
  asThinkingLevel,
  thinkingLevelLabel,
  thinkingLevelOptions,
  type ThinkingLevel,
} from "@/lib/zhiying/studio-agent/thinking-level";
import {
  getThinkingPreference,
  saveThinkingPreference,
} from "@/lib/zhiying/studio-agent/thinking-preference-client";

export type AgentThinkingLevelPickerProps = {
  model?: ModelCatalogItem | null;
  disabled?: boolean;
};

/** Compact selector rendered only for models that explicitly declare reasoning support. */
export function AgentThinkingLevelPicker({ model, disabled }: AgentThinkingLevelPickerProps) {
  const options = useMemo(() => thinkingLevelOptions(model), [model]);
  const optionKey = options.join("|");
  const [level, setLevel] = useState<ThinkingLevel>("MEDIUM");
  const modelId = model?.id;

  useEffect(() => {
    if (!modelId || options.length === 0) return;
    let cancelled = false;
    const fallback = options.includes("MEDIUM") ? "MEDIUM" : options[0];
    setLevel(fallback);
    void getThinkingPreference(modelId)
      .then((preference) => {
        const loaded = asThinkingLevel(preference?.level);
        if (!cancelled && loaded && options.includes(loaded)) setLevel(loaded);
      })
      .catch(() => { /* keep the model default; the selector remains usable */ });
    return () => { cancelled = true; };
  }, [modelId, optionKey, options]);

  if (!model || options.length === 0) return null;

  function choose(next: string) {
    const selected = asThinkingLevel(next);
    if (!selected || !modelId || !options.includes(selected)) return;
    setLevel(selected);
    void saveThinkingPreference(modelId, selected).catch(() => { /* next read retries the server state */ });
  }

  const active = options.includes(level) ? level : options[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <PromptInputButton
            type="button"
            className="size-11 gap-1 px-1.5 text-[11px] sm:size-auto"
            title={`思考等级：${thinkingLevelLabel(active)}`}
            aria-label={`思考等级：${thinkingLevelLabel(active)}`}
            disabled={disabled}
            data-thinking-level-trigger
          />
        }
      >
        <Brain className="size-3.5 shrink-0" />
        <span className="whitespace-nowrap">{thinkingLevelLabel(active)}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-auto min-w-0 p-1" data-thinking-level-content>
        <DropdownMenuRadioGroup value={active} onValueChange={choose}>
          {options.map((option) => (
            <DropdownMenuRadioItem
              key={option}
              value={option}
              data-thinking-option={option}
              className="gap-2 py-2 pr-8 text-[13px] focus:text-inherit focus:**:text-inherit"
            >
              <span>{thinkingLevelLabel(option)}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
