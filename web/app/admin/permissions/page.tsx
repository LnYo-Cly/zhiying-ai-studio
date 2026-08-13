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
    <div className="p-6">
      <div>
        <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">
          权限管理
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">
          按角色分配细粒度权限。admin 拥有通配权限 <code className="text-foreground">*</code>
          ，自动拥有全部权限，无需单独分配。
        </p>
      </div>

      {/* Role switcher */}
      <div className="mt-4 flex items-center gap-2">
        <span className="text-[11px] font-bold text-muted-foreground">编辑角色</span>
        {EDITABLE_ROLES.map((r) => (
          <Button
            key={r}
            variant={role === r ? "secondary" : "outline"}
            size="xs"
            onClick={() => setRole(r)}
          >
            {ROLE_LABEL[r]}
          </Button>
        ))}
        <Badge variant="outline" className="ml-2 gap-1 py-1.5">
          <Shield className="size-3" />
          {ROLE_LABEL.admin} · 通配 *
        </Badge>
      </div>

      {actionError ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {actionError}
        </div>
      ) : null}

      <div className="mt-5">
        {state.status === "loading" ? (
          <div className="space-y-4">
            {Array.from({ length: SKELETON_GROUPS }).map((_, gi) => (
              <div key={gi} className="overflow-hidden rounded-lg border border-border">
                <div className="border-b border-border bg-card px-3 py-2">
                  <Skeleton className="h-3 w-24" />
                </div>
                <div className="divide-y divide-border">
                  {Array.from({ length: SKELETON_ROWS }).map((__, ri) => (
                    <div key={ri} className="flex items-center gap-3 bg-background px-3 py-2.5">
                      <Skeleton className="size-4 rounded-sm" />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton className="h-3 w-40" />
                        <Skeleton className="h-2.5 w-64" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : state.status === "error" ? (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div className="flex-1">{state.message}</div>
            <Button variant="destructive" size="xs" onClick={loadPermissions}>
              重试
            </Button>
          </div>
        ) : state.permissions.length === 0 ? (
          <div className="rounded-lg border border-border bg-card py-12 text-center text-xs text-muted-foreground">
            暂无权限记录。
          </div>
        ) : (
          <div className="space-y-4">
            {grouped.map((group) => (
              <div key={group.module} className="overflow-hidden rounded-lg border border-border">
                <div className="border-b border-border bg-card px-3 py-2 text-[11px] font-black text-foreground">
                  {group.module}
                </div>
                <div className="divide-y divide-border">
                  {group.items.map((p) => {
                    const checked = granted.includes(p.code);
                    const disabled = loadingRole || toggling === p.code || p.code === "*";
                    return (
                      <label
                        key={p.code}
                        className={`flex cursor-pointer items-center gap-3 bg-background px-3 py-2.5 ${disabled ? "opacity-60" : "hover:bg-popover"}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => toggle(p.code)}
                          className="size-4 accent-primary"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-bold text-foreground">{p.name}</span>
                            <code className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{p.code}</code>
                          </div>
                          {p.description ? (
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{p.description}</p>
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
