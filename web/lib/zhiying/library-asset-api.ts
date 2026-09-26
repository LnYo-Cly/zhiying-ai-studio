import { api } from "@/lib/auth/auth-client";
import {
  ASSET_LIBRARY_SCHEMA_VERSION,
  type AssetLibrary,
  type CharacterCard,
  type CharacterId,
  type CostumeId,
  type ReferenceImageAsset,
  type ReferenceImageId,
  type ReferenceImageRole,
  type SceneCard,
  type SceneId,
  type SourceKind,
} from "@/lib/zhiying/asset-model";

/**
 * 资产库后端契约：library_asset 行（AssetResponseDTO），见
 * backend AssetController `/api/v1/projects/{projectId}/assets`。
 * 富领域模型（CharacterCard/SceneCard…）序列化在 metadata JSONB；内容走 deliveryUrl。
 */
/** 后端 library_asset 行 DTO（AssetResponseDTO 的 FE 侧镜像）。 */
export type AssetDto = {
  assetId: string;
  type: string;
  name: string;
  tags?: string[];
  previewUri?: string | null;
  deliveryUrl?: string | null;
  metadata?: unknown;
  createdAt?: string;
  updatedAt?: string;
};
type AssetListDto = { assets?: AssetDto[] };

/** typed-ID 缺省值（角色卡某个视角未设时）。 */
const NO_REF = "ref_none" as ReferenceImageId;

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}
function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}
function strArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** 空资产库（projectId 绑定），用作初始/失败兜底。 */
export function emptyAssetLibrary(projectId: string): AssetLibrary {
  return {
    schemaVersion: ASSET_LIBRARY_SCHEMA_VERSION,
    projectId,
    updatedAt: "",
    referenceImages: [],
    characters: [],
    scenes: [],
    storyboardShots: [],
  };
}

/**
 * 拉取并装配项目资产库。前端 typed-ID 约定：
 *   character_<assetId> / scene_<assetId> / ref_<assetId>（首尾帧角色用 frame_<assetId>）。
 * 资产间引用（character.referenceImageIds 等）原样存于 metadata，映射时保留。
 */
export async function fetchProjectAssetLibrary(projectId: string): Promise<AssetLibrary> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/assets`);
  const list = (isRecord(value) ? value : {}) as AssetListDto;
  const assets = Array.isArray(list.assets) ? list.assets : [];

  const characters: CharacterCard[] = [];
  const scenes: SceneCard[] = [];
  const referenceImages: ReferenceImageAsset[] = [];

  for (const dto of assets) {
    if (!dto || typeof dto.assetId !== "string") continue;
    const meta = isRecord(dto.metadata) ? dto.metadata : {};
    if (dto.type === "character") characters.push(toCharacter(dto, meta));
    else if (dto.type === "scene") scenes.push(toScene(dto, meta));
    else if (dto.type === "reference_image") referenceImages.push(toReferenceImage(dto, meta));
  }

  return {
    schemaVersion: ASSET_LIBRARY_SCHEMA_VERSION,
    projectId,
    updatedAt: "",
    referenceImages,
    characters,
    scenes,
    storyboardShots: [],
  };
}

function refIds(meta: Record<string, unknown>) {
  const r = isRecord(meta.referenceImageIds) ? meta.referenceImageIds : {};
  return {
    front: str(r.front, NO_REF) as ReferenceImageId,
    side: str(r.side, NO_REF) as ReferenceImageId,
    back: str(r.back, NO_REF) as ReferenceImageId,
    expressions: strArray(r.expressions).map((x) => x as ReferenceImageId),
    poses: strArray(r.poses).map((x) => x as ReferenceImageId),
  };
}

function toCharacter(dto: AssetDto, m: Record<string, unknown>): CharacterCard {
  return {
    id: `character_${dto.assetId}` as CharacterId,
    kind: "character",
    name: str(dto.name) || str(m.name),
    oneLine: str(m.oneLine),
    visualIdentity: str(m.visualIdentity),
    personality: str(m.personality),
    relationships: strArray(m.relationships),
    referenceImageIds: refIds(m),
    costumeVariants: Array.isArray(m.costumeVariants) ? (m.costumeVariants as CharacterCard["costumeVariants"]) : [],
    activeCostumeId: str(m.activeCostumeId) as CostumeId,
    voice: isRecord(m.voice) ? (m.voice as unknown as CharacterCard["voice"]) : undefined,
    injectionNotes: str(m.injectionNotes),
    createdAt: str(dto.createdAt),
    updatedAt: str(dto.updatedAt, dto.createdAt),
  };
}

function toScene(dto: AssetDto, m: Record<string, unknown>): SceneCard {
  return {
    id: `scene_${dto.assetId}` as SceneId,
    kind: "scene",
    name: str(dto.name) || str(m.name),
    location: str(m.location),
    mood: str(m.mood),
    lighting: str(m.lighting),
    style: str(m.style),
    backgroundRefId: str(m.backgroundRefId, NO_REF) as ReferenceImageId,
    linkedCharacterIds: strArray(m.linkedCharacterIds).map((x) => x as CharacterId),
    spatialRules: strArray(m.spatialRules),
    injectionNotes: str(m.injectionNotes),
    createdAt: str(dto.createdAt),
    updatedAt: str(dto.updatedAt, dto.createdAt),
  };
}

function toReferenceImage(dto: AssetDto, m: Record<string, unknown>): ReferenceImageAsset {
  const role = str(m.role, "generic") as ReferenceImageRole;
  const useFrame = role === "first-frame" || role === "tail-frame";
  return {
    id: (useFrame ? `frame_${dto.assetId}` : `ref_${dto.assetId}`) as ReferenceImageId,
    kind: "reference-image",
    role,
    label: str(m.label) || str(dto.name),
    uri: str(m.uri) || str(dto.deliveryUrl) || str(dto.previewUri),
    source: str(m.source, "uploaded") as SourceKind,
    notes: str(m.notes),
    tags: strArray(dto.tags),
  };
}

export type CreatedAsset = { assetId: string; type: string; name: string; deliveryUrl?: string | null };

/** 创建项目资产（无文件）。type 对齐后端 ALLOWED_TYPES。 */
export async function createProjectAsset(
  projectId: string,
  input: { type: string; name: string; tags?: string[]; metadata?: Record<string, unknown> },
): Promise<CreatedAsset> {
  const value = await api<AssetDto>(`/api/v1/projects/${encodeURIComponent(projectId)}/assets`, {
    method: "POST",
    body: {
      type: input.type,
      name: input.name,
      tags: input.tags ?? [],
      status: "active",
      metadata: input.metadata ?? {},
    },
  });
  return { assetId: value.assetId, type: value.type, name: value.name, deliveryUrl: value.deliveryUrl };
}

/** PATCH 更新资产（name/tags/metadata 整体替换语义，见 UpdateAssetRequestDTO）。 */
export async function updateProjectAsset(
  projectId: string,
  assetId: string,
  input: { name?: string; tags?: string[]; status?: string; metadata?: Record<string, unknown> },
): Promise<void> {
  await api<AssetDto>(`/api/v1/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}`, {
    method: "PATCH",
    body: input,
  });
}

/** 按类型列项目资产（我的音色等场景；list 接口的 type 过滤透传）。 */
export async function listProjectAssets(projectId: string, type?: string): Promise<AssetDto[]> {
  const value = await api<unknown>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/assets${type ? `?type=${encodeURIComponent(type)}` : ""}`,
  );
  const list = (isRecord(value) ? value : {}) as AssetListDto;
  return Array.isArray(list.assets) ? list.assets : [];
}

/** multipart 上传资产文件；返回带 deliveryUrl 的文件摘要。 */
export async function uploadProjectAssetFile(
  projectId: string,
  assetId: string,
  file: Blob,
  fileName: string,
  kind = "original",
): Promise<{ fileId: string; deliveryUrl?: string | null }> {
  const form = new FormData();
  form.append("file", file, fileName);
  const value = await api<{ fileId?: string; deliveryUrl?: string | null }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}/files?kind=${encodeURIComponent(kind)}`,
    { method: "POST", formData: form },
  );
  return { fileId: String(value.fileId ?? ""), deliveryUrl: value.deliveryUrl };
}
