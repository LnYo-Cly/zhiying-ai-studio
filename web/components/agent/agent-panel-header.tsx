"use client";

// Agent 面板头：模型选择从手写 DropdownMenu 换成 AI Elements model-selector。

import { Check, ChevronDown, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { Context, ContextContent, ContextContentBody, ContextContentFooter, ContextContentHeader, ContextTrigger } from "@/components/ai-elements/context";
import { Button } from "@/components/ui/button";
import { ModelSelector, ModelSelectorContent, ModelSelectorEmpty, ModelSelectorGroup, ModelSelectorInput, ModelSelectorItem, ModelSelectorList, ModelSelectorTrigger } from "@/components/ai-elements/model-selector";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";

export function AgentPanelHeader({ models, currentModel, onSwitchModel, onClear, onUndo, canUndo, usedTokens }: {
  models: ModelCatalogItem[]; currentModel?: string; onSwitchModel?: (modelId: string) => void; onClear: () => void; onUndo: () => void; canUndo: boolean; usedTokens?: number | null;
}) {
  const current = models.find((model) => model.id === currentModel);
  const maxTokens = current?.contextWindowTokens ?? null;
  const showContext = usedTokens != null && maxTokens != null && maxTokens > 0;
  return (
    <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#2a2c30] px-4 lg:pr-12">
      <div className="flex items-center gap-2"><span className="grid size-7 place-items-center rounded-md bg-[#e9e9ea] text-[#18191b]"><Sparkles className="size-3.5" /></span><span className="text-xs font-black text-[#f1f1f2]">新对话</span></div>
      <div className="flex items-center gap-2">
        {models.length > 0 && onSwitchModel ? (
          <ModelSelector>
            <ModelSelectorTrigger render={
              <button type="button" className="flex items-center gap-1.5 rounded-md border border-[#303237] bg-[#202225] px-2.5 py-1.5 text-[10px] font-bold text-[#9ca0a8] transition-[background-color,color,transform] duration-150 hover:bg-[#25272b] hover:text-white active:scale-[0.96]" />
            }>
              <span className="max-w-[120px] truncate">{current?.displayName || currentModel || "选择模型"}</span>
              <ChevronDown className="size-3" />
            </ModelSelectorTrigger>
            <ModelSelectorContent title="切换模型">
              <ModelSelectorInput placeholder="搜索模型…" />
              <ModelSelectorList>
                <ModelSelectorEmpty>无匹配模型</ModelSelectorEmpty>
                <ModelSelectorGroup>
                  {models.map((model) => (
                    <ModelSelectorItem key={model.id} value={model.id} onSelect={() => onSwitchModel(model.id)}>
                      <span className="truncate">{model.displayName}</span>
                      {model.id === currentModel ? <Check className="ml-auto size-3.5" /> : null}
                    </ModelSelectorItem>
                  ))}
                </ModelSelectorGroup>
              </ModelSelectorList>
            </ModelSelectorContent>
          </ModelSelector>
        ) : null}
        <div className="flex items-center gap-1">
          {showContext ? (
            <Context usedTokens={usedTokens!} maxTokens={maxTokens!} modelId={currentModel}>
              <ContextTrigger size="icon-sm" variant="ghost" aria-label="上下文用量" title="上下文用量" />
              <ContextContent>
                <ContextContentHeader />
                <ContextContentBody />
                <ContextContentFooter />
              </ContextContent>
            </Context>
          ) : null}
          <Button type="button" variant="ghost" size="icon-sm" className="text-[#858a93] hover:text-white" onClick={onClear} aria-label="清空对话" title="清空对话"><Trash2 /></Button>
          <Button type="button" variant="ghost" size="icon-sm" className="text-[#858a93] hover:text-white disabled:opacity-40" onClick={onUndo} disabled={!canUndo} aria-label="撤销" title="撤销"><RotateCcw /></Button>
        </div>
      </div>
    </div>
  );
}
