"use client";

import { Button } from "@/components/ui/button";
import type { CreativeCatalogItem } from "@/lib/zhiying/creative-catalog-api";

export function WorkbenchSwitchConfirm({
  item,
  onReplace,
  onAppend,
  onCancel,
}: {
  item: CreativeCatalogItem;
  onReplace: () => void;
  onAppend: () => void;
  onCancel: () => void;
}) {
  return (
    <div data-workbench-switch-confirm className="mx-2 mb-1 rounded-lg border border-line-soft bg-surface-card px-2.5 py-2">
      <p className="text-[11px] text-ink-muted">
        当前提示词已修改，如何应用新工具预设？
        <span className="ml-1 text-ink-floor">{item.name}</span>
      </p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <Button type="button" size="xs" variant="outline" onClick={onCancel}>取消</Button>
        <Button type="button" size="xs" variant="secondary" onClick={onAppend}>追加到现有提示词</Button>
        <Button type="button" size="xs" onClick={onReplace}>替换提示词</Button>
      </div>
    </div>
  );
}
