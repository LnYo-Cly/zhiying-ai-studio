"use client";

// Agent 权限菜单（对齐影策参考截图）：只读 / 请求审批 / 自动执行 三行单选。
// 复用 ui/DropdownMenu 的 RadioGroup + RadioItem（自带选中指示器），不再自造勾选；
// 具体范围说明放 title（工具提示/无障碍文本），菜单保持紧凑，不放大段解释。
// 语义：只读=可分析/回答但不能改画布或发起生成；请求审批=写操作逐项确认（默认）；
// 自动=仅本会话既有授权的画布操作自动应用，生成扣费与删除仍单独确认。

import { LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import type { AgentPermissionMode } from "@/lib/zhiying/studio-agent/types";
import { PromptInputButton } from "@/components/ai-elements/prompt-input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const OPTIONS: Array<{ value: AgentPermissionMode; label: string; icon: typeof LockKeyhole; tone: string; hint: string }> = [
  {
    value: "read_only",
    label: "只读",
    icon: LockKeyhole,
    tone: "text-accent-info!",
    hint: "只读：可分析画布并回答，但不能修改画布/世界书/时间线，也不能发起生成或删除资产。",
  },
  {
    value: "request_approval",
    label: "请求审批",
    icon: ShieldCheck,
    tone: "text-accent-warning!",
    hint: "请求审批：画布操作逐项确认后应用；生成扣费与删除仍单独确认。",
  },
  {
    value: "auto",
    label: "自动执行",
    icon: Sparkles,
    tone: "text-accent-success!",
    hint: "自动执行：本会话内既有授权的画布操作自动应用；生成扣费与删除仍需单独确认。",
  },
];

export type AgentPermissionMenuProps = {
  mode: AgentPermissionMode;
  onChange: (mode: AgentPermissionMode) => void;
  disabled?: boolean;
};

export function AgentPermissionMenu({ mode, onChange, disabled }: AgentPermissionMenuProps) {
  const active = OPTIONS.find((option) => option.value === mode) ?? OPTIONS[1];
  const ActiveIcon = active.icon;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <PromptInputButton
            type="button"
            className={cn("size-11 sm:size-8", active.tone)}
            title={active.hint}
            aria-label={`权限：${active.label}`}
            disabled={disabled}
            data-permission-menu
          />
        }
      >
        <ActiveIcon className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-auto min-w-0 p-1" data-permission-menu-content>
        <DropdownMenuRadioGroup value={mode} onValueChange={(value) => onChange(value as AgentPermissionMode)}>
          {OPTIONS.map(({ value, label, icon: Icon, tone, hint }) => (
            <DropdownMenuRadioItem
              key={value}
              value={value}
              data-permission-option={value}
              title={hint}
              className="gap-2 py-2 pr-8 text-[13px] focus:text-inherit focus:**:text-inherit"
            >
              <Icon className={cn("size-4", tone)} />
              <span>{label}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
