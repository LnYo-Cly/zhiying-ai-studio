"use client";

import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";

import { getStoredUser } from "@/lib/auth/auth-client";
import { loadProjectMembers, type ProjectMember } from "@/lib/zhiying/project-members-api";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import {
  attachShotClaimPatchListener,
  dispatchShotClaimPatch,
  type ShotClaimPatch,
  type ShotClaimUser,
} from "@/lib/zhiying/shot-claim";

/** 本地夹具没有登录身份：认领落到默认操作者，故事板不是只读展板。 */
const LOCAL_OPERATOR: ShotClaimUser = { userId: "local-operator", displayName: "本地创作者" };

/**
 * C4 镜头认领宿主：拉项目成员（失败静默回退空数组）、挂全局认领写回通道，
 * 把当前用户/可指派成员/写回入口交给故事板与右键菜单共用。
 */
export function useShotClaimHost({ projectId, localFixture, readOnly, getWorkflow, setWorkflowSynced, pushCanvasSnapshot }: {
  projectId: string;
  localFixture: boolean;
  readOnly: boolean;
  getWorkflow: () => WorkflowDocument;
  setWorkflowSynced: (updater: SetStateAction<WorkflowDocument>) => void;
  pushCanvasSnapshot?: (label?: string) => void;
}): { currentUser: ShotClaimUser | null; members: readonly ProjectMember[]; patchShotClaim: (nodeId: WorkflowNodeId, patch: ShotClaimPatch) => void } {
  const [members, setMembers] = useState<readonly ProjectMember[]>([]);
  const stored = getStoredUser();
  const currentUser: ShotClaimUser | null = stored
    ? { userId: stored.userId, displayName: stored.displayName, email: stored.email }
    : localFixture ? LOCAL_OPERATOR : null;

  useEffect(() => {
    if (localFixture || !projectId) {
      setMembers([]);
      return;
    }
    let cancelled = false;
    loadProjectMembers(projectId)
      .then((list) => { if (!cancelled) setMembers(list.members); })
      .catch(() => { if (!cancelled) setMembers([]); });
    return () => { cancelled = true; };
  }, [projectId, localFixture]);

  // 写回通道只挂一次：回调经 ref 取最新闭包，避免工作流每次更新都重挂监听。
  const latest = useRef({ getWorkflow, setWorkflowSynced, pushCanvasSnapshot });
  useEffect(() => { latest.current = { getWorkflow, setWorkflowSynced, pushCanvasSnapshot }; });
  useEffect(() => {
    // 只读分享不写回：认领/指派是编辑动作，写边界在挂载处收口。
    if (readOnly) return;
    return attachShotClaimPatchListener({
      getWorkflow: () => latest.current.getWorkflow(),
      setWorkflow: (updater) => latest.current.setWorkflowSynced(updater),
      pushCanvasSnapshot: (label) => latest.current.pushCanvasSnapshot?.(label),
    });
  }, [readOnly]);

  const patchShotClaim = useCallback((nodeId: WorkflowNodeId, patch: ShotClaimPatch) => dispatchShotClaimPatch(nodeId, patch), []);

  return { currentUser, members, patchShotClaim };
}
