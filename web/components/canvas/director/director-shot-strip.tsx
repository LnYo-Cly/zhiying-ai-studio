import { releaseDirectorFocusAfterPointer } from "@/lib/zhiying/director/director-shortcuts";
import type { DirectorScene } from "@/lib/zhiying/director/types";

/**
 * 机位监视器栏（LibTV 语法层）：视口底部横排 shot chip，
 * 「镜头名 · CAM 名 · 焦距 · 时长」，点击切换活动镜头并回到镜头起点。
 * 纯 DOM 覆盖层，不抢视口指针（容器 pointer-events:none，chip 恢复）。
 */
export function DirectorShotStrip({ scene, onSelectShot }: { scene: DirectorScene; onSelectShot: (shotId: string) => void }) {
    if (!scene.shots.length) return null;
    return (
        <div className="director-shot-strip" role="tablist" aria-label="机位监视器">
            {scene.shots.map((shot) => {
                const camera = scene.cameras.find((item) => item.id === shot.cameraId);
                const active = scene.activeShotId === shot.id;
                return (
                    <button
                        key={shot.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className="director-shot-chip"
                        data-active={active || undefined}
                        title={`${shot.name} · ${camera?.name ?? "无机位"} · ${camera?.focalLength ?? "?"}mm · ${shot.duration}s`}
                        onClick={(event) => {
                            onSelectShot(shot.id);
                            releaseDirectorFocusAfterPointer(event);
                        }}
                    >
                        <span className="director-shot-chip-name">{shot.name}</span>
                        <span className="director-shot-chip-meta">{camera?.name ?? "—"} · {camera?.focalLength ?? "?"}mm</span>
                    </button>
                );
            })}
        </div>
    );
}
