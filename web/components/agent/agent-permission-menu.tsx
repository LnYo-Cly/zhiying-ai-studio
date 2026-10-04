"use client";

// 权限盾钮菜单（对齐影策截图盾图标位）：只表达知影真实的画布操作批准范围。
// 「逐项确认 / 本会话自动应用画布操作」复用 opsAutoApprove 会话开关——
// 该开关只作用于 workspace_propose_ops 画布操作；生成消耗积分、资产删除
// 仍走各自的确认卡与「不再询问」偏好，不在此授权。切换的是偏好语义：
// 开启后本会话内（含当前待审批的）画布操作自动应用，关闭即恢复逐项确认。

import { Shield, ShieldCheck } from "lucide-react";
import { PromptInputButton } from "@/components/ai-elements/prompt-input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type AgentPermissionMenuProps = {
  /** opsAutoApprove：本会话画布操作自动应用开/关。 */
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  disabled?: boolean;
};

export function AgentPermissionMenu({ enabled, onChange, disabled }: AgentPermissionMenuProps) {
  const Icon = enabled ? ShieldCheck : Shield;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <PromptInputButton
            type="button"
            className={cn("size-11 sm:size-8", enabled && "text-ink")}
            tooltip="画布操作审批范围"
            aria-label="画布操作审批范围"
            disabled={disabled}
            data-permission-menu
          />
        }
      >
        <Icon className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-64" data-permission-menu-content>
        <DropdownMenuLabel>画布操作审批</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={enabled ? "session" : "ask"} onValueChange={(value) => onChange(value === "session")}>
          <DropdownMenuRadioItem value="ask" data-permission-option="ask">
            <span className="flex flex-col gap-0.5">
              <span>逐项确认</span>
              <span className="text-[11px] leading-4 text-muted-foreground">每个画布操作都需你确认后应用</span>
            </span>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="session" data-permission-option="session">
            <span className="flex flex-col gap-0.5">
              <span>本会话自动应用画布操作</span>
              <span className="text-[11px] leading-4 text-muted-foreground">本会话内画布操作自动应用，含当前待审批项</span>
            </span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <p className="px-1.5 py-1 text-[11px] leading-4 text-muted-foreground">
          仅作用于画布节点操作；生成扣积分与删除仍单独确认。
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
