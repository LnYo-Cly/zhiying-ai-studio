"use client";

import { useEffect, useState } from "react";

import { useOptionalAuthUser } from "@/components/auth/require-auth";
import {
  DEFAULT_PROJECT_ACTION_POLICY,
  loadProjectMembers,
  roleOfUser,
  type ProjectActionPolicy,
  type ProjectRole,
} from "@/lib/zhiying/project-members-api";

/**
 * 协作 P0：当前用户在本项目中的角色（owner/editor/viewer）与 C3 项目动作策略。
 * 拉不到成员列表（离线/未登录/非成员）返回 null 角色 + 默认放行策略——按「未定态」处理，
 * 不降级为只读也不放行，由后端 403 兜底。
 */
export function useCollabRole(projectId: string | null): {
  role: ProjectRole | null;
  policy: ProjectActionPolicy;
  reload: () => void;
} {
  const user = useOptionalAuthUser();
  const [role, setRole] = useState<ProjectRole | null>(null);
  const [policy, setPolicy] = useState<ProjectActionPolicy>(DEFAULT_PROJECT_ACTION_POLICY);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!projectId) {
      setRole(null);
      setPolicy(DEFAULT_PROJECT_ACTION_POLICY);
      return;
    }
    loadProjectMembers(projectId)
      .then((list) => {
        if (cancelled) return;
        setRole(roleOfUser(list, user?.userId));
        setPolicy(list.policy);
      })
      .catch(() => {
        if (cancelled) return;
        setRole(null);
        setPolicy(DEFAULT_PROJECT_ACTION_POLICY);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, user?.userId, nonce]);

  return { role, policy, reload: () => setNonce((value) => value + 1) };
}
