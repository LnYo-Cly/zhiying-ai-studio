import { useMemo } from "react";
import { Crosshair, Video } from "lucide-react";

import type { DirectorScene } from "@/lib/zhiying/director/types";
import { useDirectorWorkbenchStore } from "./workbench-store";

/**
 * 掌镜 HUD（fork PilotHud 移植）：准星 + 状态条 + 悬停/锁定目标 + 轨迹点数 + 键位帮助。
 * 纯 DOM 覆盖层；pointer-events 只给「退出」按钮，其余穿透到 Canvas。
 */
export function DirectorPilotHud({ scene }: { scene: DirectorScene | null }) {
    const hoveredId = useDirectorWorkbenchStore((state) => state.pilotHoveredObjectId);
    const lockedId = useDirectorWorkbenchStore((state) => state.pilotLockedObjectId);
    const lockedPoint = useDirectorWorkbenchStore((state) => state.pilotLockedPoint);
    const waypointCount = useDirectorWorkbenchStore((state) => state.pilotWaypointCount);
    const setPiloting = useDirectorWorkbenchStore((state) => state.setPiloting);
    const objectNames = useMemo(() => new Map((scene?.objects ?? []).map((item) => [item.id, item.name])), [scene?.objects]);

    const hoveredName = hoveredId ? objectNames.get(hoveredId) ?? "未命名对象" : null;
    const lockedName = lockedId ? objectNames.get(lockedId) ?? "未命名对象" : lockedPoint ? "空间锚点" : null;

    return (
        <div className="pointer-events-none absolute inset-0 z-20 select-none" role="status" aria-label="掌镜模式">
            {/* 中心准星 */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-white/80">
                <Crosshair className="size-5" strokeWidth={1.5} />
            </div>

            {/* 顶部状态条 */}
            <div className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-black/55 px-3 py-1.5 text-[11px] font-medium text-white/85 backdrop-blur">
                <Video className="size-3.5 text-[var(--director-accent,#78a9ff)]" />
                <span>掌镜中</span>
                {lockedName ? <span className="rounded bg-white/12 px-1.5 py-0.5">锁定 {lockedName}</span> : hoveredName ? <span className="text-white/55">悬停 {hoveredName}</span> : <span className="text-white/45">自由飞行</span>}
                <span className="tabular-nums text-white/55">{waypointCount} 轨迹点</span>
            </div>

            {/* 底部键位帮助 */}
            <div className="absolute bottom-14 left-1/2 -translate-x-1/2 rounded-lg border border-white/10 bg-black/55 px-3 py-2 text-[11px] leading-5 text-white/65 backdrop-blur">
                <span className="text-white/85">WASD</span> 平移 · <span className="text-white/85">Q/E</span> 升降 · <span className="text-white/85">鼠标</span> 转向{lockedName ? "（环绕锁定目标）" : ""} · <span className="text-white/85">滚轮</span> 变焦 · <span className="text-white/85">F</span> 锁定/解锁 · <span className="text-white/85">Enter</span> 记录机位 · <span className="text-white/85">空格</span> 播放 · <span className="text-white/85">Esc</span> 退出
            </div>

            {/* 退出按钮（pointer-lock 下浏览器先吃 Esc 退锁，锁丢失即退出掌镜；此按钮是 DOM 侧兜底） */}
            <button
                type="button"
                className="pointer-events-auto absolute right-3 top-3 rounded-md border border-white/15 bg-black/60 px-2.5 py-1.5 text-[11px] font-medium text-white/85 backdrop-blur transition-colors hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
                onClick={() => setPiloting(false)}
            >
                退出掌镜
            </button>
        </div>
    );
}
