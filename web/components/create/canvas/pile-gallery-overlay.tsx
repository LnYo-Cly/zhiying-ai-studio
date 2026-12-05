"use client";

import { useEffect, useState } from "react";
import { FileText, Layers, MessageSquarePlus, Music, Ungroup } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  getTextContentPlainText,
  isPileGroup,
  pileMemberMedia,
  type NodeGroup,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { emitPileMemberOpen, emitPileSendAgent, PILE_OPEN_EVENT } from "../hooks/canvas-pile-actions";
import { DeliveryImage, DeliveryVideo } from "@/components/canvas/asset-delivery-media";

/**
 * G2 ③ 堆叠画廊挂载点（canvas-stage 世界层外，屏幕坐标 Dialog）：
 * 堆叠卡 PILE_OPEN_EVENT → 网格画廊逐张看；点成员 = 展开堆叠并定位到画布；
 * 「拆散」走组解散（节点原样回画布），「整堆送Agent」成员全量进 Agent 引用。
 * 堆被解散/撤销后 group 解析不到 → 画廊自动收。
 */
export function PileGalleryMount({ groups, nodeMap, onGroupAction }: {
  groups: NodeGroup[];
  nodeMap: Map<WorkflowNodeId, WorkflowNode>;
  onGroupAction?: (groupId: string, action: "collapse" | "expand" | "dissolve" | "rename", title?: string) => void;
}) {
  const [openPileId, setOpenPileId] = useState<string | null>(null);
  useEffect(() => {
    const onOpen = (event: Event) => {
      const groupId = (event as CustomEvent<{ groupId?: string }>).detail?.groupId;
      if (groupId) setOpenPileId(groupId);
    };
    window.addEventListener(PILE_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(PILE_OPEN_EVENT, onOpen);
  }, []);
  const group = openPileId ? groups.find((item) => item.id === openPileId && isPileGroup(item)) : undefined;
  if (!group) return null;
  const members = group.nodeIds
    .map((id) => nodeMap.get(id))
    .filter((node): node is WorkflowNode => Boolean(node));
  return (
    <PileGalleryOverlay
      group={group}
      members={members}
      onClose={() => setOpenPileId(null)}
      onOpenMember={(nodeId) => { setOpenPileId(null); emitPileMemberOpen(group.id, nodeId); }}
      onDissolve={() => { setOpenPileId(null); onGroupAction?.(group.id, "dissolve"); }}
      onSendAgent={() => { setOpenPileId(null); emitPileSendAgent(members.map((node) => node.id)); }}
    />
  );
}

const footerButton = "flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs transition";

function PileGalleryOverlay({ group, members, onClose, onOpenMember, onDissolve, onSendAgent }: {
  group: NodeGroup;
  members: WorkflowNode[];
  onClose: () => void;
  onOpenMember: (nodeId: WorkflowNodeId) => void;
  onDissolve: () => void;
  onSendAgent: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        showCloseButton
        data-pile-gallery
        className="max-h-[86vh] w-[min(720px,92vw)] gap-3 p-4 sm:max-w-[92vw]"
      >
        <DialogTitle className="text-sm font-semibold text-popover-foreground">
          {group.title} · {members.length} 项
        </DialogTitle>
        <div className={`grid grid-cols-2 gap-3 overflow-y-auto ${members.length > 4 ? "sm:grid-cols-3 md:grid-cols-4" : ""}`}>
          {members.map((node) => (
            <PileMemberTile key={node.id} node={node} onOpen={() => onOpenMember(node.id)} />
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-foreground/10 pt-3">
          <span className="text-[11px] text-muted-foreground">点击成员展开堆叠并定位到画布</span>
          <div className="flex items-center gap-2">
            <button type="button" className={`${footerButton} text-muted-foreground hover:bg-foreground/10`} onClick={onDissolve}>
              <Ungroup className="size-3.5" />拆散
            </button>
            <button type="button" className={`${footerButton} bg-foreground font-medium text-background hover:opacity-90`} onClick={onSendAgent}>
              <MessageSquarePlus className="size-3.5" />整堆送Agent
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** 画廊格：媒体封面（图/视频帧）或文本摘要/类型图标 + 标题，点击 = 展开定位。 */
function PileMemberTile({ node, onOpen }: { node: WorkflowNode; onOpen: () => void }) {
  const media = pileMemberMedia(node);
  const text = node.content?.kind === "text" ? getTextContentPlainText(node.content).trim() : "";
  return (
    <button
      type="button"
      data-pile-member
      data-node-id={node.id}
      className="relative aspect-square overflow-hidden rounded-lg bg-foreground/5 ring-1 ring-foreground/10 transition hover:ring-2 hover:ring-canvas-emphasis"
      title={`${node.title}（点击定位到画布）`}
      onClick={onOpen}
    >
      {media?.type === "image" ? (
        <DeliveryImage src={media.url} alt={node.title} className="absolute inset-0 size-full object-cover" draggable={false} />
      ) : media?.type === "video" ? (
        <DeliveryVideo src={media.url} muted playsInline preload="metadata" className="size-full object-cover" />
      ) : text ? (
        <span className="block size-full overflow-hidden p-2 text-left text-[11px] leading-4 text-muted-foreground">{text.slice(0, 120)}</span>
      ) : (
        <span className="grid size-full place-items-center text-muted-foreground">
          {node.kind === "audio" ? <Music className="size-6" /> : node.kind === "text" ? <FileText className="size-6" /> : <Layers className="size-6" />}
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/75 via-black/45 to-transparent px-1.5 pb-1 pt-3 text-left text-[11px] text-white/90">{node.title}</span>
    </button>
  );
}
