"use client";

import { useRouter } from "next/navigation";
import { CornerDownLeft } from "lucide-react";

import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { ADMIN_ACTIONS, ADMIN_NAV_GROUPS } from "./admin-nav";

export function AdminCommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();

  function go(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="管理台命令面板"
      description="跳转区块或执行高频操作"
      className="sm:max-w-md"
    >
      <Command>
        <CommandInput placeholder="搜索区块或操作…" />
        <CommandList>
          <CommandEmpty>无匹配项。</CommandEmpty>
          {ADMIN_NAV_GROUPS.map((group) => (
            <CommandGroup key={group.label} heading={group.label}>
              {group.items.map((item) => (
                <CommandItem
                  key={item.href}
                  value={item.label}
                  keywords={[item.href, item.href.replace("/admin/", "")]}
                  onSelect={() => go(item.href)}
                >
                  <item.icon className="size-3.5 text-muted-foreground" />
                  <span>{item.label}</span>
                  <CommandShortcut>g {item.key}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          <CommandGroup heading="操作">
            {ADMIN_ACTIONS.map((action) => (
              <CommandItem
                key={action.label}
                value={action.label}
                keywords={[action.href]}
                onSelect={() => go(action.href)}
              >
                <CornerDownLeft className="size-3.5 text-muted-foreground" />
                <span>{action.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
      <div className="flex items-center gap-3 border-t border-border/60 px-3 py-2 text-[11px] text-muted-foreground">
        <span>
          <kbd className="rounded border border-border/60 bg-muted/40 px-1">g</kbd>+字母 跳区块
        </span>
        <span className="truncate">如 g p → Provider · g u → 用户 · g t → 生成任务</span>
      </div>
    </CommandDialog>
  );
}
