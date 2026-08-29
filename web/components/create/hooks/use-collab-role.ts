"use client";

import { useEffect, useState } from "react";

import { useOptionalAuthUser } from "@/components/auth/require-auth";
import { loadProjectMembers, roleOfUser, type ProjectRole } from "@/lib/zhiying/project-members-api";

/**
 * 协作 P0：当前用户在本项目中的角色（owner/editor/viewer）。
 * 拉不到成员列表（离线/未登录/非成员）返回 null——按「未定态」处理，
 * 不降级为只读也不放行，由后端 403 兜底。
 */
export function useCollabRole(projectId: string | null): { role: ProjectRole | null; reload: () => void } {
  const user = useOptionalAuthUser();
  const [role, setRole] = useState<ProjectRole | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!projectId) {
      setRole(null);
      return;
    }
    loadProjectMembers(projectId)
      .then((list) => {
        if (!cancelled) setRole(roleOfUser(list, user?.userId));
      })
      .catch(() => {
        if (!cancelled) setRole(null);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, user?.userId, nonce]);

  return { role, reload: () => setNonce((value) => value + 1) };
}
