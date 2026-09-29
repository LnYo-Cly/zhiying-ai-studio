"use client";

import { useCallback, useEffect, useState } from "react";
import { UserPlus, Users, X } from "lucide-react";
import { useOptionalAuthUser } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  addProjectMember,
  loadProjectMembers,
  removeProjectMember,
  roleOfUser,
  updateProjectMemberRole,
  type ProjectMember,
  type ProjectRole,
} from "@/lib/zhiying/project-members-api";
import { disableProjectShare, enableProjectShare } from "@/lib/zhiying/project-share-api";

/**
 * 协作 P0 成员菜单（画布顶栏）：成员列表 + 邀请（按已注册邮箱）+ 角色/移除。
 * 管理动作仅 owner 可见；viewer/editor 只读列表。我的角色经 onRoleResolved 回传装配层。
 */
export function CanvasMemberMenu({ projectId, onRoleResolved }: {
  projectId: string;
  onRoleResolved?: (role: ProjectRole | null) => void;
}) {
  const user = useOptionalAuthUser();
  const [members, setMembers] = useState<ProjectMember[] | null>(null);
  const [myRole, setMyRole] = useState<ProjectRole | null>(null);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"editor" | "viewer">("editor");
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(() => {
    loadProjectMembers(projectId)
      .then((list) => {
        setMembers(list.members);
        const role = roleOfUser(list, user?.userId);
        setMyRole(role);
        onRoleResolved?.(role);
      })
      .catch(() => {
        setMembers(null);
        setMyRole(null);
        onRoleResolved?.(null);
      });
  }, [projectId, user?.userId, onRoleResolved]);

  useEffect(() => { reload(); }, [reload]);

  const invite = async () => {
    const target = email.trim();
    if (!target) return;
    try {
      await addProjectMember(projectId, target, inviteRole);
      setEmail("");
      setNotice(`已添加 ${target}`);
      reload();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "添加失败");
    }
  };
  const changeRole = async (member: ProjectMember, role: "editor" | "viewer") => {
    try {
      await updateProjectMemberRole(projectId, member.userId, role);
      reload();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "角色更新失败");
    }
  };
  const kick = async (member: ProjectMember) => {
    try {
      await removeProjectMember(projectId, member.userId);
      reload();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "移除失败");
    }
  };

  const isOwner = myRole === "owner";
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="hidden h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink md:flex"
            aria-label="项目成员"
            title="项目成员"
          />
        }
      >
        <Users className="size-4" />
        {members ? <span className="tabular-nums">{members.length}</span> : null}
      </PopoverTrigger>
      <PopoverContent className="w-72 gap-2" align="end">
        <p className="px-1 text-[11px] font-bold text-ink-muted">项目成员（{myRole === "owner" ? "所有者" : myRole === "editor" ? "可编辑" : "只读"}）</p>
        {members === null ? (
          <p className="px-1 py-1.5 text-[11px] text-ink-floor">成员列表加载失败或无权查看</p>
        ) : (
          <ul className="max-h-56 overflow-y-auto" data-member-list>
            {members.map((member) => (
              <li key={member.userId} className="flex items-center gap-2 rounded px-1 py-1.5 hover:bg-surface-hover/50">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink/10 text-[10px] font-black text-ink">
                  {(member.displayName || member.email || "U").slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-ink">{member.displayName || member.email}</span>
                  <span className="block truncate text-[10px] text-ink-floor">{member.email}</span>
                </span>
                {member.role === "owner" ? (
                  <span className="shrink-0 text-[10px] font-bold text-accent-warning/80">所有者</span>
                ) : isOwner ? (
                  <span className="flex shrink-0 items-center gap-0.5">
                    <Button
                      type="button" size="sm" variant={member.role === "editor" ? "secondary" : "ghost"}
                      className="h-6 px-1.5 text-[10px]"
                      onClick={() => void changeRole(member, "editor")}
                    >编辑</Button>
                    <Button
                      type="button" size="sm" variant={member.role === "viewer" ? "secondary" : "ghost"}
                      className="h-6 px-1.5 text-[10px]"
                      onClick={() => void changeRole(member, "viewer")}
                    >只读</Button>
                    <Button type="button" size="sm" variant="ghost" className="size-6 p-0 text-ink-floor" aria-label={`移除 ${member.email}`} onClick={() => void kick(member)}>
                      <X className="size-3" />
                    </Button>
                  </span>
                ) : (
                  <span className="shrink-0 text-[10px] text-ink-floor">{member.role === "editor" ? "可编辑" : "只读"}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {isOwner ? (
          <div className="flex items-center gap-1 border-t border-line-soft pt-1">
            <button type="button" className="w-full rounded px-1 py-1 text-[10px] text-canvas-emphasis hover:bg-surface-hover" data-share-enable
              onClick={() => { void enableProjectShare(projectId).then((token) => { void navigator.clipboard.writeText(`${window.location.origin}/canvas?projectId=${projectId}&share=${token}`).catch(() => undefined); setNotice("分享链接已复制（持链者登录后自动成为只读成员）"); }).catch((e) => setNotice(e instanceof Error ? e.message : "分享开启失败")); }}>
              生成分享链接（只读）
            </button>
            <button type="button" className="w-full rounded px-1 py-1 text-[10px] text-ink-floor hover:text-accent-danger" data-share-disable
              onClick={() => { void disableProjectShare(projectId).then(() => setNotice("已关闭分享（链接作废，已加入的成员保留）")).catch(() => setNotice("关闭失败")); }}>
              关闭分享
            </button>
          </div>
        ) : null}
        {isOwner ? (
          <div className="flex items-center gap-1 border-t border-line-soft pt-2">
            <input
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") void invite(); }}
              placeholder="队友邮箱（需已注册）"
              aria-label="邀请成员邮箱"
              className="h-8 min-w-0 flex-1 rounded-md bg-surface-input px-2 text-xs text-ink outline-none placeholder:text-ink-floor focus-visible:ring-2 focus-visible:ring-line-strong"
              data-member-invite-email
            />
            <Button
              type="button" size="sm" variant={inviteRole === "viewer" ? "ghost" : "secondary"}
              className="h-8 px-2 text-[10px]" aria-label="邀请角色"
              onClick={() => setInviteRole(inviteRole === "editor" ? "viewer" : "editor")}
            >{inviteRole === "editor" ? "可编辑" : "只读"}</Button>
            <Button type="button" size="sm" className="h-8 gap-1 px-2 text-[10px]" disabled={!email.trim()} onClick={() => void invite()} data-member-invite-submit>
              <UserPlus className="size-3" /> 邀请
            </Button>
          </div>
        ) : null}
        {notice ? <p className="px-1 text-[10px] text-accent-info" data-member-notice>{notice}</p> : null}
      </PopoverContent>
    </Popover>
  );
}
