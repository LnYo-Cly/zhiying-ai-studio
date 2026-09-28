"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, LoaderCircle, Wallet } from "lucide-react";

import { grantCredits, listUsers, type UserSummaryRow } from "@/lib/zhiying/admin/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

/** 管理台人工补充值弹窗：直接写入积分账本（admin_grant）。 */
export function GrantCreditDialog({
  open,
  onOpenChange,
  onGranted,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onGranted?: () => void;
}) {
  const [selectedUser, setSelectedUser] = useState<UserSummaryRow | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("admin_recharge");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleGrant(e: FormEvent) {
    e.preventDefault();
    const credits = Number(amount);
    if (!selectedUser || !Number.isFinite(credits) || credits === 0) {
      setError("请选择用户并填写非零积分。");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await grantCredits(selectedUser.id, {
        amount: credits,
        note: note.trim() || "admin_recharge",
      });
      setSelectedUser(null);
      setAmount("");
      onGranted?.();
      onOpenChange(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "充值失败，请重试。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (submitting) return; // block close while submitting
        onOpenChange(v);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wallet className="size-4" />
            补充值
          </DialogTitle>
          <DialogDescription>直接写入积分账本（admin_grant）</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleGrant} className="space-y-3">
          <Field label="用户">
            <UserPicker selected={selectedUser} onSelect={setSelectedUser} />
          </Field>
          <Field label="积分（可负）">
            <Input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </Field>
          <Field label="备注">
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {error ? (
            <div className="flex items-start gap-2 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {error}
            </div>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <LoaderCircle className="animate-spin" /> : <Wallet />}
              确认
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-bold text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function userStatusVariant(status: string): "secondary" | "outline" {
  // ponytail: brand is monochrome — active/enabled reads as "on", everything else muted
  return status === "active" || status === "enabled" || status === "ok"
    ? "secondary"
    : "outline";
}

/** Email/displayName search -> pick a user row. Shows the selected user (not raw usr_ id). */
function UserPicker({
  selected,
  onSelect,
}: {
  selected: UserSummaryRow | null;
  onSelect: (u: UserSummaryRow | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState<UserSummaryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    const q = debounced.trim();
    if (!q) {
      setResults([]);
      setError("");
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    listUsers(q)
      .then((rows) => {
        if (!cancelled) setResults(rows.slice(0, 8));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "搜索失败");
        setResults([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-1.5">
        <div className="min-w-0">
          <div className="truncate text-xs text-foreground">{selected.email}</div>
          <div className="truncate text-[11px] text-muted-foreground">
            {selected.displayName || "—"} · {selected.role}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="shrink-0 text-xs text-muted-foreground hover:text-foreground"
        >
          重选
        </button>
      </div>
    );
  }

  const showPanel = open && debounced.trim().length > 0;

  return (
    <div ref={ref} className="relative">
      <Input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="输入邮箱或昵称搜索"
      />
      {showPanel ? (
        <div className="absolute z-50 mt-1 max-h-72 w-full overflow-auto rounded-md border border-border bg-popover shadow-lg">
          {loading ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">搜索中…</div>
          ) : error ? (
            <div className="px-3 py-2 text-xs text-destructive">{error}</div>
          ) : results.length === 0 ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">无匹配用户</div>
          ) : (
            results.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  onSelect(u);
                  setOpen(false);
                  setQuery("");
                }}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs text-foreground">{u.email}</div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {u.displayName || "—"} · {u.role}
                  </div>
                </div>
                <Badge variant={userStatusVariant(u.status)}>{u.status}</Badge>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
