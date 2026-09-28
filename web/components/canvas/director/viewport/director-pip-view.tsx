import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { BackSide, MeshBasicMaterial, Vector3, type PerspectiveCamera } from "three";

import { DIRECTOR_PIP_ASPECT, resolveDirectorPipAnchors, resolveDirectorPipAnchorSources, resolveDirectorPipRect, type DirectorPipAnchor } from "@/lib/zhiying/director/director-pip";
import { resolveDirectorViewFraming } from "@/lib/zhiying/director/director-view-modes";
import type { DirectorScene } from "@/lib/zhiying/director/types";

import { DirectorShotCameraSync } from "./director-camera-sync";

/**
 * 相机 PIP 浮窗渲染接管（updream 对齐）：priority 2 在 GizmoHelper(1) 之后跑，
 * 右上角 16:9 scissor inset 画当前 shot 摄影机的取景。
 *
 * 只在 pip 开启且非四视图/非 CAM 时挂载——CAM 下视口本身就是机位，PIP 冗余。
 * pipCamera 独立持有（与 free/cam/ortho 互不污染），取景由 DirectorShotCameraSync
 * 以 mode="camera" 解算结果写入，aspect 恒为 16:9。
 *
 * 「模型白边」用 inverted-hull 二次渲染：先以白色 BackSide+顶点外扩的
 * overrideMaterial 画一遍（清色+深度），再以正常材质在同一深度上重画——
 * 物体内部被更近的正常表面赢走，只剩轮廓边。一处实现同时覆盖
 * primitive / GLB / SkinnedMesh（renderer 对 SkinnedMesh 自动启用蒙皮）。
 * PIP 是摄影机监视器：诊断 overrideMaterial 在 inset 内不生效。
 */
export function DirectorPipRenderer({ scene, playhead, pipCamera, outlines, nameplates, onAnchors }: { scene: DirectorScene; playhead: number; pipCamera: PerspectiveCamera; outlines: boolean; nameplates: boolean; onAnchors?: (anchors: DirectorPipAnchor[]) => void }) {
    const gl = useThree((state) => state.gl);
    const size = useThree((state) => state.size);
    const threeScene = useThree((state) => state.scene);
    const framing = resolveDirectorViewFraming({ scene, mode: "camera", playhead });

    const outlineMaterial = useMemo(() => {
        const material = new MeshBasicMaterial({ color: "#ffffff", side: BackSide, toneMapped: false });
        // 顶点沿法线外扩：注入点在 project_vertex 之前，蒙皮网格取到的是蒙皮后的
        // transformed/objectNormal——轮廓跟随骨骼姿态。
        // MeshBasicMaterial 只在 USE_ENVMAP/USE_SKINNING 下才经 beginnormal_vertex
        // 声明 objectNormal；overrideMaterial 套到普通 Mesh（地面/方块/告示牌）时
        // 该标识符不存在，需兜底声明，否则顶点着色器编译失败、白边整批丢帧。
        material.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader.replace(
                "#include <project_vertex>",
                "#if !defined( USE_ENVMAP ) && !defined( USE_SKINNING )\n\tvec3 objectNormal = vec3( normal );\n#endif\ntransformed += normalize( objectNormal ) * 0.035;\n#include <project_vertex>"
            );
        };
        return material;
    }, []);
    useEffect(() => () => outlineMaterial.dispose(), [outlineMaterial]);

    const projection = useMemo(() => new Vector3(), []);

    useFrame(() => {
        const rect = resolveDirectorPipRect(size.width, size.height);
        if (!rect || !framing) {
            onAnchors?.([]);
            return;
        }
        const glY = size.height - rect.y - rect.height;
        const previousAutoClear = gl.autoClear;
        const previousOverride = threeScene.overrideMaterial;
        gl.setScissorTest(true);
        gl.setViewport(rect.x, glY, rect.width, rect.height);
        gl.setScissor(rect.x, glY, rect.width, rect.height);
        if (outlines) {
            threeScene.overrideMaterial = outlineMaterial;
            gl.autoClear = true;
            gl.render(threeScene, pipCamera);
            threeScene.overrideMaterial = null;
            gl.autoClear = false;
            gl.render(threeScene, pipCamera);
        } else {
            threeScene.overrideMaterial = null;
            gl.autoClear = true;
            gl.render(threeScene, pipCamera);
        }
        threeScene.overrideMaterial = previousOverride;
        gl.autoClear = previousAutoClear;
        gl.setScissorTest(false);
        gl.setViewport(0, 0, size.width, size.height);
        gl.setScissor(0, 0, size.width, size.height);
        if (nameplates && onAnchors) {
            onAnchors(resolveDirectorPipAnchors(resolveDirectorPipAnchorSources(scene.objects, playhead), (position) => {
                projection.set(...position).project(pipCamera);
                return { x: projection.x, y: projection.y, z: projection.z };
            }));
        }
    }, 2);

    return <DirectorShotCameraSync camera={pipCamera} framing={framing} aspect={DIRECTOR_PIP_ASPECT} />;
}
