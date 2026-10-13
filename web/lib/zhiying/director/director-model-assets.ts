import { api } from "@/lib/auth/auth-client";
import { toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";
import type { DirectorModelAsset } from "./host-ports";

/**
 * 导演台 3D 模型资产：落在项目资产上，type=prop + tag "model"，
 * 与上游 localforage 资产库同语义、走服务端持久化。
 */
type AssetDto = {
    assetId: string;
    type: string;
    name: string;
    tags?: string[];
    deliveryUrl?: string | null;
    metadata?: unknown;
};

function isRecord(v: unknown): v is Record<string, unknown> {
    return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function toModelAsset(dto: AssetDto): DirectorModelAsset | null {
    const meta = isRecord(dto.metadata) ? dto.metadata : {};
    // 后端签发的是站内相对路径（/api/v1/...）；GLTFLoader 直接 fetch，必须经 /api/backend 代理，
    // 否则 404。与 canvas-media-persist 同一转换（该函数对绝对地址/blob 幂等）。
    const url = toBrowserAssetUrl((typeof meta.url === "string" && meta.url ? meta.url : dto.deliveryUrl || "").trim());
    if (!url) return null;
    return {
        id: dto.assetId,
        title: dto.name,
        data: {
            url,
            storageKey: dto.assetId,
            bytes: typeof meta.bytes === "number" ? meta.bytes : undefined,
            mimeType: typeof meta.mimeType === "string" ? meta.mimeType : undefined,
            fileName: typeof meta.fileName === "string" ? meta.fileName : undefined,
        },
    };
}

/** 列出项目内可用于导演台的 3D 模型资产。 */
export async function listDirectorModelAssets(projectId: string): Promise<DirectorModelAsset[]> {
    const value = await api<{ assets?: AssetDto[] }>(`/api/v1/projects/${encodeURIComponent(projectId)}/assets`);
    const assets = Array.isArray(value?.assets) ? value.assets : [];
    return assets
        .filter((dto) => dto.type === "prop" && Array.isArray(dto.tags) && dto.tags.includes("model"))
        .map(toModelAsset)
        .filter((item): item is DirectorModelAsset => item !== null);
}

/** 上传 glb/gltf 并入项目资产库，返回可直接进场景的模型资产。 */
export async function uploadDirectorModelAsset(projectId: string, file: File): Promise<DirectorModelAsset> {
    const title = file.name.replace(/\.(glb|gltf)$/i, "");
    const created = await createProjectAsset(projectId, {
        type: "prop",
        name: title.slice(0, 120),
        tags: ["director", "model"],
        metadata: { source: "director", mimeType: file.type || undefined, bytes: file.size, fileName: file.name },
    });
    const uploaded = await uploadProjectAssetFile(projectId, created.assetId, file, file.name);
    const url = toBrowserAssetUrl((uploaded.deliveryUrl || created.deliveryUrl || "").trim());
    if (!url) throw new Error("模型已上传但存储未返回可访问地址");
    return {
        id: created.assetId,
        title,
        data: { url, storageKey: created.assetId, bytes: file.size, mimeType: file.type || undefined, fileName: file.name },
    };
}
