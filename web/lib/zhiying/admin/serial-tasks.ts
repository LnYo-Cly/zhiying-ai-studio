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
  /** One-line story brief declared by the season plan (P3 entry B). */
  episodeBrief?: string | null;
  status: string;
  phase: string;
  shotCount?: number | null;
  progress: EpisodeProgress;
  verdictNote?: string | null;
  harnessStatus?: string | null;
  updatedAtEpochMs?: number | null;
  evidence?: Record<string, unknown> | null;
};

export type SerialSeason = {
  taskId: string;
  projectId: string;
  title?: string | null;
  /** Original one-sentence requirement, verbatim. */
  requirement?: string | null;
  plan?: string | null;
  episodeCount?: number | null;
};

export type SerialTasks = {
  projectId: string;
  /** Season task (requirement + plan); null when no season task exists yet. */
  season?: SerialSeason | null;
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

/**
 * 整季扇出：幂等建集（已存在的集保持原状态），返回刷新后的整季聚合。
 * `season` 只给入口 B（Agent 工具）用；admin 批量建集不传（无 brief 的集不能声明季计划）。
 */
export function fanOutSerialTasks(
  projectId: string,
  episodes: Array<{ index: number; title?: string; brief?: string }>,
  season?: { title?: string; requirement: string; plan?: string },
) {
  return api<SerialTasks>("/api/v1/admin/serial-tasks/fan-out", {
    method: "POST",
    body: { projectId, season: season ?? null, episodes },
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
