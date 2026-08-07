export const promptSeeds = [
  "雨夜天台短剧，角色回头，镜头缓慢推进",
  "赛博废土武侠，三镜连贯预告片",
  "广告导演风格，产品从水面升起",
  "漫剧女主三视图 + 首帧生成",
];

export const modelOptions = [
  { id: "auto", label: "自动" },
  { id: "seedance", label: "Seedance" },
  { id: "kling", label: "Kling" },
] as const;

export const ratioOptions = [
  { id: "9:16", label: "9:16" },
  { id: "16:9", label: "16:9" },
  { id: "1:1", label: "1:1" },
] as const;

export const durationOptions = [
  { id: "auto", label: "自动时长" },
  { id: "5", label: "约 5 秒" },
  { id: "10", label: "约 10 秒" },
] as const;

export type MenuKey = "model" | "ratio" | "duration" | null;

export function buildCanvasHref(input: { prompt: string; model: string; ratio: string; duration: string; projectId?: string; sessionId?: string }) {
  const query = new URLSearchParams();
  const trimmed = input.prompt.trim();
  if (trimmed) query.set("prompt", trimmed);
  if (input.projectId) query.set("projectId", input.projectId);
  if (input.sessionId) query.set("sessionId", input.sessionId);
  if (input.model && input.model !== "auto") query.set("model", input.model);
  if (input.ratio && input.ratio !== "9:16") query.set("ratio", input.ratio);
  if (input.duration && input.duration !== "auto") query.set("duration", input.duration);
  const queryString = query.toString();
  return queryString ? `/canvas?${queryString}` : "/canvas";
}
