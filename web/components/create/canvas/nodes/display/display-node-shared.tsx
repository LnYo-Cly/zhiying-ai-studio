"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pencil, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { nodeKindMeta } from "../../canvas-types";

/** 展示类节点共用的卡面骨架：顶条（kind 标签 + 操作钮）+ 内容区。 */
export function DisplayLeafShell({
  node,
  actions,
  children,
}: {
  node: WorkflowNode;
  actions: readonly { key: string; label: string; icon: LucideIcon; active?: boolean; onClick: () => void }[];
  children: ReactNode;
}) {
  const meta = nodeKindMeta[node.kind];
  return (
    <div className="flex size-full flex-col bg-transparent" data-display-leaf={node.kind}>
      <div className="flex h-7 shrink-0 items-center gap-1 border-b border-line-soft px-2">
        {meta ? <meta.icon className="size-3.5 shrink-0 text-ink-floor" aria-hidden="true" /> : null}
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-ink-muted">{meta?.label ?? node.kind}</span>
        {actions.map((action) => (
          <button
            key={action.key}
            type="button"
            title={action.label}
            aria-label={action.label}
            aria-pressed={action.active}
            className={`grid size-5.5 shrink-0 place-items-center rounded transition-colors hover:bg-surface-hover ${action.active ? "bg-surface-hover text-ink ring-1 ring-line" : "text-ink-muted hover:text-ink"}`}
            onClick={(event) => { event.stopPropagation(); action.onClick(); }}
          >
            <action.icon className="size-3.5" aria-hidden="true" />
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

/** 统一空态：kind 图标 + 引导语 + 进入编辑的按钮（编辑走卡内 SourceEditor）。 */
export function DisplayNodeEmpty({ node, hint, onEdit }: { node: WorkflowNode; hint: string; onEdit: () => void }) {
  const meta = nodeKindMeta[node.kind];
  const Icon = meta?.icon ?? Pencil;
  return (
    <div className="flex size-full flex-col items-center justify-center gap-3 px-5 py-4" data-node-empty>
      <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-line-soft/70 bg-surface-hover/40 text-ink-floor"><Icon className="size-5" strokeWidth={1.6} aria-hidden="true" /></span>
      <p className="text-center text-xs leading-5 text-ink-muted">{hint}</p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-xs text-ink"
        onClick={(event) => { event.stopPropagation(); onEdit(); }}
      >
        <Pencil className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
        编辑内容
      </Button>
    </div>
  );
}

/** 内容级失败态：错误可见、可直接进入修复（编辑）或复位为空——不吞错。 */
export function DisplayNodeError({ message, onFix, onReset }: { message: string; onFix: () => void; onReset: () => void }) {
  return (
    <div className="flex size-full flex-col items-center justify-center gap-2 px-5 py-4" data-node-error>
      <TriangleAlert className="size-8 shrink-0 text-accent-danger/70" aria-hidden="true" />
      <p className="text-center text-xs leading-5 text-ink-muted">{message}</p>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-xs text-ink"
          onClick={(event) => { event.stopPropagation(); onFix(); }}
        >
          <Pencil className="size-3.5 text-ink-muted" aria-hidden="true" />
          编辑修复
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-xs text-ink-muted"
          onClick={(event) => { event.stopPropagation(); onReset(); }}
        >
          清空内容
        </Button>
      </div>
    </div>
  );
}

/**
 * 卡内源码编辑器：textarea + 保存/取消。保存经 dispatch 写回
 * （dispatchDisplayNodeContent → 监听端 setWorkflow，沿用仓内节点动作事件模式）。
 * Esc 取消；不拦 Enter（多行源码需要换行）。
 */
export function SourceEditor({
  initialValue,
  placeholder,
  onCommit,
  onCancel,
}: {
  initialValue: string;
  placeholder: string;
  onCommit: (source: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initialValue);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { areaRef.current?.focus(); }, []);
  return (
    <div className="flex size-full flex-col" data-source-editor>
      <textarea
        ref={areaRef}
        value={draft}
        placeholder={placeholder}
        spellCheck={false}
        className="min-h-0 flex-1 resize-none bg-transparent px-3 py-2 font-mono text-xs leading-[1.6] text-ink outline-none placeholder:text-ink-floor"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") { event.preventDefault(); onCancel(); }
        }}
        onPointerDown={(event) => event.stopPropagation()}
      />
      <div className="flex shrink-0 items-center justify-end gap-1 border-t border-line-soft px-2 py-1">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="text-[11px] text-ink-muted"
          onClick={(event) => { event.stopPropagation(); onCancel(); }}
        >
          取消
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          className="text-[11px] font-semibold"
          onClick={(event) => { event.stopPropagation(); onCommit(draft); }}
        >
          保存
        </Button>
      </div>
    </div>
  );
}
