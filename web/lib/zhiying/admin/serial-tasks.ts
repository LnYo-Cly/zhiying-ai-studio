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
