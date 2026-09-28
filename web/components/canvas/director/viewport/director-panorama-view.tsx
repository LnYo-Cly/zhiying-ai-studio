import { useThree } from "@react-three/fiber";
import { useEffect, useState } from "react";
import { BackSide, ClampToEdgeWrapping, Color, EquirectangularReflectionMapping, LinearFilter, SRGBColorSpace, TextureLoader, type Texture } from "three";

import { directorPanoramaRotationRadians } from "@/lib/zhiying/director/director-panorama";
import type { DirectorPanorama } from "@/lib/zhiying/director/types";

type TextureState = { status: "idle" } | { status: "loading" } | { status: "ready"; texture: Texture } | { status: "error" };

function configurePanoramaTexture(texture: Texture, projectionMode: DirectorPanorama["projectionMode"]) {
    texture.colorSpace = SRGBColorSpace;
    if (projectionMode === "equirectangular") {
        texture.mapping = EquirectangularReflectionMapping;
        texture.repeat.set(1, 1);
        texture.offset.set(0, 0);
    } else {
        texture.wrapS = ClampToEdgeWrapping;
        texture.wrapT = ClampToEdgeWrapping;
        texture.minFilter = LinearFilter;
        texture.magFilter = LinearFilter;
        texture.repeat.set(-1, 1);
        texture.offset.set(1, 0);
    }
    texture.needsUpdate = true;
    return texture;
}

function usePanoramaTexture(url: string | null, projectionMode: DirectorPanorama["projectionMode"]): TextureState {
    const [state, setState] = useState<TextureState>({ status: "idle" });
    useEffect(() => {
        if (!url) {
            setState({ status: "idle" });
            return undefined;
        }
        let cancelled = false;
        setState({ status: "loading" });
        let texture: Texture | null = null;
        try {
            texture = new TextureLoader().load(url,
                (loaded) => { if (cancelled) { loaded.dispose(); return; } setState({ status: "ready", texture: configurePanoramaTexture(loaded, projectionMode) }); },
                undefined,
                () => { if (!cancelled) setState({ status: "error" }); });
        } catch {
            setState({ status: "error" });
        }
        return () => { cancelled = true; texture?.dispose(); };
    }, [projectionMode, url]);
    return state;
}

/**
 * 全景背景（storyai fork 移植）：本组件独占 threeScene.background。
 * equirectangular → scene.background 纹理 + backgroundRotation；
 * backdrop → 内翻球 dome（BackSide、不写深度、最低渲染序）；
 * 无全景/加载失败 → 回退 scene.background 纯色。
 */
export function DirectorPanoramaBackground({ backgroundColor, panorama, invalidate }: { backgroundColor: string; panorama: DirectorPanorama | null | undefined; invalidate: () => void }) {
    const { scene: threeScene, gl } = useThree();
    const projectionMode = panorama?.projectionMode ?? "equirectangular";
    const textureState = usePanoramaTexture(panorama?.url ?? null, projectionMode);
    const rotationY = directorPanoramaRotationRadians(panorama?.yaw ?? 0);
    const safeRadius = Math.max(10, panorama?.radius ?? 60);

    useEffect(() => {
        const ready = textureState.status === "ready" && projectionMode === "equirectangular";
        threeScene.background = ready ? textureState.texture : new Color(backgroundColor);
        threeScene.backgroundBlurriness = 0;
        threeScene.backgroundIntensity = 1;
        threeScene.backgroundRotation.set(0, ready ? rotationY : 0, 0);
        gl.setClearColor(new Color(backgroundColor), 1);
        invalidate();
    }, [backgroundColor, gl, invalidate, projectionMode, rotationY, textureState, threeScene]);

    return textureState.status === "ready" && projectionMode === "backdrop" ? (
        <mesh name="director-panorama-dome" frustumCulled={false} renderOrder={-1000} rotation={[0, rotationY, 0]}>
            <sphereGeometry args={[safeRadius, 96, 64]} />
            <meshBasicMaterial depthWrite={false} map={textureState.texture} side={BackSide} toneMapped={false} />
        </mesh>
    ) : null;
}
