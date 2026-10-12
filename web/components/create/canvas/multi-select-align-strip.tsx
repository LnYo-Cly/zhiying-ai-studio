"use client";

import {
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignHorizontalSpaceAround,
  AlignHorizontalSpaceBetween,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalSpaceAround,
  AlignVerticalSpaceBetween,
  Grid3X3,
  Rows3,
  type LucideIcon,
} from "lucide-react";
import { emitSelectionAlign, type SelectionAlignMode } from "@/lib/zhiying/selection-align";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ToolbarIconButton, ToolbarTextButton } from "./multi-select-toolbar-buttons";

/**
 * 多选对齐条（影策 selection-toolbar-tools 对照：一排图标直达 + 已选数禁用）。
 * 6 对齐 + 2 等距常驻图标（等距 <3 节点禁用）；行/列/网格收进「排布」下拉
 * （影策默认隐藏 arrange 四项，知影无 selection-toolbar prefs，下拉是同等收纳）。
 */
const ALIGN_ICONS: Array<{ mode: SelectionAlignMode; label: string; icon: LucideIcon; min?: number }> = [
  { mode: "left", label: "左对齐", icon: AlignHorizontalJustifyStart },
  { mode: "centerX", label: "水平居中", icon: AlignHorizontalJustifyCenter },
  { mode: "right", label: "右对齐", icon: AlignHorizontalJustifyEnd },
  { mode: "top", label: "顶对齐", icon: AlignVerticalJustifyStart },
  { mode: "centerY", label: "垂直居中", icon: AlignVerticalJustifyCenter },
  { mode: "bottom", label: "底对齐", icon: AlignVerticalJustifyEnd },
  { mode: "distributeX", label: "水平等距", icon: AlignHorizontalSpaceBetween, min: 3 },
  { mode: "distributeY", label: "垂直等距", icon: AlignVerticalSpaceBetween, min: 3 },
];

const ARRANGE_ITEMS: Array<{ mode: SelectionAlignMode; label: string; icon: LucideIcon }> = [
  { mode: "row", label: "排成一行", icon: AlignHorizontalSpaceAround },
  { mode: "column", label: "排成一列", icon: AlignVerticalSpaceAround },
  { mode: "grid", label: "网格排列", icon: Grid3X3 },
];

export function MultiSelectAlignStrip({ nodeIds }: { nodeIds: WorkflowNodeId[] }) {
  const align = (mode: SelectionAlignMode) => emitSelectionAlign(nodeIds, mode);
  return (
    <>
      <span aria-hidden="true" className="h-5 w-px shrink-0 bg-line-soft" data-align-divider />
      {ALIGN_ICONS.map(({ mode, label, icon: Icon, min }) => (
        <ToolbarIconButton
          key={mode}
          label={label}
          data-align-mode={mode}
          disabled={Boolean(min && nodeIds.length < min)}
          onClick={() => align(mode)}
        >
          <Icon className="size-3.5" />
        </ToolbarIconButton>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger render={<ToolbarTextButton />}>
          <Rows3 className="size-3.5" />排布
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="min-w-[148px]">
          {ARRANGE_ITEMS.map(({ mode, label, icon: Icon }) => (
            <DropdownMenuItem key={mode} onClick={() => align(mode)}>
              <Icon className="size-3.5" />{label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
