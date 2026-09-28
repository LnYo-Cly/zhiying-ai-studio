import { useCallback } from "react";
import { nanoid } from "nanoid";
import type { AnimationClip } from "three";
import type { RefObject } from "react";

import { toast } from "@/components/ui/toast";
import { resolveDirectorCameraAlignment, resolveDirectorCameraMoveKeyframes, resolveDirectorKeyframeRecord, resolveDirectorObjectTransformEdit } from "@/lib/zhiying/director/director-animation-semantics";
import { applyDirectorCameraTemplate, type DirectorCameraTemplateId } from "@/lib/zhiying/director/director-camera-templates";
import { createDirectorPanorama, readDirectorPanoramaFile } from "@/lib/zhiying/director/director-panorama";
import { directorPathToKeyframes } from "@/lib/zhiying/director/director-path-draw";
import type { DirectorPilotSnapshot } from "@/lib/zhiying/director/director-pilot";
import { resolveDirectorPlacement, resolveDirectorPlacementAnchor } from "@/lib/zhiying/director/director-placement";
import { createDirectorActor, createDirectorBillboard, createDirectorCamera, createDirectorLight, createDirectorModel, createDirectorObject, DIRECTOR_ACTOR_COLORS, removeDirectorSceneKeyframe, setDirectorSceneKeyframeEasing, upsertDirectorBoneKeyframe, upsertDirectorKeyframe } from "@/lib/zhiying/director/director-scene";
import { cameraMoveTransform } from "@/lib/zhiying/director/director-workbench-options";
import type { DirectorImageNode, DirectorModelAsset } from "@/lib/zhiying/director/host-ports";
import type { DirectorCubicBezier, DirectorHumanoidBone, DirectorKeyframeDeleteTarget, DirectorKeyframeEasing, DirectorLight, DirectorObject, DirectorPanorama, DirectorQuat, DirectorRig, DirectorScene, DirectorShot, DirectorTransform, DirectorVec3 } from "@/lib/zhiying/director/types";
import { useDirectorWorkbenchStore } from "./workbench-store";
import type { DirectorSceneSession } from "./use-director-scene-session";
import type { DirectorViewportHandle } from "./viewport/director-viewport";

/**
 * 场景编辑动作面：commit/stageGesture/undo 语义在 session 层，这里只做领域动作。
 * 所有「新增到场景」都经 addObject：commit 内读取一次 placement intent，
 * 因此模型上传等异步路径拿到的是「点击添加完成那一刻」的意图，Y 保留构造器值。
 */
export function useDirectorSceneActions(input: {
    session: DirectorSceneSession;
    viewportRef: RefObject<DirectorViewportHandle | null>;
    activeShot: DirectorShot | null;
    activeCamera: DirectorScene["cameras"][number] | null;
    selectedObject: DirectorObject | null;
    selectedObjectId: string | null;
    selectedLightId: string | null;
    selectedBone: string | null;
    playhead: number;
    autoKey: boolean;
    snappedPlayhead: number;
    setSelectedObjectId: (id: string | null) => void;
    setSelectedLightId: (id: string | null) => void;
    setSelectedBone: (bone: string | null) => void;
    setPlayhead: (time: number) => void;
    onUploadModel: (file: File) => Promise<DirectorModelAsset>;
    /** 全景图持久化上传：宿主把 blob 落到可持久地址；缺省/失败回落 dataURL。 */
    onUploadImage?: (blob: Blob, fileName: string) => Promise<string>;
}) {
    const { session, viewportRef, activeShot, activeCamera, selectedObject, selectedObjectId, selectedLightId, selectedBone, playhead, autoKey, snappedPlayhead, setSelectedObjectId, setSelectedLightId, setSelectedBone, setPlayhead, onUploadModel, onUploadImage } = input;
    const { draft, draftRef, commit, stageGesture, replaceWithoutHistory } = session;
    const updateObject = useCallback((id: string, patch: Partial<DirectorObject>) => commit((current) => ({ ...current, objects: current.objects.map((item) => (item.id === id ? { ...item, ...patch } : item)) })), [commit]);
    const updateLight = useCallback((id: string, patch: Partial<DirectorLight>) => commit((current) => ({ ...current, lights: current.lights.map((item) => (item.id === id ? { ...item, ...patch } : item)) })), [commit]);
    const updateShot = useCallback((id: string, patch: Partial<DirectorShot>) => commit((current) => ({ ...current, shots: current.shots.map((item) => (item.id === id ? { ...item, ...patch } : item)) })), [commit]);
    const updateCamera = useCallback((id: string, patch: Partial<DirectorScene["cameras"][number]>) => commit((current) => ({ ...current, cameras: current.cameras.map((item) => (item.id === id ? { ...item, ...patch } : item)) })), [commit]);

    const removeObject = (id: string) => {
        commit((current) => ({ ...current, objects: current.objects.filter((item) => item.id !== id) }));
        if (selectedObjectId === id) { setSelectedObjectId(null); setSelectedBone(null); }
    };
    const removeLight = (id: string) => {
        commit((current) => ({ ...current, lights: current.lights.filter((item) => item.id !== id) }));
        if (selectedLightId === id) setSelectedLightId(null);
    };
    const removeCamera = (id: string) => {
        if (!draft || draft.cameras.length <= 1) { toast.add({ title: "至少保留一台摄影机", type: "warning" }); return; }
        const fallback = draft.cameras.find((item) => item.id !== id);
        if (!fallback) return;
        commit((current) => ({
            ...current,
            cameras: current.cameras.filter((item) => item.id !== id),
            shots: current.shots.map((shot) => shot.cameraId === id ? { ...shot, cameraId: fallback.id } : shot),
        }));
    };

    const addObject = (object: DirectorObject) => {
        commit((current) => {
            const anchored = resolveDirectorPlacementAnchor({
                intent: viewportRef.current?.readPlacementIntent() ?? null,
                fallback: object.transform.position,
            });
            const position = resolveDirectorPlacement({ object: { ...object, transform: { ...object.transform, position: anchored } }, existing: current.objects });
            return { ...current, objects: [...current.objects, { ...object, transform: { ...object.transform, position } }] };
        });
        setSelectedObjectId(object.id);
    };
    const addPrimitive = (primitive: DirectorObject["primitive"], name: string) => addObject(createDirectorObject(primitive, name));
    const addActor = () => {
        const actorCount = draft?.objects.filter((item) => item.kind === "actor").length || 0;
        addObject(createDirectorActor(`演员 ${actorCount + 1}`, [0, 0, 0], DIRECTOR_ACTOR_COLORS[actorCount % DIRECTOR_ACTOR_COLORS.length]));
    };
    const addModelAsset = (asset: DirectorModelAsset) => addObject(createDirectorModel({ name: asset.title, assetId: asset.id, storageKey: asset.data.storageKey, url: asset.data.url, mimeType: asset.data.mimeType }));
    const uploadModel = async (file: File) => {
        if (!/\.(glb|gltf)$/i.test(file.name)) return;
        try {
            const asset = await onUploadModel(file);
            addModelAsset(asset);
            toast.add({ title: "3D 模型已加入场景和素材库", type: "success" });
        } catch (error) {
            toast.add({ title: error instanceof Error ? error.message : "3D 模型上传失败", type: "error" });
        }
    };
    const addBillboard = (node: DirectorImageNode) => {
        if (!node.content) return;
        addObject(createDirectorBillboard(node.title, node.content, node.storageKey, node.id));
    };
    const addCamera = () => {
        const camera = createDirectorCamera(`摄影机 ${draft?.cameras.length ? draft.cameras.length + 1 : 1}`);
        commit((current) => ({ ...current, cameras: [...current.cameras, camera] }));
        if (activeShot) updateShot(activeShot.id, { cameraId: camera.id });
    };
    const addLight = (type: DirectorLight["type"] = "point", label = "灯光", position: DirectorVec3 = [2, 3, 2], intensity = 1.5) => {
        const light = createDirectorLight(type, `${label} ${draft?.lights.length ? draft.lights.length + 1 : 1}`, position, intensity);
        commit((current) => ({ ...current, lights: [...current.lights, light] }));
        setSelectedLightId(light.id);
    };
    const addShot = () => {
        if (!activeCamera) return;
        const shot: DirectorShot = { id: nanoid(), name: `镜头 ${(draft?.shots.length || 0) + 1}`, cameraId: activeCamera.id, duration: 5, fps: 24, shotSize: "medium", cameraMove: "static", prompt: "" };
        commit((current) => ({ ...current, shots: [...current.shots, shot], activeShotId: shot.id }));
        setPlayhead(0);
    };

    const addObjectKeyframe = () => {
        if (!selectedObject) return;
        const record = resolveDirectorKeyframeRecord({ base: selectedObject.transform, keyframes: selectedObject.keyframes, rawTime: playhead, snappedTime: snappedPlayhead });
        updateObject(selectedObject.id, { keyframes: record.keyframes });
    };
    const addCameraKeyframe = () => {
        if (!activeCamera) return;
        commit((current) => ({ ...current, cameras: current.cameras.map((item) => item.id === activeCamera.id ? { ...item, keyframes: resolveDirectorKeyframeRecord({ base: item.transform, keyframes: item.keyframes, rawTime: playhead, snappedTime: snappedPlayhead }).keyframes } : item) }));
    };
    const recordSelectedKeyframe = () => {
        if (selectedObject && selectedBone) {
            const rotation = selectedObject.boneOverrides?.[selectedBone as DirectorHumanoidBone] || [0, 0, 0, 1] as DirectorQuat;
            updateObject(selectedObject.id, { boneTracks: upsertDirectorBoneKeyframe(selectedObject.boneTracks || [], selectedBone as DirectorHumanoidBone, snappedPlayhead, rotation) });
            return;
        }
        if (selectedObject) addObjectKeyframe();
        else addCameraKeyframe();
    };
    /** 未命中（对象/摄影机/关键帧已不存在）时不进 commit：不记历史、不产生修订。 */
    const deleteKeyframe = useCallback((target: DirectorKeyframeDeleteTarget) => {
        const current = draftRef.current;
        if (!current || removeDirectorSceneKeyframe(current, target) === current) return;
        commit((item) => removeDirectorSceneKeyframe(item, target));
    }, [commit, draftRef]);
    const setKeyframeEasing = useCallback((target: DirectorKeyframeDeleteTarget, easing: DirectorKeyframeEasing, easingCurve?: DirectorCubicBezier) => {
        const current = draftRef.current;
        if (!current || setDirectorSceneKeyframeEasing(current, target, easing, easingCurve) === current) return;
        commit((item) => setDirectorSceneKeyframeEasing(item, target, easing, easingCurve));
    }, [commit, draftRef]);

    /** 对象 transform 编辑的唯一入口：gizmo 与检查器共用同一套静态/动画语义。 */
    const handleObjectTransform = useCallback((id: string, from: DirectorTransform, to: DirectorTransform) => {
        commit((current) => ({
            ...current,
            objects: current.objects.map((item) => {
                if (item.id !== id) return item;
                const edit = resolveDirectorObjectTransformEdit({ base: item.transform, keyframes: item.keyframes, rendered: from, edited: to, autoKey, time: snappedPlayhead });
                return { ...item, transform: edit.transform, keyframes: edit.keyframes };
            }),
        }));
    }, [autoKey, commit, snappedPlayhead]);
    /** 骨骼写入语义：静态覆盖 + autoKey 时在吸附播放头补关键帧。gizmo 与数值编辑器共用。 */
    const writeBoneRotation = useCallback((id: string, bone: string, rotation: DirectorQuat, writeMode: "stage" | "commit") => {
        const write = writeMode === "stage" ? stageGesture : commit;
        write((current) => ({
            ...current,
            objects: current.objects.map((item) => item.id === id ? {
                ...item,
                boneOverrides: { ...item.boneOverrides, [bone]: rotation },
                boneTracks: autoKey ? upsertDirectorBoneKeyframe(item.boneTracks || [], bone as DirectorHumanoidBone, snappedPlayhead, rotation) : item.boneTracks,
            } : item),
        }));
    }, [autoKey, commit, snappedPlayhead, stageGesture]);
    const handleBoneTransform = useCallback((id: string, bone: string, rotation: DirectorQuat) => writeBoneRotation(id, bone, rotation, "commit"), [writeBoneRotation]);
    const handleActorRigReady = useCallback((id: string, rig: DirectorRig, animations: AnimationClip[]) => {
        replaceWithoutHistory((current) => ({
            ...current,
            objects: current.objects.map((item) => {
                if (item.id !== id) return item;
                const existing = item.motionClips || [];
                const motionClips = existing.length ? existing : animations.map((clip) => ({ id: nanoid(), name: clip.name || "动作片段", sourceAnimation: clip.name, start: 0, duration: Math.max(0.1, clip.duration), playbackRate: 1, loop: true }));
                return { ...item, rig, motionClips };
            }),
        }));
    }, [replaceWithoutHistory]);

    const applyCameraMove = () => {
        if (!activeCamera || !activeShot) return;
        const cameraId = activeCamera.id;
        commit((current) => ({ ...current, cameras: current.cameras.map((item) => item.id === cameraId ? { ...item, keyframes: resolveDirectorCameraMoveKeyframes(item.keyframes, item.transform, cameraMoveTransform(item.transform, activeShot.cameraMove), activeShot.duration) } : item) }));
        toast.add({ title: "已更新运镜首尾关键帧，可在动画模式继续编辑", type: "success" });
    };

    /** 内置机位模板：以目标演员路径生成摄影机关键帧（含随动 target），同 commit 进历史。 */
    const applyCameraTemplate = (templateId: DirectorCameraTemplateId, targetObjectId: string) => {
        if (!activeShot) return;
        const shotId = activeShot.id;
        commit((current) => {
            const next = applyDirectorCameraTemplate(current, { shotId, templateId, targetObjectId });
            if (next === current) return current;
            return next;
        });
        toast.add({ title: "机位模板已应用，关键帧可继续编辑", type: "success" });
    };

    /** 画线收尾：地面点序列 → 目标对象的 transform 关键帧，不足两点即丢弃不进历史。 */
    const commitDrawnPath = (objectId: string, points: DirectorVec3[]) => {
        const target = draftRef.current?.objects.find((item) => item.id === objectId);
        const keyframes = target ? directorPathToKeyframes(points, activeShot?.duration || 5, target.transform) : [];
        if (keyframes.length < 2) return false;
        commit((current) => ({ ...current, objects: current.objects.map((item) => (item.id === objectId ? { ...item, keyframes } : item)) }));
        toast.add({ title: `已生成 ${keyframes.length} 个路径关键帧`, type: "success" });
        return true;
    };
    /**
     * F 聚焦：把自由相机框取到当前选中物（对象用 transform 半径估包围球；
     * 灯光用固定半径），无选中回退场景原点。纯视口操作，不进 commit/history。
     */
    const focusActive = (): boolean => {
        const current = draftRef.current;
        const viewport = viewportRef.current;
        if (!current || !viewport) return false;
        const selectedLight = selectedLightId ? current.lights.find((item) => item.id === selectedLightId) : null;
        const target = selectedObject
            ? { point: selectedObject.transform.position, radius: Math.max(...selectedObject.transform.scale.map((value) => Math.abs(value)), 0.8) * 1.6 }
            : selectedLight
              ? { point: selectedLight.transform.position, radius: 2.5 }
              : { point: [0, 0, 0] as DirectorVec3, radius: 6 };
        viewport.focusOn(target.point, target.radius);
        return true;
    };

    /** 掌镜快照落帧：当前机位摄影机在吸附播放头 upsert 一帧（含随动 target/fov）。 */
    const recordPilotSnapshot = useCallback((snapshot: DirectorPilotSnapshot) => {
        const cameraId = activeCamera?.id;
        if (!cameraId) return;
        commit((current) => ({
            ...current,
            cameras: current.cameras.map((item) => item.id === cameraId ? {
                ...item,
                keyframes: upsertDirectorKeyframe(item.keyframes, snappedPlayhead, { position: snapshot.position, rotation: snapshot.rotation, scale: [1, 1, 1] }, snapshot.target, snapshot.fov),
            } : item),
        }));
        useDirectorWorkbenchStore.getState().bumpPilotWaypointCount();
        toast.add({ title: `已记录机位轨迹点（${snappedPlayhead.toFixed(2)}s）`, type: "success" });
    }, [activeCamera, commit, snappedPlayhead]);

    const alignCameraToView = () => {
        if (!activeCamera) return;
        const transform = viewportRef.current?.readCameraTransform();
        if (!transform) return;
        commit((current) => ({ ...current, cameras: current.cameras.map((item) => item.id === activeCamera.id ? resolveDirectorCameraAlignment(item, transform, snappedPlayhead) : item) }));
        toast.add({ title: "摄影机已对齐当前视图", type: "success" });
    };

    /** 全景图导入：投影适配出 blob → 宿主上传（失败回落 dataURL）→ commit 进场景。 */
    const importPanorama = async (file: File) => {
        try {
            const source = await readDirectorPanoramaFile(file);
            let url = "";
            try {
                url = onUploadImage ? await onUploadImage(source.blob, source.fileName) : "";
            } catch {
                url = "";
            }
            if (!url) url = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(reader.error); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(source.blob); });
            commit((current) => ({ ...current, panorama: createDirectorPanorama(url, source.fileName, source.projectionMode) }));
            toast.add({ title: source.projectionMode === "equirectangular" ? "全景图已设为场景背景" : "普通图片已适配为全景背景", type: "success" });
        } catch (error) {
            toast.add({ title: error instanceof Error ? error.message : "全景图导入失败", type: "error" });
        }
    };
    const updatePanorama = (patch: Partial<Pick<DirectorPanorama, "yaw" | "radius">>) => commit((current) => current.panorama ? { ...current, panorama: { ...current.panorama, ...patch } } : current);
    const removePanorama = () => commit((current) => ({ ...current, panorama: null }));
    /** 路径碰撞场景级开关（fork pathCollisionEnabled）。 */
    const setPathCollision = (pathCollisionEnabled: boolean) => commit((current) => ({ ...current, pathCollisionEnabled }));

    return {
        updateObject, updateLight, updateShot, updateCamera,
        importPanorama, updatePanorama, removePanorama, setPathCollision,
        removeObject, removeLight, removeCamera,
        addObject, addPrimitive, addActor, addModelAsset, uploadModel, addBillboard, addCamera, addLight, addShot,
        addObjectKeyframe, addCameraKeyframe, recordSelectedKeyframe, deleteKeyframe, setKeyframeEasing,
        handleObjectTransform, writeBoneRotation, handleBoneTransform, handleActorRigReady,
        applyCameraMove, applyCameraTemplate, commitDrawnPath, alignCameraToView, focusActive, recordPilotSnapshot,
    };
}
