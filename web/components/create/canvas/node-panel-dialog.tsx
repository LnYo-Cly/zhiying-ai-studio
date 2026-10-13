"use client";

import { X } from "lucide-react";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { renderNodePanel, type NodePanelContext } from "@/components/canvas/node-panel-registry";

/** 点击节点弹窗（面板类）：壳与 composer 弹窗同规矩——非 modal、放行指针、
 *  遮罩不拦截；视觉容器由面板自身承担。内容走 node-panel-registry 唯一分派。 */
export function NodePanelDialog({ node, ctx, onClose }: { node: WorkflowNode; ctx: NodePanelContext; onClose: () => void }) {
  return (
    <Dialog open modal={false} disablePointerDismissal onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        aria-label={`${node.title} 面板`}
        className="flex max-h-[min(760px,88dvh)] w-[min(720px,94vw)] flex-col gap-0 overflow-hidden rounded-[16px] border border-line-strong bg-surface-toolbar p-0 shadow-pop sm:max-w-[720px]"
        overlayClassName="pointer-events-none"
        data-node-panel-dialog
        data-node-id={node.id}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line-soft px-4 py-2.5">
          <DialogTitle className="truncate text-sm font-bold text-ink">{node.title}</DialogTitle>
          <button type="button" aria-label="关闭面板" title="关闭面板" onClick={onClose} className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-floor transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong">
            <X className="size-3.5" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-auto p-4">{renderNodePanel(node, ctx)}</div>
      </DialogContent>
    </Dialog>
  );
}
