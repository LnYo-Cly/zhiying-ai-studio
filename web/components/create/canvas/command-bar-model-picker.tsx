"use client";

import { ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { useState } from "react";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ModelSelectorPopup } from "@/components/canvas/node-local-composer-popups";

/** G1②：命令条模型档位钮——与 AgentPanel/Composer 同源（modelCatalog + groupModelCatalog），
 *  选择走工作区级 handleSwitchModel（会话模型共享态，非命令条本地）。 */
export function CommandBarModelPicker({
  models,
  currentModel,
  onSwitchModel,
}: {
  models: ModelCatalogItem[];
  currentModel: string;
  onSwitchModel: (modelId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const displayName = models.find((model) => model.id === currentModel)?.displayName;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label="选择模型"
            title="模型档位"
            className="flex h-8 max-w-36 shrink-0 items-center gap-1 rounded-xl px-2 text-[11px] font-medium text-ink-muted transition hover:bg-surface-hover hover:text-ink"
          />
        }
      >
        <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate" data-command-bar-model>{displayName ?? "选择模型"}</span>
        {open ? <ChevronUp className="size-3 shrink-0" aria-hidden="true" /> : <ChevronDown className="size-3 shrink-0" aria-hidden="true" />}
      </PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={8} className="w-auto p-1">
        <ModelSelectorPopup models={models} currentModel={currentModel} onSelect={(id) => { onSwitchModel(id); setOpen(false); }} />
      </PopoverContent>
    </Popover>
  );
}
