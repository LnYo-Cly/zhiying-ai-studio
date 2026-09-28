import { resolveDirectorPipLabel } from "@/lib/zhiying/director/director-pip";
import { releaseDirectorFocusAfterPointer } from "@/lib/zhiying/director/director-shortcuts";
import type { DirectorCamera, DirectorShot } from "@/lib/zhiying/director/types";

import { useDirectorWorkbenchStore } from "./workbench-store";

/**
 * PIP 浮窗的 DOM 覆盖层：矩形边框、机位参数标签、白边/名牌开关、关闭与名牌 chips。
 *
 * 矩形几何与 lib 的 resolveDirectorPipRect 逐字镜像（right:12 / width:clamp(200px,26%,400px)
 * / 16:9），GL inset 画在同一矩形内——改一处必须同步改另一处。
 * 名牌 chips 的坐标是 inset 归一化 0..1，直接按百分比落点，不需要知道像素矩形。
 */
export function DirectorPipOverlay({ shot, camera }: { shot: DirectorShot | null; camera: DirectorCamera | null }) {
    const pipOutlines = useDirectorWorkbenchStore((state) => state.pipOutlines);
    const pipNameplates = useDirectorWorkbenchStore((state) => state.pipNameplates);
    const pipAnchors = useDirectorWorkbenchStore((state) => state.pipAnchors);
    const setPip = useDirectorWorkbenchStore((state) => state.setPip);
    const setPipOutlines = useDirectorWorkbenchStore((state) => state.setPipOutlines);
    const setPipNameplates = useDirectorWorkbenchStore((state) => state.setPipNameplates);
    const label = resolveDirectorPipLabel(shot, camera);

    return (
        <div className="director-pip-frame" aria-label="机位监视器">
            <div className="director-pip-label">
                <span className="director-pip-label-title">{label.title}</span>
                {label.meta ? <span className="director-pip-label-meta">{label.meta}</span> : null}
            </div>
            {pipNameplates
                ? pipAnchors.map((anchor) => (
                    <span key={anchor.id} className="director-pip-nameplate" style={{ left: `${anchor.x * 100}%`, top: `${anchor.y * 100}%` }}>
                        {anchor.name}
                    </span>
                ))
                : null}
            <div className="director-pip-controls">
                <button
                    type="button"
                    aria-pressed={pipOutlines}
                    title="模型白边：PIP 内给网格勾白色轮廓"
                    className="director-pip-chip"
                    data-active={pipOutlines || undefined}
                    onClick={(event) => {
                        setPipOutlines(!pipOutlines);
                        releaseDirectorFocusAfterPointer(event);
                    }}
                >
                    白边
                </button>
                <button
                    type="button"
                    aria-pressed={pipNameplates}
                    title="人物名牌：PIP 内在演员头顶显示姓名"
                    className="director-pip-chip"
                    data-active={pipNameplates || undefined}
                    onClick={(event) => {
                        setPipNameplates(!pipNameplates);
                        releaseDirectorFocusAfterPointer(event);
                    }}
                >
                    名牌
                </button>
                <button
                    type="button"
                    aria-label="关闭机位监视器 (P)"
                    title="关闭机位监视器 (P)"
                    className="director-pip-chip director-pip-close"
                    onClick={(event) => {
                        setPip(false);
                        releaseDirectorFocusAfterPointer(event);
                    }}
                >
                    ×
                </button>
            </div>
        </div>
    );
}
