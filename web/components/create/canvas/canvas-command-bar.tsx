"use client";

import { ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";

/** 底部居中命令条（LibTV 签名元素）：画布的主输入面。
 *  提交即派发给工作区 Agent（同时展开右缘浮层展示进度）；+ 号打开节点创建菜单；
 *  有选中集时出删除钮（原底栏上下文动作迁移至此）。 */
export function CanvasCommandBar({
  onOpenAdd,
  onSubmit,
  disabled,
  hasSelection,
  onDeleteSelected,
}: {
  onOpenAdd: React.MouseEventHandler<HTMLButtonElement>;
  onSubmit: (text: string) => void;
  disabled?: boolean;
  hasSelection?: boolean;
  onDeleteSelected?: () => void;
}) {
  const [text, setText] = useState("");

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const value = text.trim();
    if (!value || disabled) return;
    onSubmit(value);
    setText("");
  };

  return (
    <form
      onSubmit={submit}
      className="absolute bottom-5 left-1/2 z-30 flex w-[min(560px,calc(100%-6rem))] -translate-x-1/2 items-center gap-1.5 rounded-2xl border border-line-soft bg-surface-toolbar/90 p-1.5 pl-2 shadow-pop backdrop-blur-xl"
      data-canvas-command-bar
    >
      <button
        type="button"
        onClick={onOpenAdd}
        aria-label="添加节点"
        title="添加节点"
        className="grid size-8 shrink-0 place-items-center rounded-xl text-ink-muted transition hover:bg-surface-hover hover:text-ink"
      >
        <Plus className="size-4" />
      </button>
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) submit(); }}
        placeholder="描述你想要的画面、镜头或改动，交给 Agent…"
        aria-label="画布命令输入"
        className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-floor"
      />
      {hasSelection && onDeleteSelected ? (
        <button
          type="button"
          onClick={onDeleteSelected}
          aria-label="删除选中"
          title="删除选中 Delete"
          className="grid size-8 shrink-0 place-items-center rounded-xl text-ink-muted transition hover:bg-surface-hover hover:text-accent-danger"
        >
          <Trash2 className="size-4" />
        </button>
      ) : null}
      <button
        type="submit"
        disabled={disabled || !text.trim()}
        aria-label="发送给 Agent"
        title="发送给 Agent"
        className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground transition hover:opacity-90 disabled:opacity-30"
      >
        <ArrowUp className="size-4" />
      </button>
    </form>
  );
}
