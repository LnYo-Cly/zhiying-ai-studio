import type { PlanRow } from "@/lib/zhiying/billing/types";

export const ROLE_OPTIONS = ["user", "staff", "admin"] as const;
export const STATUS_OPTIONS = ["active", "disabled", "banned"] as const;

export const ROLE_VARIANT: Record<string, "secondary" | "outline"> = {
  admin: "secondary",
  staff: "outline",
  user: "outline",
};

const ROLE_LABEL: Record<string, string> = {
  admin: "管理员",
  staff: "员工",
  user: "用户",
};

const STATUS_LABEL: Record<string, string> = {
  active: "正常",
  pending_email: "待验证邮箱",
  disabled: "已停用",
  banned: "已封禁",
  locked: "已锁定",
};

export function roleLabel(role: string) {
  return ROLE_LABEL[role] ?? role;
}

export function statusLabel(status: string) {
  return STATUS_LABEL[status] ?? STATUS_LABEL[status.toLowerCase()] ?? status;
}

export function planLabel(plan: string | null | undefined, plans: PlanRow[]) {
  if (!plan) return "—";
  const hit = plans.find((p) => p.id === plan);
  if (hit?.name) return hit.name;
  if (plan === "free") return "免费版";
  return plan;
}

// ponytail: status is a free-form server string; map known shapes to monochrome badge variants.
export function statusVariant(status: string): "secondary" | "outline" | "destructive" {
  const s = status.toLowerCase();
  if (/(fail|error|banned|suspend|locked|disabled)/.test(s)) return "destructive";
  if (/(active|enabled|ok|paid|on|正常|启用)/.test(s)) return "secondary";
  return "outline";
}
