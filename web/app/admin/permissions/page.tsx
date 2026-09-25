"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, LoaderCircle, Shield } from "lucide-react";

import {
  listPermissions,
  listRolePermissions,
  replaceRolePermissions,
  type PermissionRow,
} from "@/lib/zhiying/admin/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminPageHeader } from "../_components/page-header";

const EDITABLE_ROLES = ["staff", "user"] as const;
type EditableRole = (typeof EDITABLE_ROLES)[number];

const ROLE_LABEL: Record<string, string> = {
  admin: "admin（管理员）",
  staff: "staff（运营）",
  user: "user（普通用户）",
};

const SKELETON_GROUPS = 2;
const SKELETON_ROWS = 4;

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; permissions: PermissionRow[] };

export default function AdminPermissionsPage() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [role, setRole] = useState<EditableRole>("staff");
  const [granted, setGranted] = useState<string[]>([]);
  const [loadingRole, setLoadingRole] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  const loadPermissions = useCallback(() => {
    setState({ status: "loading" });
    listPermissions()
      .then((permissions) => setState({ status: "ok", permissions }))
      .catch((err: unknown) =>
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "加载权限目录失败。",
        }),
      );
  }, []);

  const loadRole = useCallback((r: string) => {
    setLoadingRole(true);
    listRolePermissions(r)
      .then((codes) => setGranted(codes))
      .catch(() => setGranted([]))
      .finally(() => setLoadingRole(false));
  }, []);

  useEffect(() => {
    loadPermissions();
  }, [loadPermissions]);

  useEffect(() => {
    loadRole(role);
  }, [role, loadRole]);

  async function toggle(code: string) {
    const next = granted.includes(code)
      ? granted.filter((c) => c !== code)
      : [...granted, code];
    setGranted(next); // optimistic
    setToggling(code);
    setActionError("");
    try {
      await replaceRolePermissions(role, next);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "保存失败，请重试。");
      loadRole(role); // revert on failure
    } finally {
      setToggling(null);
    }
  }

  const grouped = useMemo(() => {
    if (state.status !== "ok") return [] as Array<{ module: string; items: PermissionRow[] }>;
    const map = new Map<string, PermissionRow[]>();
    for (const p of state.permissions) {
      const list = map.get(p.module) ?? [];
      list.push(p);
      map.set(p.module, list);
    }
    return [...map.entries()].map(([module, items]) => ({ module, items }));
  }, [state]);

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="权限"
        description="按角色分配细粒度权限。admin 拥有通配权限 *，自动拥有全部权限。"
      />

      {/* Role switcher */}
      <div className="mt-3 flex h-8 flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">编辑角色</span>
        {EDITABLE_ROLES.map((r) => (
          <Button
            key={r}
            variant={role === r ? "secondary" : "outline"}
            size="sm"
            onClick={() => setRole(r)}
          >
            {ROLE_LABEL[r]}
          </Button>
        ))}
        <Badge variant="outline" className="ml-1 gap-1 text-muted-foreground">
          <Shield className="size-3" />
          {ROLE_LABEL.admin} · 通配 *
        </Badge>
      </div>

      {actionError ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          {actionError}
        </div>
      ) : null}

      <div className="mt-3">
        {state.status === "loading" ? (
          <div className="space-y-3">
            {Array.from({ length: SKELETON_GROUPS }).map((_, gi) => (
              <div key={gi} className="overflow-hidden rounded-md border border-border/60">
                <div className="border-b border-border/60 bg-muted/40 px-3 py-1.5">
                  <Skeleton className="h-3 w-24" />
                </div>
                <div className="divide-y divide-border/50">
                  {Array.from({ length: SKELETON_ROWS }).map((__, ri) => (
                    <div key={ri} className="flex h-9 items-center gap-3 bg-background px-3">
                      <Skeleton className="size-3.5 rounded-sm" />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton className="h-3 w-40" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : state.status === "error" ? (
          <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            <div className="flex-1">{state.message}</div>
            <Button variant="outline" size="xs" onClick={loadPermissions}>
              重试
            </Button>
          </div>
        ) : state.permissions.length === 0 ? (
          <div className="rounded-md border border-border/60 py-10 text-center text-xs text-muted-foreground">
            暂无权限记录。
          </div>
        ) : (
          <div className="space-y-3">
            {grouped.map((group) => (
              <div key={group.module} className="overflow-hidden rounded-md border border-border/60">
                <div className="border-b border-border/60 bg-muted/40 px-3 py-1.5 text-[11px] font-medium uppercase tracking-widest text-muted-foreground/70">
                  {group.module}
                </div>
                <div className="divide-y divide-border/50">
                  {group.items.map((p) => {
                    const checked = granted.includes(p.code);
                    const disabled = loadingRole || toggling === p.code || p.code === "*";
                    return (
                      <label
                        key={p.code}
                        className={`flex min-h-9 cursor-pointer items-center gap-3 bg-background px-3 py-1.5 transition-colors ${disabled ? "opacity-60" : "hover:bg-muted/30"}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => toggle(p.code)}
                          className="size-3.5 accent-foreground"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[13px] font-medium text-foreground">{p.name}</span>
                            <code className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{p.code}</code>
                          </div>
                          {p.description ? (
                            <p className="truncate text-xs text-muted-foreground">{p.description}</p>
                          ) : null}
                        </div>
                        {toggling === p.code ? (
                          <LoaderCircle className="size-3.5 animate-spin text-muted-foreground" />
                        ) : null}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
