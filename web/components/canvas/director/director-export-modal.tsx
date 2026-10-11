import { FileJson, Image, LoaderCircle, Package, Video } from "lucide-react";
import { useState } from "react";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import type { DirectorRenderMode, DirectorShot } from "@/lib/zhiying/director/types";
import { DirectorSelect } from "./director-inspectors";

type ExportTab = "video" | "image" | "asset";

const TABS: Array<{ id: ExportTab; label: string }> = [
    { id: "video", label: "视频" },
    { id: "image", label: "图片" },
    { id: "asset", label: "3D 资产" },
];

const STILL_MODES: Array<{ value: DirectorRenderMode; label: string }> = [
    { value: "beauty", label: "实体" },
    { value: "clay", label: "白膜" },
    { value: "depth", label: "深度" },
    { value: "normal", label: "法线" },
];

/**
 * LibTV 语法层的导出弹层：视频/图片/3D资产三 tab。
 * 视频复用白膜录制（回写画布喂视频模型）；图片是当前帧 PNG；3D资产是 GLB/工程 JSON。
 */
export function DirectorExportModal({ open, recording, activeShot, onClose, onExportVideo, onExportStill, onExportGlb, onExportJson }: {
    open: boolean;
    recording: boolean;
    activeShot: DirectorShot | null;
    onClose: () => void;
    onExportVideo: () => void;
    onExportStill: (mode: DirectorRenderMode) => void;
    onExportGlb: () => void;
    onExportJson: () => void;
}) {
    const [tab, setTab] = useState<ExportTab>("video");
    const [stillMode, setStillMode] = useState<DirectorRenderMode>("beauty");

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
            <DialogContent className="w-[min(480px,calc(100%-2rem))] sm:max-w-[min(480px,calc(100%-2rem))]">
                <DialogHeader>
                    <DialogTitle>导出预演</DialogTitle>
                </DialogHeader>
                <div role="tablist" aria-label="导出类型" className="director-export-tabs">
                    {TABS.map((item) => (
                        <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className="director-export-tab" data-active={tab === item.id || undefined} onClick={() => setTab(item.id)}>
                            {item.label}
                        </button>
                    ))}
                </div>

                {tab === "video" ? (
                    <div className="director-export-panel">
                        <p className="director-export-hint">录制当前镜头白膜视频，完成后作为视频节点回写画布，可直接连线喂给视频生成模型。</p>
                        <button type="button" className="director-export-action" disabled={recording || !activeShot} onClick={onExportVideo}>
                            {recording ? <LoaderCircle className="size-4 animate-spin" /> : <Video className="size-4" />}
                            {recording ? "录制中…" : `导出白膜视频${activeShot ? `（${activeShot.name} · ${activeShot.duration}s）` : ""}`}
                        </button>
                    </div>
                ) : null}

                {tab === "image" ? (
                    <div className="director-export-panel">
                        <p className="director-export-hint">按所选渲染视图截取视口当前帧，下载 PNG 到本地。</p>
                        <div className="flex items-center gap-2">
                            <DirectorSelect value={stillMode} options={STILL_MODES} onChange={(value) => setStillMode(value as DirectorRenderMode)} />
                            <button type="button" className="director-export-action" onClick={() => onExportStill(stillMode)}>
                                <Image className="size-4" />导出当前帧
                            </button>
                        </div>
                    </div>
                ) : null}

                {tab === "asset" ? (
                    <div className="director-export-panel">
                        <p className="director-export-hint">3D 资产供外部工具继续加工；工程 JSON 记录完整场景（含镜头/关键帧），可回工作台继续编辑。</p>
                        <button type="button" className="director-export-action" onClick={onExportGlb}>
                            <Package className="size-4" />导出场景 GLB
                        </button>
                        <button type="button" className="director-export-action" onClick={onExportJson}>
                            <FileJson className="size-4" />导出项目 JSON
                        </button>
                    </div>
                ) : null}
            </DialogContent>
        </Dialog>
    );
}
