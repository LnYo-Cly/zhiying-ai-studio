"use client";

import { ImageIcon, PencilLine, Save, SlidersHorizontal, Volume2, WandSparkles, X } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";

import { getTextContentPlainText, type WorkflowNode } from "@/lib/zhiying/workflow-model";

type PromptTarget = "image" | "video" | "audio";

function getPrompt(node: WorkflowNode) {
  if (node.content?.kind === "image" || node.content?.kind === "video") return node.content.prompt ?? "";
  if (node.content?.kind === "audio") return node.content.text ?? "";
  return "";
}

export function isLocalComposerNode(node: WorkflowNode | null | undefined): node is WorkflowNode {
  return node?.kind === "text" || node?.kind === "image" || node?.kind === "video" || node?.kind === "audio";
}

export function NodeLocalComposer({
  node,
  onClose,
  onOpenTextEditor,
  onOpenDetails,
  onPromptCommit,
  onCreateOutput,
  style,
}: {
  node: WorkflowNode;
  onClose: () => void;
  onOpenTextEditor: () => void;
  onOpenDetails: () => void;
  onPromptCommit: (prompt: string) => void;
  onCreateOutput: (target: PromptTarget, prompt: string) => void;
  style?: CSSProperties;
}) {
  const initialPrompt = getPrompt(node);
  const [prompt, setPrompt] = useState(initialPrompt);

  useEffect(() => {
    setPrompt(getPrompt(node));
  }, [initialPrompt, node.id]);

  const text = getTextContentPlainText(node.content);
  const isText = node.kind === "text";

  return (
    <section
      className="absolute z-40 w-[min(360px,calc(100vw-32px))] rounded-lg border border-[#3a3d44] bg-[#18191b]/98 p-2 shadow-[0_16px_42px_rgba(0,0,0,0.42)] backdrop-blur-xl"
      data-node-local-composer
      data-node-id={node.id}
      style={style}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-1.5">
        <span className="truncate text-[11px] font-bold text-[#e4e5e7]">{node.title}</span>
        <button type="button" className="grid size-6 shrink-0 place-items-center rounded-md text-[#858a93] hover:bg-[#2a2c30] hover:text-white" onClick={onClose} aria-label="关闭局部编辑" title="关闭">
          <X className="size-3.5" />
        </button>
      </div>

      {isText ? (
        <>
          <button type="button" className="block w-full rounded-md border border-[#303237] bg-[#202225] px-2.5 py-2 text-left text-xs leading-5 text-[#c7cad1] hover:border-[#565b64]" onClick={onOpenTextEditor}>
            <span className="line-clamp-3">{text || "从手写开始，或将此文本作为下游生成提示词。"}</span>
          </button>
          <div className="mt-2 grid grid-cols-4 gap-1">
            <ComposerAction label="手写" icon={PencilLine} onClick={onOpenTextEditor} />
            <ComposerAction label="生成视频" icon={WandSparkles} onClick={() => onCreateOutput("video", text)} />
            <ComposerAction label="图片提示词" icon={ImageIcon} onClick={() => onCreateOutput("image", text)} />
            <ComposerAction label="音频" icon={Volume2} onClick={() => onCreateOutput("audio", text)} />
          </div>
        </>
      ) : (
        <>
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            onBlur={() => onPromptCommit(prompt)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                onPromptCommit(prompt);
              }
            }}
            placeholder={node.kind === "audio" ? "输入要合成的文本…" : "描述要生成的内容…"}
            className="min-h-20 w-full resize-y rounded-md border border-[#303237] bg-[#202225] px-2.5 py-2 text-xs leading-5 text-[#e0e1e4] outline-none placeholder:text-[#777c85] focus:border-[#656a74]"
            aria-label={`${node.title} 提示词`}
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <button type="button" className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#3a3d44] px-2 text-[11px] font-semibold text-[#c7cad1] hover:bg-[#2a2c30] hover:text-white" onClick={onOpenDetails}>
              <SlidersHorizontal className="size-3.5" /> 详细编辑
            </button>
            <button type="button" className="grid size-7 place-items-center rounded-md bg-[#f1f1f2] text-[#18191b] hover:bg-white" onClick={() => onPromptCommit(prompt)} aria-label="保存提示词" title="保存提示词">
              <Save className="size-3.5" />
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function ComposerAction({ label, icon: Icon, onClick }: { label: string; icon: typeof PencilLine; onClick: () => void }) {
  return (
    <button type="button" className="flex min-w-0 flex-col items-center gap-1 rounded-md px-1 py-1.5 text-[10px] font-semibold text-[#aeb2ba] hover:bg-[#2a2c30] hover:text-white" onClick={onClick} title={label}>
      <Icon className="size-3.5" />
      <span className="w-full truncate text-center">{label}</span>
    </button>
  );
}
