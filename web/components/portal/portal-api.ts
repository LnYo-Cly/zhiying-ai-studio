import { api, type AuthError } from "@/lib/auth/auth-client";
import type { CursorPage, PortalAction, PortalActionType, ShowcaseBanner, ShowcaseCategory, PublishWorkRequest, PublishWorkResponse, CreationSkill, PortalOverview, ShowcaseWorkCard, ShowcaseWorkType, RecentProject, PortalEntryCampaign, PortalEntryCampaignSlide } from "@/lib/zhiying/portal-experience";
export type { CursorPage, PortalAction, PortalActionType, PortalAnnouncement, PortalEntryCampaign, PortalEntryCampaignSlide, ShowcaseBanner, ShowcaseCategory, PublishWorkRequest, PublishWorkResponse, CreationSkill, PortalOverview, ShowcaseWorkCard, ShowcaseWorkType, ProcessVisibility, RecentProject } from "@/lib/zhiying/portal-experience";

export class PortalApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly retryable?: boolean,
  ) {
    super(message);
    this.name = "PortalApiError";
  }
}

/** 首页「最近项目」首屏条数，与后端 PortalCaseImpl.RECENT_PROJECT_LIMIT 对齐。 */
export const RECENT_PROJECT_PAGE_SIZE = 8;
/** 后端 recentProjects(limit) 的 MAX_LIMIT，点「查看更多」时一次取全。 */
export const RECENT_PROJECT_MAX_LIMIT = 50;

export async function fetchPortalOverview(signal?: AbortSignal) {
  return request("/summary", signal, parsePortalOverview);
}

/** 首页「查看更多」：复用已有的 /projects/recent 接口，上限沿用后端 MAX_LIMIT。 */
export async function fetchRecentProjects(limit = RECENT_PROJECT_MAX_LIMIT, signal?: AbortSignal) {
  return request(`/projects/recent?limit=${limit}`, signal, (value) => arrayValue(value).map(parseProject));
}

export async function fetchShowcaseWorks(
  input: { categoryId?: string; query?: string; cursor?: string; limit?: number },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (input.categoryId) params.set("categoryId", input.categoryId);
  if (input.query) params.set("query", input.query);
  if (input.cursor) params.set("cursor", input.cursor);
  params.set("limit", String(input.limit ?? 20));
  return request(`/works?${params.toString()}`, signal, (value) => parseCursorPage(value, parseWork));
}

export async function publishWork(input: PublishWorkRequest) {
  return request("/publish", undefined, parsePublishResponse, {
    method: "POST",
    body: input,
  });
}

export function createClientRequestId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `portal-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const publicIdPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const allowedExternalOrigins = new Set(
  (process.env.NEXT_PUBLIC_PORTAL_EXTERNAL_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim().replace(/\/$/u, ""))
    .filter(Boolean),
);

/** Reject unconfigured navigation instead of handing server content to the browser. */
export function isSafePortalAction(action: PortalAction) {
  if (!action || typeof action.ref !== "string" || !action.ref.trim()) return false;
  if (action.type === "skill" || action.type === "project") return publicIdPattern.test(action.ref);
  if (action.type === "route") {
    if (["/", "/canvas", "/login"].includes(action.ref)) return true;
    // 官方示例流程：仅放行本站 /canvas?flow=image-assets:<preset> 形态。
    try {
      const url = new URL(action.ref, "https://portal.local");
      if (url.pathname !== "/canvas") return false;
      const flow = url.searchParams.get("flow");
      if (!flow || !/^image-assets:[a-z0-9-]+$/i.test(flow)) return false;
      return url.searchParams.size === 1;
    } catch {
      return false;
    }
  }
  if (action.type !== "external") return false;
  try {
    const url = new URL(action.ref);
    return url.protocol === "https:" && allowedExternalOrigins.has(url.origin);
  } catch {
    return false;
  }
}

async function request<T>(
  path: string,
  signal: AbortSignal | undefined,
  parse: (value: unknown) => T,
  options: { method?: string; body?: unknown } = {},
) {
  let value: unknown;
  try {
    value = await api<unknown>(`/api/v1/portal${path}`, {
      ...options,
      signal,
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    const authError = error as AuthError;
    if (authError.status !== undefined || authError.code) {
      throw new PortalApiError(
        authError.message || `首页请求失败（HTTP ${authError.status}）。`,
        authError.status,
        authError.code,
        authError.retryable,
      );
    }
    throw new PortalApiError("首页服务暂时不可用，请稍后重试。", undefined, "NETWORK_ERROR", true);
  }
  return parse(value);
}

export function parsePortalOverview(value: unknown): PortalOverview {
  const record = requiredRecord(value, "首页响应格式无效。");
  if (record.schemaVersion !== "1") throw new PortalApiError("首页协议版本不受支持。", undefined, "SCHEMA_UNSUPPORTED");
  const auth = requiredRecord(record.auth, "首页登录状态格式无效。");
  const composer = requiredRecord(record.composer, "首页 Composer 配置格式无效。");
  const summary = {
    schemaVersion: "1" as const,
    auth: { authenticated: Boolean(auth.authenticated), loginRequired: Boolean(auth.loginRequired) },
    announcement: parseAnnouncement(record.announcement),
    entryCampaign: parseEntryCampaign(record.entryCampaign),
    banners: arrayValue(record.banners).map(parseBanner).filter((item) => item.enabled).sort((a, b) => a.sortOrder - b.sortOrder),
    skills: arrayValue(record.skills).map(parseSkill),
    categories: arrayValue(record.categories).map(parseCategory).sort((a, b) => a.sortOrder - b.sortOrder),
    recentProjects: arrayValue(record.recentProjects).map(parseProject),
    works: parseCursorPage(record.works, parseWork),
    composer: {
      enabled: Boolean(composer.enabled),
      placeholder: stringValue(composer.placeholder) || "说说你的创意，让知影在画布上把它展开…",
      maxLength: positiveInteger(composer.maxLength, 500),
    },
  };
  return summary;
}

function parseEntryCampaign(value: unknown): PortalEntryCampaign | undefined {
  if (value == null) return undefined;
  const record = requiredRecord(value, "首页活动格式无效。");
  return {
    id: requiredString(record.id, "首页活动缺少 id。"),
    title: requiredString(record.title, "首页活动缺少 title。"),
    description: optionalString(record.description),
    slides: arrayValue(record.slides).map(parseEntryCampaignSlide).sort((a, b) => a.sortOrder - b.sortOrder),
    dismissible: Boolean(record.dismissible),
    expiresAt: optionalString(record.expiresAt),
  };
}

function parseEntryCampaignSlide(value: unknown): PortalEntryCampaignSlide {
  const record = requiredRecord(value, "首页活动内容格式无效。");
  return {
    id: requiredString(record.id, "首页活动内容缺少 id。"),
    title: requiredString(record.title, "首页活动内容缺少 title。"),
    description: optionalString(record.description),
    imageAssetId: optionalString(record.imageAssetId),
    videoAssetId: optionalString(record.videoAssetId),
    deliveryUrl: optionalString(record.deliveryUrl),
    action: parseAction(record.action),
    sortOrder: numberValue(record.sortOrder),
  };
}

function parseAnnouncement(value: unknown) {
  if (value == null) return undefined;
  const record = requiredRecord(value, "首页公告格式无效。");
  return {
    id: requiredString(record.id, "首页公告缺少 id。"),
    label: requiredString(record.label, "首页公告缺少 label。"),
    body: requiredString(record.body, "首页公告缺少 body。"),
    action: parseAction(record.action),
    expiresAt: optionalString(record.expiresAt),
    dismissible: Boolean(record.dismissible),
  };
}

function parseBanner(value: unknown): ShowcaseBanner {
  const record = requiredRecord(value, "首页 Banner 格式无效。");
  return {
    id: requiredString(record.id, "首页 Banner 缺少 id。"),
    title: requiredString(record.title, "首页 Banner 缺少 title。"),
    imageAssetId: requiredString(record.imageAssetId, "首页 Banner 缺少 imageAssetId。"),
    videoAssetId: optionalString(record.videoAssetId),
    deliveryUrl: optionalString(record.deliveryUrl),
    action: parseAction(record.action),
    sortOrder: numberValue(record.sortOrder),
    enabled: record.enabled !== false,
  };
}

function parseSkill(value: unknown): CreationSkill {
  const record = requiredRecord(value, "首页 Skill 格式无效。");
  return {
    id: requiredString(record.id, "首页 Skill 缺少 id。"),
    name: requiredString(record.name, "首页 Skill 缺少 name。"),
    iconAssetId: optionalString(record.iconAssetId),
    deliveryUrl: optionalString(record.deliveryUrl),
    description: optionalString(record.description),
    category: optionalString(record.category),
    priceCredits: typeof record.priceCredits === "number" ? record.priceCredits : undefined,
    available: record.available !== false,
  };
}

function parseCategory(value: unknown): ShowcaseCategory {
  const record = requiredRecord(value, "首页分类格式无效。");
  return { id: requiredString(record.id, "首页分类缺少 id。"), label: requiredString(record.label, "首页分类缺少 label。"), sortOrder: numberValue(record.sortOrder) };
}

function parseWork(value: unknown): ShowcaseWorkCard {
  const record = requiredRecord(value, "首页作品格式无效。");
  const workType = requiredString(record.workType, "首页作品缺少 workType。");
  if (!["canvas", "short-film", "animation", "advertising", "other"].includes(workType)) throw new PortalApiError("首页作品类型无效。", undefined, "INVALID_WORK_TYPE");
  return {
    id: requiredString(record.id, "首页作品缺少 id。"),
    projectId: optionalString(record.projectId),
    title: requiredString(record.title, "首页作品缺少 title。"),
    coverAssetId: optionalString(record.coverAssetId),
    deliveryUrl: optionalString(record.deliveryUrl),
    workType: workType as ShowcaseWorkType,
    authorDisplayName: requiredString(record.authorDisplayName, "首页作品缺少 authorDisplayName。"),
    authorAvatarAssetId: optionalString(record.authorAvatarAssetId),
    metrics: parseMetrics(record.metrics),
    processAvailable: Boolean(record.processAvailable),
    publishedAt: optionalString(record.publishedAt),
  };
}

function parseProject(value: unknown): RecentProject {
  const record = requiredRecord(value, "最近项目格式无效。");
  const status = requiredString(record.status, "最近项目缺少 status。");
  if (!["draft", "active", "archived"].includes(status)) throw new PortalApiError("最近项目状态无效。", undefined, "INVALID_PROJECT_STATUS");
  return {
    id: requiredString(record.id, "最近项目缺少 id。"),
    name: requiredString(record.name, "最近项目缺少 name。"),
    coverAssetId: optionalString(record.coverAssetId),
    coverUrl: optionalString(record.coverUrl),
    deliveryUrl: optionalString(record.deliveryUrl),
    modelLabel: optionalString(record.modelLabel),
    updatedAt: requiredString(record.updatedAt, "最近项目缺少 updatedAt。"),
    status: status as RecentProject["status"],
  };
}

function parseAction(value: unknown) {
  if (value == null) return undefined;
  const record = requiredRecord(value, "首页动作格式无效。");
  const type = requiredString(record.type, "首页动作缺少 type。");
  if (!["route", "project", "skill", "external"].includes(type)) throw new PortalApiError("首页动作类型无效。", undefined, "INVALID_ACTION");
  return { type: type as PortalActionType, ref: requiredString(record.ref, "首页动作缺少 ref。") };
}

function parseMetrics(value: unknown) {
  const record = isRecord(value) ? value : {};
  return {
    views: optionalNumber(record.views),
    likes: optionalNumber(record.likes),
    processCount: optionalNumber(record.processCount),
  };
}

function parseCursorPage<T>(value: unknown, parseItem: (item: unknown) => T): CursorPage<T> {
  const record = requiredRecord(value, "首页分页格式无效。");
  return { items: arrayValue(record.items).map(parseItem), nextCursor: optionalString(record.nextCursor), hasMore: Boolean(record.hasMore) };
}

function parsePublishResponse(value: unknown): PublishWorkResponse {
  const record = requiredRecord(value, "发布响应格式无效。");
  const status = requiredString(record.status, "发布响应缺少 status。");
  if (!["queued", "reviewing", "published", "rejected"].includes(status)) throw new PortalApiError("发布状态无效。", undefined, "INVALID_PUBLISH_STATUS");
  const error = isRecord(record.error) ? { code: requiredString(record.error.code, "发布错误缺少 code。"), message: requiredString(record.error.message, "发布错误缺少 message。") } : undefined;
  return { publicationId: requiredString(record.publicationId, "发布响应缺少 publicationId。"), status: status as PublishWorkResponse["status"], workId: optionalString(record.workId), error };
}

function requiredRecord(value: unknown, message: string): Record<string, unknown> {
  if (!isRecord(value)) throw new PortalApiError(message, undefined, "INVALID_RESPONSE");
  return value;
}

function requiredString(value: unknown, message: string) {
  const result = stringValue(value);
  if (!result) throw new PortalApiError(message, undefined, "INVALID_RESPONSE");
  return result;
}

function optionalString(value: unknown) {
  const result = stringValue(value);
  return result || undefined;
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function numberValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function optionalNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function positiveInteger(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : fallback;
}

function arrayValue(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function isRecord(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}
