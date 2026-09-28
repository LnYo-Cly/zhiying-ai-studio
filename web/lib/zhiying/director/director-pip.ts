import { interpolateDirectorTransform } from "./director-scene";
import type { DirectorCamera, DirectorObject, DirectorShot, DirectorVec3 } from "./types";

/**
 * 相机 PIP 浮窗的纯函数面（updreame 对齐）：矩形几何、机位参数标签、名牌锚点。
 *
 * PIP 是纯视口状态：不进 DirectorScene、不产生 undo/history。本模块只做数学，
 * 不持有 three/DOM 对象——GL inset 由 DirectorPipRenderer 画，DOM 覆盖层按同一
 * 矩形公式镜像（CSS clamp 与这里逐字对应，改一处必须改另一处）。
 */

export const DIRECTOR_PIP_ASPECT = 16 / 9;
const DIRECTOR_PIP_MARGIN = 12;
const DIRECTOR_PIP_MIN_WIDTH = 200;
const DIRECTOR_PIP_MAX_WIDTH = 400;
const DIRECTOR_PIP_WIDTH_RATIO = 0.26;

export type DirectorPipRect = { x: number; y: number; width: number; height: number };

/**
 * 右上角 16:9 矩形（DOM 坐标系，y 向下）。宽度夹在 200~400 之间，
 * 小视口宁可贴边也不出界；视口小于最小宽度+双边距时返回 null（PIP 放不下）。
 */
export function resolveDirectorPipRect(viewportWidth: number, viewportHeight: number): DirectorPipRect | null {
    if (!Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight) || viewportWidth <= 0 || viewportHeight <= 0) return null;
    const width = Math.min(Math.max(viewportWidth * DIRECTOR_PIP_WIDTH_RATIO, DIRECTOR_PIP_MIN_WIDTH), DIRECTOR_PIP_MAX_WIDTH, viewportWidth - DIRECTOR_PIP_MARGIN * 2);
    const height = width / DIRECTOR_PIP_ASPECT;
    if (width < DIRECTOR_PIP_MIN_WIDTH || height > viewportHeight - DIRECTOR_PIP_MARGIN * 2) return null;
    return { x: viewportWidth - DIRECTOR_PIP_MARGIN - width, y: DIRECTOR_PIP_MARGIN, width, height };
}

/** 机位参数标签：两行——「镜头 · 摄影机」与「焦距 · 光圈 · 时长」。 */
export function resolveDirectorPipLabel(shot: DirectorShot | null, camera: DirectorCamera | null): { title: string; meta: string } {
    const title = [shot?.name, camera?.name].filter(Boolean).join(" · ") || "无机位";
    const meta = camera ? `${camera.focalLength}mm · f/${camera.aperture}` : "";
    return { title, meta: shot ? `${meta}${meta ? " · " : ""}${shot.duration}s` : meta };
}

/** 名牌锚点：只有人物（actor/character）才出名牌——道具机位不戴姓名牌。位置取 playhead 插值后的实时位姿，名牌跟随运镜路径。 */
export function resolveDirectorPipAnchorSources(objects: DirectorObject[], playhead = 0): Array<{ id: string; name: string; position: DirectorVec3 }> {
    return objects
        .filter((object) => object.visible && (object.kind === "actor" || object.primitive === "character"))
        .map((object) => {
            const transform = interpolateDirectorTransform(object.transform, object.keyframes, playhead);
            const scaleY = Number.isFinite(transform.scale[1]) ? Math.abs(transform.scale[1]) : 1;
            // 头顶偏移取占位人偶身高的缩放值：1.9m 头顶+0.15m 间隔，名牌不压头。
            const height = 2.05 * scaleY;
            return { id: object.id, name: object.name, position: [transform.position[0], transform.position[1] + height, transform.position[2]] };
        });
}

export type DirectorPipAnchor = { id: string; name: string; x: number; y: number };

/**
 * 把世界点投到 PIP 矩形内的 0..1 归一化坐标。投影由调用方注入（pipCamera.project），
 * 本函数只做剔除：相机背后（z>1）与矩形外的点不出锚点。
 */
export function resolveDirectorPipAnchors(sources: Array<{ id: string; name: string; position: DirectorVec3 }>, project: (position: DirectorVec3) => { x: number; y: number; z: number }): DirectorPipAnchor[] {
    const anchors: DirectorPipAnchor[] = [];
    for (const source of sources) {
        const ndc = project(source.position);
        if (![ndc.x, ndc.y, ndc.z].every(Number.isFinite) || ndc.z > 1) continue;
        const x = (ndc.x + 1) / 2;
        const y = (1 - ndc.y) / 2;
        if (x < -0.05 || x > 1.05 || y < -0.05 || y > 1.05) continue;
        anchors.push({ id: source.id, name: source.name, x, y });
    }
    return anchors;
}
