import { useState, type ReactNode } from "react";
import { Box, Camera, Clapperboard, Lightbulb, Move3d } from "lucide-react";

import { gateDirectorPreviewFailure, resolveDirectorActiveShot, resolveDirectorPreviewSource, type DirectorNodeContentReader } from "@/lib/zhiying/director/director-preview";
import { directorTheme, type DirectorNodeRef } from "@/lib/zhiying/director/host-ports";
import type { DirectorScene } from "@/lib/zhiying/director/types";

export function CanvasDirectorNodePanel({ node, scene, readNodeContent, onOpen }: { node: DirectorNodeRef; scene: DirectorScene | null; readNodeContent: DirectorNodeContentReader; onOpen: () => void }) {
    const theme = directorTheme;
    const shot = resolveDirectorActiveShot(scene, node.directorShotId);
    // 记录「失败的那个 URL」而非布尔量：同一个坏 URL 不再反复渲染，换成另一个 URL 时自动重试。
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const preview = gateDirectorPreviewFailure(
        resolveDirectorPreviewSource({ scene, shot, previewNodeId: node.directorPreviewNodeId, readNodeContent }),
        failedUrl,
    );

    return (
        <div className="flex h-full w-full cursor-move flex-col p-3" style={{ color: theme.node.text }}>
            <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-md" style={{ background: "var(--color-surface-hover)" }}><Clapperboard className="size-3.5" /></span>
                    <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">{node.workflowTitle || node.title}</div>
                        <div className="truncate text-[11px]" style={{ color: "var(--color-ink-muted)" }}>{shot?.name || "未设置镜头"}</div>
                    </div>
                </div>
                <span className="shrink-0 rounded-full bg-surface-hover px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft">3D</span>
            </div>

            <button
                type="button"
                data-canvas-no-zoom
                className="group relative min-h-0 flex-1 cursor-pointer overflow-hidden rounded-lg border text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canvas-emphasis"
                style={{ background: "var(--color-surface-canvas)", borderColor: "var(--color-line)" }}
                title="打开 3D 导演台"
                onMouseDown={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => { event.stopPropagation(); onOpen(); }}
            >
                {preview.kind === "image"
                    ? <img src={preview.url} alt={`${node.workflowTitle || node.title} 已回写的导演台构图`} className="h-full w-full object-contain" draggable={false} onError={() => setFailedUrl(preview.url)} />
                    : <DirectorPreviewState kind={preview.kind} />}
                <span className="absolute inset-x-0 bottom-0 flex h-10 items-center justify-center gap-1.5 text-xs font-semibold opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" style={{ background: "color-mix(in srgb, var(--color-surface-panel) 87%, transparent)", color: theme.node.text }}><Move3d className="size-3.5" />进入导演台</span>
            </button>

            <div className="mt-2 grid grid-cols-3 gap-1 text-[11px]" style={{ color: "var(--color-ink-muted)" }}>
                <Stat icon={<Box className="size-3" />} value={scene?.objects.length || 0} label="对象" />
                <Stat icon={<Camera className="size-3" />} value={scene?.cameras.length || 0} label="机位" />
                <Stat icon={<Lightbulb className="size-3" />} value={scene?.lights.length || 0} label="灯光" />
            </div>
        </div>
    );
}

/**
 * 诚实空态/准备态：不绘制地面、地平线、机位或任何伪 3D 物体。
 * 颜色全部走画布 token；层级靠字号/字重区分，不靠降低对比度。
 */
function DirectorPreviewState({ kind }: { kind: "loading" | "empty" }) {
    const loading = kind === "loading";
    return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-3 pb-10 text-center">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-line-soft/70 bg-surface-hover/40">
                <Clapperboard className="size-4" style={{ color: "var(--color-ink-muted)" }} aria-hidden />
            </span>
            <span className="max-w-full truncate text-[11px] font-semibold" style={{ color: "var(--color-ink)" }}>{loading ? "正在准备场景" : "尚未生成预览"}</span>
            <span className="max-w-full text-[11px] leading-4" style={{ color: "var(--color-ink-muted)" }}>{loading ? "场景数据加载完成后显示" : "进入导演台并回写构图后显示"}</span>
        </div>
    );
}

function Stat({ icon, value, label }: { icon: ReactNode; value: number; label: string }) {
    return <span className="inline-flex min-w-0 items-center justify-center gap-1 rounded-md py-1" title={`${value} 个${label}`}>{icon}<b>{value}</b>{label}</span>;
}
