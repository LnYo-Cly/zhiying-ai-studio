"use client";

import { Check, Copy, CopyPlus, Highlighter, MoreHorizontal, Wand2 } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";

/**
 * T2 候选缩略条（动作菜单化）：点击缩略 = 选为画面；hover 浮出 ⋯ 菜单——
 * 选为画面 / 做同款（复用当前 prompt+参数再生成）/ 局部重绘（打开指令弹层）
 * / 精修高清（2k 一键精修：zhiying:canvas-upscale-candidate { sourceNodeId }，
 * canvas 层 headless 提交、结果挂回候选）/ 存为参考：派发
 * zhiying:canvas-save-reference { sourceNodeId, title }，
 * canvas 层监听后克隆该候选为独立 image 节点并连 reference 边回 script 节点（监听器由主线加）。
 */
export function ShotCandidateStrip({ shotNumber, thumbs, selectedNodeId, onSelect, onMakeVariant, onRequestEdit }: {
  shotNumber: number;
  thumbs: { nodeId: string; url: string; kind?: string }[];
  selectedNodeId?: string;
  onSelect: (nodeId: string) => void;
  /** 做同款：以该候选为源、当前 prompt 再生成。 */
  onMakeVariant: (nodeId: string) => void;
  /** 局部重绘：打开指令弹层（源图 = 该候选）。 */
  onRequestEdit: (nodeId: string) => void;
}) {
  if (!thumbs.length) return null;
  return (
    <div className="mt-1.5 flex items-center gap-1 overflow-x-auto pb-0.5" data-shot-candidates>
      {thumbs.map((t) => (
        <div key={t.nodeId} className="group relative size-9 shrink-0">
          <button
            type="button"
            className={`size-full overflow-hidden rounded-md ring-1 transition ${t.nodeId === selectedNodeId ? "ring-2 ring-ink/80" : "ring-ink/15 hover:ring-ink/40"}`}
            onClick={() => onSelect(t.nodeId)}
            title="选为画面"
            aria-label={`镜头 ${shotNumber} 候选，选为画面`}
          >
            <DeliveryImage src={t.url} alt="" className="size-full object-cover" />
          </button>
          {t.nodeId === selectedNodeId ? <span className="pointer-events-none absolute bottom-0 right-0 rounded-tl bg-primary px-0.5 text-[11px] font-bold leading-none text-primary-foreground">画面</span> : null}
          <DropdownMenu>
            <DropdownMenuTrigger render={(
              <button type="button" className="absolute right-0 top-0 grid size-4 place-items-center rounded bg-black/60 text-white opacity-0 transition group-hover:opacity-100 hover:bg-black/80" aria-label="候选动作菜单" />
            )}>
              <MoreHorizontal className="size-2.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-32 p-1" data-shot-candidate-menu>
              <DropdownMenuItem className="gap-1.5 py-1 text-[11px]" onClick={() => onSelect(t.nodeId)}>
                <Check className="size-3" />选为画面
              </DropdownMenuItem>
              <DropdownMenuItem className="gap-1.5 py-1 text-[11px]" onClick={() => onMakeVariant(t.nodeId)}>
                <CopyPlus className="size-3" />做同款
              </DropdownMenuItem>
              <DropdownMenuItem className="gap-1.5 py-1 text-[11px]" onClick={() => onRequestEdit(t.nodeId)}>
                <Wand2 className="size-3" />局部重绘
              </DropdownMenuItem>
              {t.kind == null || t.kind === "image" ? (
                <DropdownMenuItem className="gap-1.5 py-1 text-[11px]" data-shot-upscale={t.nodeId} onClick={() => {
                  window.dispatchEvent(new CustomEvent("zhiying:canvas-upscale-candidate", { detail: { sourceNodeId: t.nodeId } }));
                  toast.add({ title: "已提交精修高清" });
                }}>
                  <Highlighter className="size-3" />精修高清
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem className="gap-1.5 py-1 text-[11px]" data-shot-save-reference={t.nodeId} onClick={() => {
                window.dispatchEvent(new CustomEvent("zhiying:canvas-save-reference", { detail: { sourceNodeId: t.nodeId, title: `镜头 ${shotNumber} 参考` } }));
                toast.add({ title: "已存入画布参考" });
              }}>
                <Copy className="size-3" />存为参考
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ))}
    </div>
  );
}
