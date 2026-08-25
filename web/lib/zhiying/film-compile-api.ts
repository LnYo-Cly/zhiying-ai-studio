import { api } from "@/lib/auth/auth-client";

/** 成片合成（FilmCompileCase）：按镜序把已生成的镜头视频合成一条 mp4。 */

export type FilmCompileTransition = "cut" | "dissolve";

/** 成片画幅（后端规格化映射：16:9→1920x1080、9:16→1080x1920、1:1→1080x1080、4:3→1440x1080、3:4→1080x1440）。 */
export type FilmAspectRatio = "16:9" | "9:16" | "1:1" | "4:3" | "3:4";

export type FilmCompileShot = {
  assetId: string;
  transition: FilmCompileTransition;
  /** 实测秒数才送（估算不送，后端 ffmpeg 探测兜底） */
  durationSeconds?: number;
  /** 该镜配音资产 id（可空：无配音则用视频原声/静音） */
  audioAssetId?: string;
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

/** 成片级选项：画幅（缺省 16:9）与全片 BGM 资产（可空）。 */
export function submitFilmCompile(
  projectId: string,
  shots: FilmCompileShot[],
  options: { aspectRatio?: FilmAspectRatio; bgmAssetId?: string } = {},
) {
  return api<FilmCompileStatus>("/api/v1/film/compile", {
    method: "POST",
    body: { projectId, shots, aspectRatio: options.aspectRatio, bgmAssetId: options.bgmAssetId },
  });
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
