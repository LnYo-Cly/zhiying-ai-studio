import { api } from "@/lib/auth/auth-client";

/** 成片合成（FilmCompileCase）：按镜序把已生成的镜头视频合成一条 mp4。 */

export type FilmCompileTransition = "cut" | "dissolve";

export type FilmCompileShot = {
  assetId: string;
  transition: FilmCompileTransition;
  /** 实测秒数才送（估算不送，后端 ffmpeg 探测兜底） */
  durationSeconds?: number;
};

export type FilmCompileStatus = {
  taskId: string;
  projectId: string;
  status: "queued" | "running" | "succeeded" | "failed";
  errorCode?: string;
  errorMessage?: string;
  resultVideoUri?: string;
  /** 成片已登记为项目资产时的 id（优先走投递链下载）。 */
  resultAssetId?: string;
  createdAt: string;
  updatedAt: string;
};

export function submitFilmCompile(projectId: string, shots: FilmCompileShot[]) {
  return api<FilmCompileStatus>("/api/v1/film/compile", { method: "POST", body: { projectId, shots } });
}

export function getFilmCompileStatus(taskId: string) {
  return api<FilmCompileStatus>(`/api/v1/film/compile/${encodeURIComponent(taskId)}`);
}

/** 轮询直到 succeeded/failed；onUpdate 每次状态回调（用于进度 UI），返回终态。 */
export async function pollFilmCompile(
  taskId: string,
  onUpdate: (status: FilmCompileStatus) => void,
  intervalMs = 1500,
): Promise<FilmCompileStatus> {
  for (;;) {
    const status = await getFilmCompileStatus(taskId);
    onUpdate(status);
    if (status.status === "succeeded" || status.status === "failed") return status;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
