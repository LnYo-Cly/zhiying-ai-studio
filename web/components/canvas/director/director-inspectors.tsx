import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Camera, Focus, Trash2, Video } from "lucide-react";
import { Euler, Quaternion } from "three";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DIRECTOR_CAMERA_TEMPLATES, type DirectorCameraTemplateId } from "@/lib/zhiying/director/director-camera-templates";
import { DIRECTOR_PERSONA_BODY_TYPES, DIRECTOR_PERSONA_HEIGHT_MAX_CM, DIRECTOR_PERSONA_HEIGHT_MIN_CM, DIRECTOR_PERSONA_HEIGHT_POLICIES, DIRECTOR_PERSONA_POSTURE_MAX_DEG, DIRECTOR_PERSONA_SAFE_DISTANCE_MAX_M, DIRECTOR_PERSONA_TURN_MAX_DEG, clampDirectorPersonaHeight } from "@/lib/zhiying/director/director-persona";
import { DIRECTOR_ACTOR_COLORS, directorBoneLabel, directorFocalLengthToFov, directorPoseLabel } from "@/lib/zhiying/director/director-scene";
import { directorRigProfileLabel } from "@/lib/zhiying/director/director-model-rigging";
import { DIRECTOR_CAMERA_MOVE_OPTIONS, DIRECTOR_LIGHT_TYPE_OPTIONS, DIRECTOR_POSE_OPTIONS, DIRECTOR_SHOT_SIZE_OPTIONS } from "@/lib/zhiying/director/director-workbench-options";
import type { DirectorModeCapabilities } from "@/lib/zhiying/director/director-modes";
import type { DirectorCamera, DirectorCameraMove, DirectorHumanoidBone, DirectorLight, DirectorObject, DirectorPersona, DirectorPersonaBodyType, DirectorPersonaHeightPolicy, DirectorPose, DirectorQuat, DirectorScene, DirectorShot, DirectorShotSize, DirectorTransform, DirectorVec3 } from "@/lib/zhiying/director/types";

export function DirectorObjectInspector({ object, rendered, playhead, selectedBone, capabilities, onSelectBone, onUpdate, onTransformEdit, onBoneRotationStage, onBoneRotationCommit, onAddKeyframe, onDelete }: { object: DirectorObject; rendered: DirectorTransform; playhead: number; selectedBone: string | null; capabilities: DirectorModeCapabilities; onSelectBone: (bone: string | null) => void; onUpdate: (patch: Partial<DirectorObject>) => void; onTransformEdit: (transform: DirectorTransform) => void; onBoneRotationStage: (rotation: DirectorQuat) => void; onBoneRotationCommit: () => void; onAddKeyframe: () => void; onDelete: () => void }) {
    const motionClips = object.motionClips || [];
    const activeMotionClip = motionClips.find((clip) => clip.id === object.activeMotionClipId);
    const mappedBones = Object.keys(object.rig?.boneMap || {}) as DirectorHumanoidBone[];
    const selectedBoneId = selectedBone as DirectorHumanoidBone | null;
    const selectedBoneRotation = selectedBoneId ? object.boneOverrides?.[selectedBoneId] || [0, 0, 0, 1] as DirectorQuat : null;
    const updateActiveMotion = (patch: Partial<NonNullable<DirectorObject["motionClips"]>[number]>) => activeMotionClip && onUpdate({ motionClips: motionClips.map((clip) => clip.id === activeMotionClip.id ? { ...clip, ...patch } : clip) });
    const applyPose = (pose: DirectorPose) => onUpdate({ pose, activeMotionClipId: undefined, boneOverrides: {} });
    const resetSelectedBone = () => {
        if (!selectedBoneId) return;
        const boneOverrides = { ...(object.boneOverrides || {}) };
        delete boneOverrides[selectedBoneId];
        onUpdate({ boneOverrides });
    };
    return <Inspector title={object.name} onTitleChange={(name) => onUpdate({ name })} onDelete={onDelete}>
        <TransformFields transform={rendered} onChange={onTransformEdit} />
        {object.kind === "actor" || object.primitive === "character"
            ? <Field label="角色颜色"><div className="director-actor-colors">{DIRECTOR_ACTOR_COLORS.map((color) => <button key={color} type="button" className={`director-actor-color ${object.color.toLowerCase() === color ? "is-active" : ""}`} style={{ background: color }} aria-label={`设置颜色 ${color}`} onClick={() => onUpdate({ color })} />)}<ColorField value={object.color} onChange={(color) => onUpdate({ color })} /></div></Field>
            : <Field label="颜色"><ColorField value={object.color} onChange={(color) => onUpdate({ color })} /></Field>}
        {/* 人物语义区（updream 对齐）：体型/身高/姿势微调/移动辅助。
            移动辅助是语义标记（碰撞执行层在 F6），其余字段渲染层立即生效。 */}
        {object.kind === "actor" || object.primitive === "character" ? <DirectorPersonaFields object={object} onUpdate={onUpdate} /> : null}
        {/*
          骨骼与姿势入口：只在姿态/动画模式出现，且只对演员出现。
          规格要求「仅在演员选择时展示现有骨骼/姿势入口」——
          带动画的普通模型不是演员，不应拿到姿势预设与骨骼控制。
        */}
        {capabilities.bones && (object.kind === "actor" || object.primitive === "character") ? <>
            <section className="director-pose-section">
                <div className="director-inspector-section-title"><span>姿势预设</span><span>{directorPoseLabel(object.pose || "stand")}</span></div>
                <div className="director-pose-grid">{DIRECTOR_POSE_OPTIONS.map((option) => <button key={option.value} type="button" className={`director-pose-button ${object.pose === option.value && !object.activeMotionClipId ? "is-active" : ""}`} title={option.label} onClick={() => applyPose(option.value)}>{option.label}</button>)}</div>
                <BlockButton onClick={() => applyPose("stand")}>重置姿态</BlockButton>
            </section>
            <div className="flex items-center justify-between border-y py-2 text-[11px]"><span>角色绑定</span><span className="opacity-55">{object.rig?.status === "ready" ? `${directorRigProfileLabel(object.rig?.profile)} · ${mappedBones.length} 根骨骼` : "等待模型"}</span></div>
            {mappedBones.length ? <Field label="骨骼控制"><DirectorSelect className="w-full" value={selectedBone || ""} options={[{ label: "未选择", value: "" }, ...mappedBones.map((bone) => ({ label: directorBoneLabel(bone), value: bone }))]} onChange={(bone) => onSelectBone(bone || null)} /></Field> : null}
            {selectedBoneId && selectedBoneRotation ? <><BoneRotationFields rotation={selectedBoneRotation} onChange={onBoneRotationStage} onChangeComplete={onBoneRotationCommit} /><BlockButton onClick={resetSelectedBone}>重置当前骨骼</BlockButton></> : null}
            {/* 演员还没加载出模型时给一句解释，避免「动作片段」区域凭空消失。 */}
            {motionClips.length ? null : <div className="text-[10px] opacity-50">模型加载后会显示可用动作 Clip</div>}
        </> : null}
        {/* 动作片段是动画内容而非骨骼入口：任何带 Clip 的对象都能调，不限演员。 */}
        {motionClips.length ? <><Field label="动作片段"><DirectorSelect className="w-full" value={object.activeMotionClipId || ""} options={[{ label: "静态姿势", value: "" }, ...motionClips.map((clip) => ({ label: clip.name, value: clip.id }))]} onChange={(activeMotionClipId) => onUpdate({ activeMotionClipId: activeMotionClipId || undefined })} /></Field>{activeMotionClip ? <div className="grid grid-cols-2 gap-2"><Field label="播放速度"><NumberField min={0.1} max={4} step={0.1} value={activeMotionClip.playbackRate} onChange={(playbackRate) => updateActiveMotion({ playbackRate: playbackRate || 1 })} /></Field><Field label="循环"><DirectorSwitch checked={activeMotionClip.loop} onChange={(loop) => updateActiveMotion({ loop })} label="循环" /></Field></div> : null}</> : null}
        <Field label="可见"><DirectorSwitch checked={object.visible} onChange={(visible) => onUpdate({ visible })} label="可见" /></Field>
        <Field label="投射阴影"><DirectorSwitch checked={object.castShadow} onChange={(castShadow) => onUpdate({ castShadow })} label="投射阴影" /></Field>
        {/* 记录关键帧属于动画模式；摆场与姿态模式不默认制造关键帧。 */}
        {capabilities.keyframes ? <>
            <BlockButton icon={<Focus className="size-3.5" />} onClick={onAddKeyframe}>{selectedBone ? `在 ${playhead.toFixed(1)}s 记录骨骼` : `在 ${playhead.toFixed(1)}s 记录关键帧`}</BlockButton>
            <div className="text-[10px] opacity-50">Transform {object.keyframes.length} 个 · 骨骼 {object.boneTracks?.reduce((sum, track) => sum + track.keyframes.length, 0) || 0} 个</div>
        </> : null}
    </Inspector>;
}

export function DirectorLightInspector({ light, onUpdate, onDelete }: { light: DirectorLight; onUpdate: (patch: Partial<DirectorLight>) => void; onDelete: () => void }) {
    // ambientLight 无位置与阴影语义；spot 独有聚光角/半影——死字段不渲染，不画成"像能点"的灰框。
    const isAmbient = light.type === "ambient";
    const angleDeg = light.angle !== undefined ? Math.round((light.angle * 180) / Math.PI) : 45;
    return <Inspector title={light.name} onTitleChange={(name) => onUpdate({ name })} onDelete={onDelete}>
        <Field label="类型"><DirectorSelect className="w-full" value={light.type} options={DIRECTOR_LIGHT_TYPE_OPTIONS} onChange={(type) => onUpdate({ type: type as DirectorLight["type"] })} /></Field>
        {!isAmbient ? <Vec3Field label="位置" value={light.transform.position} onChange={(position) => onUpdate({ transform: { ...light.transform, position } })} /> : null}
        <Field label="颜色"><ColorField value={light.color} onChange={(color) => onUpdate({ color })} /></Field>
        <Field label="强度"><NumberField min={0} max={20} step={0.1} value={light.intensity} onChange={(value) => onUpdate({ intensity: value || 0 })} /></Field>
        {light.type === "spot" ? <div className="grid grid-cols-2 gap-2">
            <Field label="聚光角"><NumberField min={1} max={89} value={angleDeg} suffix="°" onChange={(value) => onUpdate({ angle: ((value || 45) * Math.PI) / 180 })} /></Field>
            <Field label="半影"><NumberField min={0} max={1} step={0.05} value={light.penumbra ?? 0.35} onChange={(value) => onUpdate({ penumbra: Math.min(1, Math.max(0, value || 0)) })} /></Field>
        </div> : null}
        {!isAmbient ? <Field label="投射阴影"><DirectorSwitch checked={light.castShadow} onChange={(castShadow) => onUpdate({ castShadow })} label="投射阴影" /></Field> : null}
    </Inspector>;
}

/** 演员人物语义字段组：只读写 object.persona，不碰 transform/骨骼数据。 */
function DirectorPersonaFields({ object, onUpdate }: { object: DirectorObject; onUpdate: (patch: Partial<DirectorObject>) => void }) {
    const persona = object.persona || {};
    const updatePersona = (patch: Partial<DirectorPersona>) => onUpdate({ persona: { ...persona, ...patch } });
    return <section className="director-pose-section">
        <div className="director-inspector-section-title"><span>人物</span><span>{persona.heightCm ? `${persona.heightCm}cm` : "默认"}</span></div>
        <div className="grid grid-cols-2 gap-2">
            <Field label="体型"><DirectorSelect className="w-full" value={persona.bodyType || "standard"} options={DIRECTOR_PERSONA_BODY_TYPES.map((item) => ({ label: item.label, value: item.value }))} onChange={(bodyType) => updatePersona({ bodyType: bodyType as DirectorPersonaBodyType })} /></Field>
            <Field label="身高"><NumberField min={DIRECTOR_PERSONA_HEIGHT_MIN_CM} max={DIRECTOR_PERSONA_HEIGHT_MAX_CM} value={persona.heightCm ?? 175} suffix="cm" onChange={(value) => updatePersona({ heightCm: value === null ? undefined : clampDirectorPersonaHeight(value) })} /></Field>
        </div>
        <PersonaSlider label="前倾" min={-DIRECTOR_PERSONA_POSTURE_MAX_DEG} max={DIRECTOR_PERSONA_POSTURE_MAX_DEG} value={persona.postureLean ?? 0} onChange={(postureLean) => updatePersona({ postureLean })} />
        <PersonaSlider label="转身" min={-DIRECTOR_PERSONA_TURN_MAX_DEG} max={DIRECTOR_PERSONA_TURN_MAX_DEG} value={persona.postureTurn ?? 0} onChange={(postureTurn) => updatePersona({ postureTurn })} />
        <PersonaSlider label="侧倾" min={-DIRECTOR_PERSONA_POSTURE_MAX_DEG} max={DIRECTOR_PERSONA_POSTURE_MAX_DEG} value={persona.postureTilt ?? 0} onChange={(postureTilt) => updatePersona({ postureTilt })} />
        <div className="flex items-center justify-between text-[11px]"><span>移动辅助 · 自动规避碰撞</span><DirectorSwitch checked={Boolean(persona.avoidCollision)} onChange={(avoidCollision) => updatePersona({ avoidCollision })} label="自动规避碰撞" /></div>
        <div className="flex items-center justify-between text-[11px]"><span>移动辅助 · 限制在场景范围</span><DirectorSwitch checked={Boolean(persona.clampToScene)} onChange={(clampToScene) => updatePersona({ clampToScene })} label="限制在场景范围" /></div>
        <div className="grid grid-cols-2 gap-2">
            <Field label="安全距离"><NumberField min={0} max={DIRECTOR_PERSONA_SAFE_DISTANCE_MAX_M} step={0.1} value={persona.safeDistanceM ?? 0.5} suffix="m" onChange={(value) => updatePersona({ safeDistanceM: value === null ? undefined : Math.max(0, value) })} /></Field>
            <Field label="高度策略"><DirectorSelect className="w-full" value={persona.heightPolicy || "auto"} options={DIRECTOR_PERSONA_HEIGHT_POLICIES} onChange={(heightPolicy) => updatePersona({ heightPolicy: heightPolicy as DirectorPersonaHeightPolicy })} /></Field>
        </div>
    </section>;
}

/** 人物滑杆：range + 读数，拖动即写（commit 进历史，松手即终态）。 */
function PersonaSlider({ label, min, max, value, onChange }: { label: string; min: number; max: number; value: number; onChange: (value: number) => void }) {
    return <Field label={label}><div className="grid grid-cols-[minmax(0,1fr)_44px] items-center gap-2">
        <input type="range" className="m-0 w-full accent-white/70" min={min} max={max} step={1} value={value} onChange={(event) => onChange(event.target.valueAsNumber)} />
        <span className="text-right text-[10px] tabular-nums opacity-65">{value.toFixed(0)}°</span>
    </div></Field>;
}

export function DirectorShotInspector({ shot, camera, cameras, actors, capabilities, onUpdateShot, onUpdateCamera, onAddCameraKeyframe, onApplyCameraMove, onApplyCameraTemplate, onAlignCameraToView, onExportClay, recording }: { shot: DirectorShot; camera: DirectorCamera | null; cameras: DirectorScene["cameras"]; actors: DirectorObject[]; capabilities: DirectorModeCapabilities; onUpdateShot: (patch: Partial<DirectorShot>) => void; onUpdateCamera: (patch: Partial<DirectorCamera>) => void; onAddCameraKeyframe: () => void; onApplyCameraMove: () => void; onApplyCameraTemplate: (templateId: DirectorCameraTemplateId, targetObjectId: string) => void; onAlignCameraToView: () => void; onExportClay: () => void; recording: boolean }) {
    const [templateTargetId, setTemplateTargetId] = useState("");
    const templateTarget = actors.find((item) => item.id === templateTargetId) || actors[0] || null;
    return <Inspector title={shot.name} onTitleChange={(name) => onUpdateShot({ name })}>
        <Field label="摄影机"><DirectorSelect className="w-full" value={shot.cameraId} options={cameras.map((item) => ({ label: item.name, value: item.id }))} onChange={(cameraId) => onUpdateShot({ cameraId })} /></Field>
        <div className="grid grid-cols-2 gap-2"><Field label="景别"><DirectorSelect className="w-full" value={shot.shotSize} options={DIRECTOR_SHOT_SIZE_OPTIONS} onChange={(shotSize) => onUpdateShot({ shotSize: shotSize as DirectorShotSize })} /></Field><Field label="帧率"><DirectorSelect className="w-full" value={String(shot.fps)} options={[24, 25, 30].map((fps) => ({ label: `${fps} fps`, value: String(fps) }))} onChange={(fps) => onUpdateShot({ fps: Number(fps) as DirectorShot["fps"] })} /></Field></div>
        <Field label="运镜"><DirectorSelect className="w-full" value={shot.cameraMove} options={DIRECTOR_CAMERA_MOVE_OPTIONS} onChange={(cameraMove) => onUpdateShot({ cameraMove: cameraMove as DirectorCameraMove })} /></Field>
        <Field label="时长"><NumberField min={0.5} max={60} step={0.5} value={shot.duration} suffix="秒" onChange={(value) => onUpdateShot({ duration: value || 5 })} /></Field>
        <Field label="镜头意图"><Textarea rows={3} value={shot.prompt} placeholder="人物表演、动作、叙事目标…" onChange={(event) => onUpdateShot({ prompt: event.target.value })} /></Field>
        {camera ? <>
            <Vec3Field label="摄影机位置" value={camera.transform.position} onChange={(position) => onUpdateCamera({ transform: { ...camera.transform, position } })} />
            <Vec3Field label="焦点" value={camera.target} onChange={(target) => onUpdateCamera({ target })} />
            <Field label="焦距"><NumberField min={12} max={200} value={camera.focalLength} suffix="mm" onChange={(focalLength) => onUpdateCamera({ focalLength: focalLength || 35, fov: directorFocalLengthToFov(focalLength || 35) })} /></Field>
            <div className="grid grid-cols-2 gap-2"><Field label="光圈"><NumberField min={0.7} max={32} step={0.1} value={camera.aperture} prefix="f/" onChange={(aperture) => onUpdateCamera({ aperture: aperture || 2.8 })} /></Field><Field label="焦点距离"><NumberField min={0.1} max={200} step={0.1} value={camera.focusDistance} suffix="m" onChange={(focusDistance) => onUpdateCamera({ focusDistance: focusDistance || 5 })} /></Field></div>
            <BlockButton icon={<Camera className="size-3.5" />} onClick={onAlignCameraToView}>摄影机对齐当前视图</BlockButton>
            <BlockButton icon={<Video className="size-3.5" />} onClick={onApplyCameraMove}>按运镜生成轨迹</BlockButton>
            {/* 内置机位模板（updream）：以目标演员路径生成摄影机关键帧，产物可继续手改。 */}
            {actors.length ? <section className="director-pose-section">
                <div className="director-inspector-section-title"><span>机位模板</span><span>可继续编辑</span></div>
                <Field label="跟随目标"><DirectorSelect className="w-full" value={templateTarget?.id || ""} options={actors.map((item) => ({ label: item.name, value: item.id }))} onChange={setTemplateTargetId} /></Field>
                <div className="director-pose-grid">{DIRECTOR_CAMERA_TEMPLATES.map((template) => <button key={template.id} type="button" className="director-pose-button" title={template.summary} disabled={!templateTarget} onClick={() => templateTarget && onApplyCameraTemplate(template.id, templateTarget.id)}>{template.name}</button>)}</div>
            </section> : null}
            {capabilities.keyframes ? <BlockButton icon={<Focus className="size-3.5" />} onClick={onAddCameraKeyframe}>记录摄影机关键帧</BlockButton> : null}
            <BlockButton primary icon={<Video className="size-3.5" />} busy={recording} onClick={onExportClay}>导出白膜视频</BlockButton>
        </> : null}
    </Inspector>;
}

function Inspector({ title, children, onTitleChange, onDelete }: { title: string; children: ReactNode; onTitleChange: (value: string) => void; onDelete?: () => void }) {
    return <div className="space-y-3 p-3"><div className="flex items-center gap-2"><input value={title} aria-label="名称" className="min-w-0 flex-1 bg-transparent px-0 text-sm font-medium outline-none focus-visible:[box-shadow:0_1px_0_var(--color-line-strong)]" onChange={(event) => onTitleChange(event.target.value)} />{onDelete ? <button type="button" aria-label="删除" title="删除" className="grid size-8 shrink-0 place-items-center rounded-md transition hover:bg-white/10" onClick={(event) => { onDelete(); (event.currentTarget as HTMLButtonElement).blur(); }}><Trash2 className="size-4" /></button> : null}</div>{children}</div>;
}

export function DirectorField({ label, children }: { label: string; children: ReactNode }) { return <label className="block"><span className="mb-1 block text-[11px] opacity-70">{label}</span>{children}</label>; }
const Field = DirectorField;

/** 检查器里的原生数字输入：提交才生效（change 语义），不用 input 连续事件制造历史噪音。 */
export function NumberField({ value, min, max, step, prefix, suffix, onChange }: { value: number; min?: number; max?: number; step?: number; prefix?: string; suffix?: string; onChange: (value: number | null) => void }) {
    const input = <input
        type="number"
        className="h-7 w-full rounded-md border border-white/10 bg-white/5 px-2 text-xs outline-none focus-visible:border-[var(--color-line-strong)]"
        min={min} max={max} step={step} value={Number.isFinite(value) ? Number(value.toFixed(2)) : 0}
        onChange={(event) => { const next = event.target.value === "" ? null : event.target.valueAsNumber; onChange(next === null || Number.isFinite(next) ? next : null); }}
    />;
    if (!prefix && !suffix) return input;
    return <div className="flex items-center gap-1">{prefix ? <span className="text-xs opacity-55">{prefix}</span> : null}{input}{suffix ? <span className="text-xs opacity-55">{suffix}</span> : null}</div>;
}

export function ColorField({ value, onChange }: { value: string; onChange: (color: string) => void }) {
    return <input type="color" aria-label="颜色" className="h-7 w-14 cursor-pointer rounded-md border border-white/10 bg-transparent p-0.5" value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#888888"} onChange={(event) => onChange(event.target.value)} />;
}

/** 持久开关用 role="switch" + aria-checked，不用普通按钮 type 冒充。 */
export function DirectorSwitch({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
    return <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`relative h-5 w-9 rounded-full transition ${checked ? "bg-white/80" : "bg-white/20"}`} onClick={() => onChange(!checked)}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-neutral-900 transition-transform ${checked ? "translate-x-4.5" : "translate-x-0.5"}`} />
    </button>;
}

/** base-ui Select 薄包装：options 数组 → 下拉项，字符串值域。 */
export function DirectorSelect({ value, options, onChange, className }: { value: string; options: Array<{ label: string; value: string }>; onChange: (value: string) => void; className?: string }) {
    return <Select value={value} onValueChange={(next) => onChange(next ?? "")}>
        <SelectTrigger size="sm" className={className}><SelectValue /></SelectTrigger>
        <SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
    </Select>;
}

export function BlockButton({ children, icon, primary, busy, onClick }: { children: ReactNode; icon?: ReactNode; primary?: boolean; busy?: boolean; onClick: () => void }) {
    return <button type="button" disabled={busy} className={`flex h-8 w-full items-center justify-center gap-1.5 rounded-md border text-xs transition ${primary ? "border-white/70 bg-white/85 font-medium text-neutral-900 hover:bg-white" : "border-white/10 hover:bg-white/5"} disabled:opacity-50`} onClick={onClick}>{icon}{children}</button>;
}

function TransformFields({ transform, onChange }: { transform: DirectorTransform; onChange: (transform: DirectorTransform) => void }) {
    return <><Vec3Field label="位置" value={transform.position} onChange={(position) => onChange({ ...transform, position })} /><Vec3Field label="旋转" value={transform.rotation} step={0.05} onChange={(rotation) => onChange({ ...transform, rotation })} /><Vec3Field label="缩放" value={transform.scale} step={0.1} onChange={(scale) => onChange({ ...transform, scale })} /></>;
}

function BoneRotationFields({ rotation, onChange, onChangeComplete }: { rotation: DirectorQuat; onChange: (rotation: DirectorQuat) => void; onChangeComplete: () => void }) {
    const initialDegrees = useMemo(() => {
        const euler = new Euler().setFromQuaternion(new Quaternion(...rotation), "XYZ");
        return [euler.x, euler.y, euler.z].map((value) => Number(((value * 180) / Math.PI).toFixed(1))) as DirectorVec3;
    }, [rotation]);
    const [degrees, setDegrees] = useState<DirectorVec3>(initialDegrees);
    const lastEmittedRotation = useRef<DirectorQuat | null>(null);
    useEffect(() => {
        if (lastEmittedRotation.current && sameDirectorQuaternion(rotation, lastEmittedRotation.current)) {
            lastEmittedRotation.current = null;
            return;
        }
        setDegrees(initialDegrees);
    }, [initialDegrees, rotation]);
    const updateAxis = (index: number, value: number) => {
        const next = degrees.map((entry, entryIndex) => entryIndex === index ? value : entry) as DirectorVec3;
        const radians = next.map((entry) => (entry * Math.PI) / 180) as DirectorVec3;
        const nextRotation = new Quaternion().setFromEuler(new Euler(radians[0], radians[1], radians[2], "XYZ")).toArray() as DirectorQuat;
        setDegrees(next);
        lastEmittedRotation.current = nextRotation;
        onChange(nextRotation);
    };
    return <Field label="骨骼旋转（局部角度 °）"><div className="space-y-1.5">
        {degrees.map((value, index) => <div key={index} className="grid grid-cols-[18px_minmax(0,1fr)_48px] items-center gap-2">
            <span className="text-[10px] font-medium opacity-65">{["X", "Y", "Z"][index]}</span>
            <input type="range" className="m-0 w-full accent-white/70" min={-180} max={180} step={1} value={value} onChange={(event) => updateAxis(index, event.target.valueAsNumber)} onPointerUp={onChangeComplete} onKeyUp={(event) => { if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) onChangeComplete(); }} />
            <span className="text-right text-[10px] tabular-nums opacity-65">{value.toFixed(1)}°</span>
        </div>)}
    </div></Field>;
}

function sameDirectorQuaternion(left: DirectorQuat, right: DirectorQuat) {
    const directDistance = left.reduce((sum, value, index) => sum + Math.abs(value - right[index]), 0);
    const inverseDistance = left.reduce((sum, value, index) => sum + Math.abs(value + right[index]), 0);
    return Math.min(directDistance, inverseDistance) < 0.0001;
}

function Vec3Field({ label, value, step = 0.1, onChange }: { label: string; value: DirectorVec3; step?: number; onChange: (value: DirectorVec3) => void }) {
    return <Field label={label}><div className="grid grid-cols-3 gap-1">{value.map((item, index) => <NumberField key={index} step={step} value={item} onChange={(next) => onChange(value.map((entry, itemIndex) => itemIndex === index ? next || 0 : entry) as DirectorVec3)} />)}</div></Field>;
}
