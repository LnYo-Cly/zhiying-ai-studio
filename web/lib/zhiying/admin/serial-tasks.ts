import { api } from "@/lib/auth/auth-client";

/* ── 整季/分集任务（Admin）── */
export type EpisodeProgress = {
  succeeded: number;
  failed: number;
  open: number;
  total: number;
};

export type EpisodeTask = {
  taskId: string;
  projectId: string;
  episodeIndex: number;
  episodeTitle?: string | null;
  status: string;
  phase: string;
  shotCount?: number | null;
  progress: EpisodeProgress;
  verdictNote?: string | null;
  harnessStatus?: string | null;
  updatedAtEpochMs?: number | null;
  evidence?: Record<string, unknown> | null;
};

export type SerialTasks = {
  projectId: string;
  episodeCount: number;
  doneCount: number;
  episodes: EpisodeTask[];
};

export function listSerialTasks(projectId: string) {
  return api<SerialTasks>(`/api/v1/admin/serial-tasks?projectId=${encodeURIComponent(projectId)}`);
}

export function verdictEpisodeTask(episodeTaskId: string, approved: boolean, note?: string) {
  return api<EpisodeTask>(`/api/v1/admin/serial-tasks/episodes/${encodeURIComponent(episodeTaskId)}/verdict`, {
    method: "POST",
    body: { approved, note: note || null },
  });
}

/** 整季扇出：幂等建集（已存在的集保持原状态），返回刷新后的整季聚合。 */
export function fanOutSerialTasks(projectId: string, episodes: Array<{ index: number; title?: string }>) {
  return api<SerialTasks>("/api/v1/admin/serial-tasks/fan-out", {
    method: "POST",
    body: { projectId, episodes },
  });
}

/** 串行推进语义：最低的未完成集即当前集（done/cancelled 视为完成）。 */
export function currentEpisodeIndex(episodes: EpisodeTask[]): number | null {
  let current: number | null = null;
  for (const episode of episodes) {
    if (episode.status === "done" || episode.status === "cancelled") continue;
    if (current === null || episode.episodeIndex < current) current = episode.episodeIndex;
  }
  return current;
}
