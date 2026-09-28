import { useFrame, useThree } from "@react-three/fiber";
import { useMemo } from "react";
import { OrthographicCamera } from "three";

import { resolveDirectorQuadPanes } from "@/lib/zhiying/director/director-quad";
import { resolveDirectorOrthographicFraming, resolveDirectorOrthographicFrustum, type DirectorViewMode } from "@/lib/zhiying/director/director-view-modes";
import type { DirectorScene } from "@/lib/zhiying/director/types";

/**
 * 四视图渲染接管：useFrame priority>0 后 R3F 默认渲染停止，本组件一次画 4 个
 * scissor 窗格（自由透视 + 俯/正/右正交）。
 *
 * 只在 quadView 开启时由 scene-content 挂载——卸载即恢复默认单视口渲染，
 * 不需要任何还原逻辑。三个正交窗格各自持有相机（复用 view-modes 的包围盒取景
 * 解算与半范围换算），自由窗格直接用场景已有的 freeCamera。
 *
 * 交互纪律：输入只在自由窗格（events.compute 重映射在 scene-content 安装）；
 * 正交窗格是只读对齐参考，双击切单视图由 DOM 覆盖层负责。
 */
export function DirectorQuadRenderer({ scene, freeCamera }: { scene: DirectorScene; freeCamera: import("three").PerspectiveCamera }) {
    const gl = useThree((state) => state.gl);
    const size = useThree((state) => state.size);
    const threeScene = useThree((state) => state.scene);

    const cameras = useMemo(() => ({
        top: new OrthographicCamera(-1, 1, 1, -1, 0.05, 500),
        front: new OrthographicCamera(-1, 1, 1, -1, 0.05, 500),
        right: new OrthographicCamera(-1, 1, 1, -1, 0.05, 500),
    }), []);

    useFrame(() => {
        const panes = resolveDirectorQuadPanes(size.width, size.height);
        if (!panes.length) return;
        const previousAutoClear = gl.autoClear;
        gl.autoClear = true;
        gl.setScissorTest(true);
        for (const pane of panes) {
            gl.setViewport(pane.x, pane.glY, pane.width, pane.height);
            gl.setScissor(pane.x, pane.glY, pane.width, pane.height);
            if (pane.id === "free") {
                // 自由窗格是半幅视口：投影矩阵必须按窗格 aspect，否则透视拉伸。
                freeCamera.aspect = pane.width / pane.height;
                freeCamera.updateProjectionMatrix();
            }
            const camera = pane.id === "free" ? freeCamera : syncOrthoCamera(cameras[pane.id], scene, pane.viewMode, pane.width / pane.height);
            gl.render(threeScene, camera);
        }
        // 帧尾把 aspect 复原为全视口值：退出四视图/其它渲染路径拿到的永远是正确投影。
        freeCamera.aspect = size.width / Math.max(size.height, 1);
        freeCamera.updateProjectionMatrix();
        gl.setScissorTest(false);
        gl.setViewport(0, 0, size.width, size.height);
        gl.setScissor(0, 0, size.width, size.height);
        gl.autoClear = previousAutoClear;
    }, 1);

    return null;
}

/** 把该轴向的包围盒取景写进专属正交相机；非法取景（不该发生）时相机保持上一帧状态。 */
function syncOrthoCamera(camera: OrthographicCamera, scene: DirectorScene, mode: DirectorViewMode, aspect: number) {
    const framing = resolveDirectorOrthographicFraming({ scene, mode });
    if (!framing) return camera;
    const frustum = resolveDirectorOrthographicFrustum({ horizontalSpan: framing.horizontalSpan, verticalSpan: framing.verticalSpan, aspect });
    camera.up.set(...framing.up);
    camera.position.set(...framing.position);
    camera.left = frustum.left;
    camera.right = frustum.right;
    camera.top = frustum.top;
    camera.bottom = frustum.bottom;
    camera.near = framing.near;
    camera.far = framing.far;
    camera.lookAt(...framing.target);
    camera.updateProjectionMatrix();
    return camera;
}
