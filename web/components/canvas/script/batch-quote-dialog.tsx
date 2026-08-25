"use client";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

/** 批量积分确认（G6）：每镜一行（镜号/类型/预估积分），quote 失败标「无法报价」仍可入队。 */
export type QuoteRow = { number: number; kind: "image" | "video"; credits?: number; unavailable?: boolean };

export function BatchQuoteDialog({ open, quoting, rows, onConfirm, onCancel }: {
  open: boolean;
  /** 报价拉取中（行未就绪）。 */
  quoting: boolean;
  rows: QuoteRow[];
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const total = rows.reduce((sum, r) => sum + (r.credits ?? 0), 0);
  const unavailable = rows.filter((r) => r.unavailable).length;
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>批量生成确认</DialogTitle>
          <DialogDescription>
            {quoting ? "正在获取报价…" : `共 ${rows.length} 镜，预估合计 ${total} 积分${unavailable ? `（${unavailable} 镜无法报价，按后端结算）` : ""}。`}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-64 overflow-y-auto rounded-lg border border-line-soft" data-quote-rows>
          {rows.map((row) => (
            <div key={`${row.number}:${row.kind}`} className="flex items-center gap-2 border-b border-line-soft px-3 py-1.5 text-[12px] last:border-b-0">
              <span className="w-10 shrink-0 font-bold tabular-nums text-ink">#{row.number}</span>
              <Badge variant="secondary" className="h-4 px-1 text-[9px]">{row.kind === "image" ? "画面" : "视频"}</Badge>
              <span className="min-w-0 flex-1" />
              {row.unavailable ? <span className="text-[11px] text-ink-floor">无法报价</span>
                : <span className="tabular-nums text-ink-muted">{row.credits} 积分</span>}
            </div>
          ))}
          {rows.length === 0 && !quoting ? <p className="px-3 py-4 text-center text-[11px] text-ink-floor">无可生成的镜头</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" size="sm" className="text-xs" onClick={onCancel}>取消</Button>
          <Button type="button" size="sm" className="text-xs" disabled={quoting || rows.length === 0} onClick={onConfirm} data-quote-confirm>
            确认生成（{rows.length} 镜 / {total} 积分）
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
