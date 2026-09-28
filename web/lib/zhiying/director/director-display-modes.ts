import { Mesh, Scene, type Color, type Material } from "three";

/**
 * 视口显示模式（实体 | 半透 | 全灰）——updream 预演台的物件可视化维度。
 *
 * 与 renderMode（beauty/clay/depth/normal/pose）正交：renderMode 决定「看什么诊断视图」，
 * displayMode 决定「实体物件本身怎么呈现」。depth/normal/pose 以场景覆写材质实现，
 * displayMode 在此之上叠加会双重覆写，因此宿主约定：诊断视图激活时 displayMode 不生效
 * （HUD 侧禁用 segmented）。
 *
 * 材质按实例记录原始属性：同一份材质可能被多个 mesh 共享，
 * 记录一次、恢复一次，绝不为每个 mesh 各自改同一个材质对象。
 */

export type DirectorDisplayMode = "solid" | "xray" | "gray";

export const DIRECTOR_DISPLAY_MODES: Array<{ mode: DirectorDisplayMode; label: string; hint: string }> = [
    { mode: "solid", label: "实体", hint: "按物件自身材质渲染" },
    { mode: "xray", label: "半透", hint: "物件半透明，便于看遮挡与站位关系" },
    { mode: "gray", label: "全灰", hint: "统一灰色材质，只读形体与光影" },
];

export const DIRECTOR_DEFAULT_DISPLAY_MODE: DirectorDisplayMode = "solid";

export function isDirectorDisplayMode(value: unknown): value is DirectorDisplayMode {
    return value === "solid" || value === "xray" || value === "gray";
}

const XRAY_OPACITY = 0.35;
const GRAY_COLOR = "#9aa3ab";

type MaterialSnapshot = {
    material: Material & { color?: Color; opacity: number; transparent: boolean; depthWrite: boolean };
    color: Color | null;
    opacity: number;
    transparent: boolean;
    depthWrite: boolean;
};

function eachUniqueMaterial(scene: Scene, visit: (material: MaterialSnapshot["material"]) => void) {
    const seen = new Set<string>();
    scene.traverse((child) => {
        const mesh = child as Mesh;
        if (!mesh.isMesh) return;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
            if (!material || seen.has(material.uuid)) continue;
            seen.add(material.uuid);
            visit(material as MaterialSnapshot["material"]);
        }
    });
}

/**
 * 应用显示模式并返回恢复函数。solid 为恒等（不触碰任何材质）。
 *
 * 跳过两类材质，否则切换本身会破坏渲染：
 * - 带 uniforms 的 ShaderMaterial（drei Grid/Line 等）由组件逐帧读写 uniforms，改属性无意义；
 * - depth/normal 等诊断覆写是 scene.overrideMaterial 层面的事，不在本函数作用域。
 */
export function applyDirectorDisplayMode(scene: Scene, mode: DirectorDisplayMode): () => void {
    if (mode === "solid") return () => undefined;
    const snapshots: MaterialSnapshot[] = [];
    eachUniqueMaterial(scene, (material) => {
        if ("uniforms" in material) return;
        snapshots.push({
            material,
            color: material.color ? material.color.clone() : null,
            opacity: material.opacity,
            transparent: material.transparent,
            depthWrite: material.depthWrite,
        });
    });
    for (const snapshot of snapshots) {
        const { material } = snapshot;
        if (mode === "xray") {
            material.transparent = true;
            material.opacity = XRAY_OPACITY;
            material.depthWrite = false;
        } else {
            material.color?.set(GRAY_COLOR);
        }
        material.needsUpdate = true;
    }
    return () => {
        for (const snapshot of snapshots) {
            const { material } = snapshot;
            if (snapshot.color && material.color) material.color.copy(snapshot.color);
            material.opacity = snapshot.opacity;
            material.transparent = snapshot.transparent;
            material.depthWrite = snapshot.depthWrite;
            material.needsUpdate = true;
        }
    };
}
