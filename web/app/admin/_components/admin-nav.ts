import {
  Activity,
  BarChart3,
  Boxes,
  Clapperboard,
  ClipboardList,
  CreditCard,
  FileCheck2,
  FileSearch,
  Gauge,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LibraryBig,
  Megaphone,
  Route,
  ScrollText,
  Server,
  Settings2,
  Shield,
  Sparkles,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type AdminNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** `g` + key 快捷跳转 */
  key: string;
};

export type AdminNavGroup = {
  label: string;
  items: AdminNavItem[];
};

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    label: "概览",
    items: [{ href: "/admin", label: "概览", icon: LayoutDashboard, key: "o" }],
  },
  {
    label: "资源治理",
    items: [
      { href: "/admin/providers", label: "Provider", icon: Server, key: "p" },
      { href: "/admin/models", label: "可用模型", icon: Boxes, key: "m" },
      { href: "/admin/skills", label: "Skills", icon: Sparkles, key: "s" },
      { href: "/admin/plans", label: "订阅套餐", icon: CreditCard, key: "n" },
      { href: "/admin/recharge", label: "充值/订单", icon: Wallet, key: "r" },
    ],
  },
  {
    label: "用户与权限",
    items: [
      { href: "/admin/users", label: "用户", icon: Users, key: "u" },
      { href: "/admin/permissions", label: "权限", icon: Shield, key: "e" },
      { href: "/admin/sso", label: "企业 SSO", icon: KeyRound, key: "f" },
    ],
  },
  {
    label: "内容与门户",
    items: [
      { href: "/admin/catalog", label: "创作目录", icon: LayoutGrid, key: "d" },
      { href: "/admin/announcements", label: "公告", icon: Megaphone, key: "a" },
      { href: "/admin/publications", label: "发布审核", icon: FileCheck2, key: "b" },
    ],
  },
  {
    label: "运行与观测",
    items: [
      { href: "/admin/generation-tasks", label: "生成任务", icon: Clapperboard, key: "t" },
      { href: "/admin/serial-tasks", label: "整季任务", icon: LibraryBig, key: "j" },
      { href: "/admin/composer-submissions", label: "Composer 提交", icon: ClipboardList, key: "k" },
      { href: "/admin/agent-evidence", label: "执行证据", icon: FileSearch, key: "i" },
      { href: "/admin/agent-traces", label: "Agent Trace", icon: Route, key: "g" },
      { href: "/admin/usage", label: "用量监控", icon: BarChart3, key: "v" },
      { href: "/admin/requests", label: "请求日志", icon: Activity, key: "q" },
      { href: "/admin/logs", label: "审计日志", icon: ScrollText, key: "l" },
      { href: "/admin/system", label: "系统监控", icon: Gauge, key: "y" },
    ],
  },
  {
    label: "系统",
    items: [{ href: "/admin/config", label: "功能开关", icon: Settings2, key: "c" }],
  },
];

export const ADMIN_NAV_ITEMS: AdminNavItem[] = ADMIN_NAV_GROUPS.flatMap((group) => [
  ...group.items,
]);

/** 命令面板高频操作：跳转对应区块页（创建动作在各页页头）。 */
export const ADMIN_ACTIONS: Array<{ label: string; href: string }> = [
  { label: "新增 Provider", href: "/admin/providers" },
  { label: "新建套餐", href: "/admin/plans" },
  { label: "新建 Skill", href: "/admin/skills" },
  { label: "发布公告", href: "/admin/announcements" },
  { label: "补充值", href: "/admin/recharge" },
];
