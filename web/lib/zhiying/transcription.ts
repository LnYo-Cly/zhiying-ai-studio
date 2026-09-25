import { api, type AuthError } from "@/lib/auth/auth-client";

/**
 * 转写 API v1 前端封装（契约：harness/standards/contracts/transcription-v1.md）。
 * - 端点：`/api/v1/assets/{assetId}/transcription`（POST 同步转写 / GET 读已存 / DELETE 清除）。
 * - 后端错误信封的 error.code 原样透传（AuthError.code），面板按码给友好文案。
 * - 段粒度 = 整句：供应商不返词级时间戳，词级编辑不在 v1 范围。
 */

export type TranscriptSegment = {
  id: string;
  /** 源媒体内秒，含小数 */
  start: number;
  end: number;
  text: string;
  /** 说话人标签（"1"/"SPEAKER_00"，可空） */
  speaker?: string;
};

export type Transcript = {
  assetId: string;
  /** 生成所用模型，供供应商漂移后追溯 */
  model: string;
  language: string;
  /** 媒体秒长 */
  duration: number;
  segments: TranscriptSegment[];
  createdAt: string;
  updatedAt: string;
};

/** 契约错误码全集（GET 404 = transcript_not_found 视为空态，不算失败）。 */
export type TranscriptionErrorCode =
  | "transcript_not_found"
  | "asset_not_transcribable"
  | "asr_provider_unavailable"
  | "asr_provider_rejected"
  | "provider_schema_invalid"
  | "entitlement_denied";

const ERROR_COPY: Record<TranscriptionErrorCode, string> = {
  transcript_not_found: "该资产还没有转写记录",
  asset_not_transcribable: "该资产类型不支持转写（仅视频/音频资产可转写）",
  asr_provider_unavailable: "转写服务暂时不可用，请稍后重试",
  asr_provider_rejected: "转写服务拒绝了本次请求",
  provider_schema_invalid: "转写服务返回了无法识别的结果格式",
  // entitlements-v1：transcription_enabled=false 时 POST 被拒（403）。
  entitlement_denied: "当前套餐未开放语音转写，升级套餐后可用",
};

/** 错误码 → 面板友好文案；asr_provider_rejected 附带供应商透传 message。 */
export function transcriptionErrorMessage(error: unknown): string {
  const err = error as AuthError | undefined;
  const code = err?.code as TranscriptionErrorCode | undefined;
  const base = (code && ERROR_COPY[code]) ?? "操作失败，请稍后重试";
  if (code === "asr_provider_rejected" && err?.message) return `${base}：${err.message}`;
  return base;
}

const path = (assetId: string) => `/api/v1/assets/${encodeURIComponent(assetId)}/transcription`;

function isSegment(value: unknown): value is TranscriptSegment {
  if (!value || typeof value !== "object") return false;
  const s = value as TranscriptSegment;
  return typeof s.id === "string" && typeof s.start === "number" && typeof s.end === "number" && typeof s.text === "string";
}

function toTranscript(value: unknown): Transcript {
  const t = value as Transcript | null;
  if (!t || typeof t !== "object" || !Array.isArray(t.segments) || !t.segments.every(isSegment)) {
    const error = new Error("转写响应结构不完整") as AuthError;
    error.code = "provider_schema_invalid";
    throw error;
  }
  return t;
}

/** POST 同步转写（整份覆盖语义；服务端超时 120s，供应商拒绝/不可用按错误码抛出）。 */
export async function requestTranscription(assetId: string): Promise<Transcript> {
  return toTranscript(await api<unknown>(path(assetId), { method: "POST", body: {} }));
}

/** GET 已存转写；不存在时抛 code=transcript_not_found 的 AuthError。 */
export async function fetchTranscription(assetId: string): Promise<Transcript> {
  return toTranscript(await api<unknown>(path(assetId)));
}

/** DELETE 清除转写（重转前清理/资产清理联动用；接口幂等）。 */
export async function deleteTranscription(assetId: string): Promise<void> {
  await api<void>(path(assetId), { method: "DELETE" });
}

/** 段时间码 mm:ss.d（十分位四舍五入；60 分钟以上分钟数自然进位）。 */
export function formatSegmentTime(seconds: number): string {
  const tenths = Math.max(0, Math.round(seconds * 10));
  const mm = Math.floor(tenths / 600);
  const ss = Math.floor((tenths % 600) / 10);
  const d = tenths % 10;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}.${d}`;
}
