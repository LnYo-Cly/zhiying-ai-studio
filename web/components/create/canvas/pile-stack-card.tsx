"use client";

import { useRef } from "react";
import { GalleryHorizontalEnd, Layers, Ungroup } from "lucide-react";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";
import { pileMemberMedia, type NodeGroup, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { emitPileOpen } from "../hooks/canvas-pile-actions";

/**
 * G2 ③ 堆叠卡（TapNow Stack）：kind:"pile" 折叠组的舞台渲染——层叠剪影 + 封面 +
 * 成员数；点击开画廊逐张看，整组拖动与普通组框同路径（data-node-group 保留，
 * writeGroupFrameOffsets 照常命中）。解散回普通展开态节点。
 */
export function PileStackCard({ group, members, bounds, onGroupFrameDragStart, onGroupAction }: {
  group: NodeGroup;
  members: WorkflowNode[];
  bounds: { left: number; top: number };
  onGroupFrameDragStart?: (nodeIds: WorkflowNodeId[], event: React.PointerEvent<HTMLElement>) => void;
  onGroupAction?: (groupId: string, action: "collapse" | "expand" | "dissolve" | "rename", title?: string) => void;
}) {
  // 拖拽与点击分流：指针位移超过 6px 视为整堆拖动，不触发画廊。
  const pointerDownAt = useRef<{ x: number; y: number } | null>(null);
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();
  const cover = members.map((member) => pileMemberMedia(member)).find((media) => media?.type === "image");
  const openGallery = (event: React.MouseEvent) => {
    event.stopPropagation();
    const down = pointerDownAt.current;
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6) return;
    emitPileOpen(group.id);
  };
  const actionButton = "grid size-6 shrink-0 place-items-center rounded-md text-ink-muted transition hover:bg-surface-hover hover:text-ink";
  return (
    <div
      className="absolute cursor-move"
      style={{ left: bounds.left, top: bounds.top }}
      data-node-group={group.id}
      data-pile-stack={group.id}
      onPointerDown={(event) => {
        pointerDownAt.current = { x: event.clientX, y: event.clientY };
        onGroupFrameDragStart?.(group.nodeIds, event);
      }}
      onClick={openGallery}
      onDoubleClick={stop}
      title="点击打开堆叠画廊"
    >
      <div aria-hidden="true" className="absolute inset-0 translate-x-3 translate-y-3 rounded-2xl border border-line-soft bg-surface-node/40" />
      <div aria-hidden="true" className="absolute inset-0 translate-x-1.5 translate-y-1.5 rounded-2xl border border-line-soft bg-surface-node/70" />
      <div className="relative w-[220px] rounded-2xl border border-line bg-surface-node p-3 shadow-card">
        <div className="flex items-center gap-2">
          <span className="relative size-10 shrink-0 overflow-hidden rounded-lg bg-surface-deep">
            {cover ? (
              <DeliveryImage src={cover.url} alt="" className="absolute inset-0 size-full object-cover" draggable={false} />
            ) : (
              <Layers className="absolute inset-0 m-auto size-4 text-ink-muted" aria-hidden="true" />
            )}
          </span>
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink">{group.title}</span>
          <span className="shrink-0 rounded-full bg-ink/10 px-1.5 py-0.5 text-[11px] tabular-nums text-ink-muted">{members.length} 项</span>
        </div>
        <div className="mt-2 flex items-center gap-1">
          <button
            type="button"
            className="flex h-6 items-center gap-1 rounded-lg bg-ink/10 px-2 text-[11px] text-ink transition hover:bg-ink/15"
            onPointerDown={stop}
            onClick={(event) => { event.stopPropagation(); emitPileOpen(group.id); }}
          >
            <GalleryHorizontalEnd className="size-3" />画廊
          </button>
          <button
            type="button"
            aria-label="解散堆叠"
            title="解散堆叠（节点保留）"
            className={actionButton}
            onPointerDown={stop}
            onClick={(event) => { event.stopPropagation(); onGroupAction?.(group.id, "dissolve"); }}
          >
            <Ungroup className="size-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
