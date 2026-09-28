import { storageScope } from "@/lib/zhiying/local-storage-scope";

/**
 * 导演台宿主接缝：Beeftv 参照源里散在 services/stores 的宿主能力集中在这里。
 * 我们只接仓库真实存在的等价物；不存在的（桌面端更新钩子、远端本地同步队列）
 * 提供诚实降级而不是假装可用。
 */

/** 持久化 key 约定与上游一致：`{name}:user:{scope}`，scope 取自当前登录用户。 */
export function scopedStorageKey(name: string, scope: string = storageScope()): string {
    return `${name}:user:${scope}`;
}

export function directorUserScope(): string {
    return storageScope();
}

/** 导演台引导进度等小体积 UI 状态：作用域 localStorage 的异步包装。 */
export function localForageStorageForScope(scope: string) {
    const keyFor = (name: string) => scopedStorageKey(name, scope);
    return {
        getItem: (name: string) => {
            if (typeof window === "undefined") return null;
            try {
                return window.localStorage?.getItem(keyFor(name)) ?? null;
            } catch {
                return null;
            }
        },
        setItem: (name: string, value: string) => {
            if (typeof window === "undefined") return;
            try {
                window.localStorage?.setItem(keyFor(name), value);
            } catch {
                // 引导进度是辅助状态，存储不可用时不阻断。
            }
        },
        removeItem: (name: string) => {
            if (typeof window === "undefined") return;
            try {
                window.localStorage?.removeItem(keyFor(name));
            } catch {
                // 同上。
            }
        },
    };
}

export type DirectorDiagnosticEvent = {
    level: "info" | "warn" | "warning" | "error";
    category: string;
    code: string;
    message: string;
};

/**
 * 诊断出口：本仓没有统一客户端诊断管道，导演台事件先落 console.debug
 * （保持可检索的稳定 code，不带自由文本之外的敏感数据）。接遥测时只改这里。
 */
export function recordDiagnosticEvent(event: DirectorDiagnosticEvent): void {
    if (typeof process !== "undefined" && process.env.NODE_ENV !== "production") {
        console.debug(`[director] ${event.code}: ${event.message}`);
    }
}

/**
 * 媒体地址解析：本仓对象直接存后端 deliveryUrl（绝对地址）或本地 blob/data URL。
 * storageKey 形如 URL 时直接用，否则回退到显式 url；不做上游的本地资源重写。
 */
export async function resolveMediaUrl(storageKey?: string, fallback = ""): Promise<string> {
    if (storageKey && /^(https?:|blob:|data:|\/)/.test(storageKey)) return storageKey;
    return fallback || storageKey || "";
}

/** 桌面端关闭守卫（上游 Wails 桌面更新钩子）：Web 端无对应物，注册为空操作。 */
export function registerDesktopUpdatePreparation(_prepare: () => Promise<void>): () => void {
    return () => undefined;
}

/** 上游 local-workspace-sync 的语义等价物：我们的资产上传本就是同步走服务端，返回 true。 */
export function hasRemoteUserDataSyncSession(): boolean {
    return true;
}

export async function saveRemoteUserDataNow(): Promise<void> {
    // 资产上传在 uploadDirectorModelAsset 内已完成服务端落盘，无本地待同步队列。
}

export function localSavedRemotePendingMessage(message: string): string {
    return message;
}

/** 画布图片节点窄输入（上游 CanvasNodeData 的等价面）：只含立牌所需的字段。 */
export type DirectorImageNode = {
    id: string;
    title: string;
    content: string;
    storageKey?: string;
};

/** 画布上导演台节点卡片的窄输入：panel 只读这些字段，不绑定 WorkflowNode 全形。 */
export type DirectorNodeRef = {
    id: string;
    title: string;
    /** 节点卡标题优先于通用 title 展示。 */
    workflowTitle?: string;
    /** 指定展示的镜头 id；缺省取场景第一个镜头。 */
    directorShotId?: string;
    /** 指向画布上存有回写构图（data/blob URL）的节点 id。 */
    directorPreviewNodeId?: string;
};

/** 3D 模型资产窄形状（上游 ModelAsset 的等价面）。 */
export type DirectorModelAsset = {
    id: string;
    title: string;
    data: { url: string; storageKey?: string; bytes?: number; mimeType?: string; fileName?: string };
};

/** 工作台主题：跟随应用 token，不另建主题系统。 */
export const directorTheme = {
    canvas: { background: "var(--color-surface-canvas)" },
    node: { panel: "var(--color-surface-panel)", text: "var(--color-ink)" },
    toolbar: { panel: "var(--color-surface-panel)", border: "var(--color-line)" },
} as const;

export function useDirectorTheme() {
    return directorTheme;
}
