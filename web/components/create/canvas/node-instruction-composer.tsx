"use client";

import { Bot, Box, X } from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { WorkflowNode, WorkflowNodeId, NodeContent, ComfyUIWorkflowContent } from "@/lib/zhiying/workflow-model";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";
import { ComposerReferenceCards } from "@/components/canvas/composer-reference-cards";
import { ComposerRichInput } from "@/components/canvas/composer-rich-input";
import { ComposerControls, ComposerIconButton, ComposerSendButton, ComposerSurface } from "@/components/canvas/composer-shell";
import { buildMentionOptions, getComposerPrompt } from "@/components/canvas/node-local-composer-types";
import { ComfyUIWorkflowPicker } from "./comfyui-workflow-picker";
import { COMPOSER_SCREEN_WIDTH } from "@/components/canvas/composer-geometry";

export function NodeInstructionComposer({
  node, references = [], pickableNodes = [], assetLibrary, onClose, onPromptCommit, onSubmitInstruction, onOpenDirector, onRemoveReference, onAddReferenceFromNode, onAddReferenceFromAsset, onContentChange, style,
  screenWidth = COMPOSER_SCREEN_WIDTH,
}: {
  node: WorkflowNode;
  references?: ComposerReferenceCard[];
  pickableNodes?: WorkflowNode[];
  assetLibrary?: AssetLibrary | null;
  onClose: () => void;
  onPromptCommit: (prompt: string) => void;
  onSubmitInstruction: (nodeId: WorkflowNodeId, prompt: string) => void;
  onOpenDirector?: (nodeId: WorkflowNodeId) => void;
  onRemoveReference?: (edgeId: string) => void;
  onAddReferenceFromNode?: (sourceNodeId: WorkflowNodeId) => void;
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
  onContentChange?: (nodeId: WorkflowNodeId, content: NodeContent) => void;
  screenWidth?: number;
  style?: CSSProperties;
}) {
  const [prompt, setPrompt] = useState(() => getComposerPrompt(node));
  const mentionItems = useMemo(() => buildMentionOptions(pickableNodes, assetLibrary), [assetLibrary, pickableNodes]);
  const comfyContent = node.kind === "comfyui" && node.content?.kind === "comfyui" ? node.content : { kind: "comfyui" as const, outputKind: "image" as const };

  const savedPrompt = getComposerPrompt(node);
  useEffect(() => { setPrompt(savedPrompt); }, [node.id, savedPrompt]);

  function changePrompt(value: string) {
    setPrompt(value);
    onPromptCommit(value);
  }

  function submit() {
    const value = prompt.trim();
    if (!value) return;
    onPromptCommit(value);
    onSubmitInstruction(node.id, value);
  }

  function changeComfyContent(content: ComfyUIWorkflowContent) {
    onContentChange?.(node.id, content);
  }

  const nodeLabel = node.kind === "director" ? "导演台" : node.kind === "smart-clip" ? "智能剪辑" : "ComfyUI";
  const placeholder = node.kind === "director"
    ? "描述场景、站位、机位或要调整的导演台内容…"
    : node.kind === "smart-clip"
      ? "描述成片风格、节奏、素材顺序或转场要求…"
      : "描述要使用的工作流、输入素材和输出目标…";

  return (
    <ComposerSurface className="min-h-[220px]" data-node-instruction-composer data-node-id={node.id} style={{ width: screenWidth, minWidth: screenWidth, maxWidth: screenWidth, ...style }} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
      <div className="flex min-h-10 items-center gap-2 border-b border-line-soft px-3">
        <Bot className="size-3.5 text-ink-muted" aria-hidden="true" />
        <span className="text-[11px] font-semibold text-ink-muted">{nodeLabel} · 创作指令</span>
        <span className="truncate text-[10px] text-ink-floor">{node.title}</span>
        <div className="ml-auto flex items-center gap-0.5">
          {node.kind === "director" && onOpenDirector ? <ComposerIconButton label="打开 3D 导演台" className="size-8" onClick={() => onOpenDirector(node.id)}><Box className="size-3.5" /></ComposerIconButton> : null}
          <ComposerIconButton label="关闭 Composer" className="size-8" onClick={onClose}><X className="size-3.5" /></ComposerIconButton>
        </div>
      </div>
      {node.kind === "comfyui" ? <ComfyUIWorkflowPicker content={comfyContent} nodes={pickableNodes} onChange={changeComfyContent} /> : null}
      <ComposerReferenceCards references={references} onRemove={(edgeId) => onRemoveReference?.(edgeId)} />
      <div className="min-h-[92px] flex-1 px-2 pt-1">
        <ComposerRichInput
          key={node.id}
          initialPrompt={prompt}
          placeholder={placeholder}
          mentionItems={mentionItems}
          autoFocus
          className="relative min-h-[86px] flex-1 overflow-hidden"
          ariaLabel={`${node.title} 创作指令`}
          onPromptChange={changePrompt}
          onSubmit={submit}
          onPickMention={(item) => { if (item.nodeId) onAddReferenceFromNode?.(item.nodeId as WorkflowNodeId); else if (item.assetId) onAddReferenceFromAsset?.({ assetId: item.assetId, label: item.label, previewUrl: item.previewUrl }); }}
        />
      </div>
      <ComposerControls className="border-t border-line-soft px-2" data-instruction-composer-controls>
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-ink-floor"><Bot className="size-3.5 shrink-0" aria-hidden="true" />发送给 Agent</span>
        <span className="hidden truncate text-[10px] text-ink-floor sm:block">当前节点会作为结构化上下文</span>
        <span className="min-w-0 flex-1" />
        <ComposerSendButton label="发送给 Agent" disabled={!prompt.trim()} onClick={submit} />
      </ComposerControls>
    </ComposerSurface>
  );
}
