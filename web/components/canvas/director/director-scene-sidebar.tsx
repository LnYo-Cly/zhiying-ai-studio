import { Box, BoxSelect, Camera, Circle, Cuboid, Eye, EyeOff, FileUp, Globe, Image as ImageIcon, LampDesk, Lightbulb, Plus, Trash2, UserRound } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DIRECTOR_PANORAMA_RADIUS_MAX, DIRECTOR_PANORAMA_RADIUS_MIN, DIRECTOR_PANORAMA_YAW_MAX, DIRECTOR_PANORAMA_YAW_MIN } from "@/lib/zhiying/director/director-panorama";
import { releaseDirectorFocusAfterPointer } from "@/lib/zhiying/director/director-shortcuts";
import type { DirectorImageNode, DirectorModelAsset } from "@/lib/zhiying/director/host-ports";
import type { DirectorLight, DirectorPanorama, DirectorScene } from "@/lib/zhiying/director/types";

type MenuItem = { key: string; icon: ReactNode; label: string; onClick: () => void };

/**
 * 导演台左栏：场景对象/摄影机/灯光/快速添加/3D 素材/画布图片立牌。
 * 纯展示层：所有变更动作由父组件注入回调，本组件不接触会话状态。
 */
import { useRef } from "react";

export function DirectorSceneSidebar(props: {
    draft: DirectorScene;
    activeShotCameraId: string | null;
    selectedObjectId: string | null;
    selectedLightId: string | null;
    modelAssets: DirectorModelAsset[];
    imageNodes: DirectorImageNode[];
    modelInputRef: React.RefObject<HTMLInputElement | null>;
    onSelectObject: (id: string | null) => void;
    onSelectLight: (id: string | null) => void;
    onSelectCamera: (cameraId: string) => void;
    onRemoveObject: (id: string) => void;
    onRemoveLight: (id: string) => void;
    onRemoveCamera: (id: string) => void;
    onToggleObjectVisibility: (id: string) => void;
    onToggleLightVisibility: (id: string) => void;
    onAddActor: () => void;
    onAddPrimitive: (primitive: "box" | "sphere" | "cylinder", name: string) => void;
    onAddLight: () => void;
    onAddLightOfType: (type: DirectorLight["type"], label: string, position: [number, number, number], intensity: number) => void;
    onAddCamera: () => void;
    onAddModelAsset: (asset: DirectorModelAsset) => void;
    onAddBillboard: (node: DirectorImageNode) => void;
    onDeleteImageNode: (nodeId: string) => void;
    onUploadModel: (file: File) => void;
    onImportPanorama: (file: File) => void;
    onUpdatePanorama: (patch: Partial<Pick<DirectorPanorama, "yaw" | "radius">>) => void;
    onRemovePanorama: () => void;
    onSetPathCollision: (enabled: boolean) => void;
}) {
    const { draft, modelAssets, imageNodes } = props;
    const panoramaInputRef = useRef<HTMLInputElement>(null);
    const addCameraMenuItems: MenuItem[] = [
        { key: "camera", icon: <Camera className="size-3.5" />, label: "添加摄影机", onClick: props.onAddCamera },
    ];
    const addLightMenuItems: MenuItem[] = [
        { key: "directional", icon: <Lightbulb className="size-3.5" />, label: "方向光", onClick: () => props.onAddLightOfType("directional", "方向光", [4, 6, 4], 2.4) },
        { key: "point", icon: <Lightbulb className="size-3.5" />, label: "点光源", onClick: () => props.onAddLightOfType("point", "点光源", [2, 3, 2], 1.5) },
        { key: "spot", icon: <Lightbulb className="size-3.5" />, label: "聚光灯", onClick: () => props.onAddLightOfType("spot", "聚光灯", [2, 4, 2], 2) },
        { key: "ambient", icon: <LampDesk className="size-3.5" />, label: "环境光", onClick: () => props.onAddLightOfType("ambient", "环境光", [0, 0, 0], 0.65) },
    ];
    const addObjectMenuItems: MenuItem[] = [
        { key: "actor", icon: <UserRound className="size-3.5" />, label: "演员", onClick: props.onAddActor },
        { key: "box", icon: <Box className="size-3.5" />, label: "立方体", onClick: () => props.onAddPrimitive("box", "立方体") },
        { key: "sphere", icon: <Circle className="size-3.5" />, label: "球体", onClick: () => props.onAddPrimitive("sphere", "球体") },
        { key: "cylinder", icon: <Cuboid className="size-3.5" />, label: "圆柱", onClick: () => props.onAddPrimitive("cylinder", "圆柱") },
        { key: "model", icon: <FileUp className="size-3.5" />, label: "上传模型", onClick: () => props.modelInputRef.current?.click() },
    ];

    return (
        <aside className="thin-scrollbar min-h-0 overflow-y-auto border-r" style={{ background: "var(--color-surface-panel)", borderColor: "var(--color-line)" }}>
            <PanelTitle title="场景对象" action={<AddMenuButton label="添加场景对象" items={addObjectMenuItems} />} />
            <div className="px-2 pb-2">
                {draft.objects.map((object) => <SceneRow key={object.id} active={props.selectedObjectId === object.id} icon={object.kind === "actor" || object.primitive === "character" ? <UserRound /> : object.kind === "model" ? <BoxSelect /> : object.kind === "billboard" ? <ImageIcon /> : <Cuboid />} label={object.name} visible={object.visible} onToggleVisible={() => props.onToggleObjectVisibility(object.id)} onClick={() => props.onSelectObject(object.id)} onDelete={() => props.onRemoveObject(object.id)} />)}
            </div>
            <PanelTitle title="摄影机" action={<AddMenuButton label="添加摄影机" items={addCameraMenuItems} />} />
            <div className="px-2 pb-2">{draft.cameras.map((camera) => <SceneRow key={camera.id} active={props.activeShotCameraId === camera.id && !props.selectedObjectId && !props.selectedLightId} icon={<Camera />} label={camera.name} onClick={() => props.onSelectCamera(camera.id)} onDelete={() => props.onRemoveCamera(camera.id)} />)}</div>
            <PanelTitle title="灯光" action={<AddMenuButton label="添加灯光" items={addLightMenuItems} />} />
            <div className="px-2 pb-2">{draft.lights.map((light) => <SceneRow key={light.id} active={props.selectedLightId === light.id} icon={<Lightbulb />} label={light.name} visible={light.visible !== false} onToggleVisible={() => props.onToggleLightVisibility(light.id)} onClick={() => props.onSelectLight(light.id)} onDelete={() => props.onRemoveLight(light.id)} />)}</div>
            <PanelTitle title="快速添加" />
            <div className="grid grid-cols-2 gap-1.5 px-2 pb-3">
                <QuickAdd label="演员" icon={<UserRound />} onClick={props.onAddActor} />
                <QuickAdd label="立方体" icon={<Box />} onClick={() => props.onAddPrimitive("box", "立方体")} />
                <QuickAdd label="球体" icon={<Circle />} onClick={() => props.onAddPrimitive("sphere", "球体")} />
                <QuickAdd label="圆柱" icon={<Cuboid />} onClick={() => props.onAddPrimitive("cylinder", "圆柱")} />
                <QuickAdd label="上传模型" icon={<FileUp />} onClick={() => props.modelInputRef.current?.click()} />
                <QuickAdd label="添加灯光" icon={<LampDesk />} onClick={props.onAddLight} />
            </div>
            {modelAssets.length ? <><PanelTitle title="3D 素材" /><div className="px-2 pb-3">{modelAssets.map((asset) => <SceneRow key={asset.id} icon={<BoxSelect />} label={asset.title} onClick={() => props.onAddModelAsset(asset)} />)}</div></> : null}
            {imageNodes.length ? <><PanelTitle title="画布图片立牌" /><div className="px-2 pb-3">{imageNodes.slice(0, 20).map((node) => <SceneRow key={node.id} icon={<ImageIcon />} label={node.title} onClick={() => props.onAddBillboard(node)} onDelete={() => props.onDeleteImageNode(node.id)} />)}</div></> : null}
            {/* 全景背景（fork 语义）：缩略图卡+yaw/radius 调节；导入走隐藏 file input。 */}
            <PanelTitle title="全景背景" />
            <div className="px-2 pb-3">
                {draft.panorama ? (
                    <div className="director-panorama-card">
                        <div className="flex items-center gap-1.5">
                            <img className="director-panorama-thumb" alt={`${draft.panorama.fileName} 全景图缩略图`} src={draft.panorama.url} />
                            <span className="min-w-0 flex-1 truncate text-[11px]" title={draft.panorama.fileName}>{draft.panorama.fileName}</span>
                            <button type="button" aria-label="移除全景背景" title="移除全景背景" className="grid size-6 shrink-0 place-items-center rounded opacity-60 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10" onClick={(event) => { props.onRemovePanorama(); releaseDirectorFocusAfterPointer(event); }}><Trash2 className="size-3.5" /></button>
                        </div>
                        <label className="mt-1.5 block text-[10px] opacity-70">朝向 {draft.panorama.yaw}°
                            <input type="range" min={DIRECTOR_PANORAMA_YAW_MIN} max={DIRECTOR_PANORAMA_YAW_MAX} step={1} value={draft.panorama.yaw} className="mt-0.5 w-full" aria-label="全景朝向" onChange={(event) => props.onUpdatePanorama({ yaw: Number(event.target.value) })} />
                        </label>
                        {draft.panorama.projectionMode === "backdrop" ? (
                            <label className="mt-1 flex items-center gap-1.5 text-[10px] opacity-70">半径
                                <input type="number" min={DIRECTOR_PANORAMA_RADIUS_MIN} max={DIRECTOR_PANORAMA_RADIUS_MAX} value={draft.panorama.radius} className="w-14 rounded border px-1 py-0.5 text-[10px]" style={{ borderColor: "var(--color-line)", background: "var(--color-surface-panel)" }} aria-label="全景球半径" onChange={(event) => { const value = Number(event.target.value); if (Number.isFinite(value)) props.onUpdatePanorama({ radius: Math.min(DIRECTOR_PANORAMA_RADIUS_MAX, Math.max(DIRECTOR_PANORAMA_RADIUS_MIN, value)) }); }} />
                            </label>
                        ) : null}
                    </div>
                ) : (
                    <button type="button" className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-dashed px-2 text-[10px] opacity-70 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/5" style={{ borderColor: "var(--color-line)" }} onClick={(event) => { panoramaInputRef.current?.click(); releaseDirectorFocusAfterPointer(event); }}>
                        <Globe className="size-3.5" />导入全景图
                    </button>
                )}
            </div>
            {/* 路径碰撞（fork 语义）：演员/轨迹对象推出道具包围盒，摄影机不穿地不穿物；约束只作用渲染位，不改数据。 */}
            <label className="mx-2 mb-2 flex items-center gap-2 text-[10px] leading-4 opacity-80">
                <input type="checkbox" className="accent-white/70" checked={Boolean(draft.pathCollisionEnabled)} aria-label="路径碰撞" onChange={(event) => props.onSetPathCollision(event.target.checked)} />
                <span>路径碰撞<span className="block opacity-60">演员不入道具、摄影机不穿地</span></span>
            </label>
            <input ref={props.modelInputRef} type="file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) props.onUploadModel(file); event.currentTarget.value = ""; }} />
            <input ref={panoramaInputRef} type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" className="hidden" aria-label="选择全景图" onChange={(event) => { const file = event.target.files?.[0]; if (file) props.onImportPanorama(file); event.currentTarget.value = ""; }} />
        </aside>
    );
}

function PanelTitle({ title, action }: { title: string; action?: ReactNode }) { return <div className="flex h-9 items-center px-3 text-[10px] font-semibold uppercase opacity-55"><span className="flex-1">{title}</span>{action}</div>; }

/**
 * 场景列表行。选择按钮点完必须释放焦点：
 *「点选对象 -> 按 Delete」是 delete-selected 快捷键的主流程，
 * 焦点留在按钮上会让守卫把 Delete 吃掉。
 */
function SceneRow({ active, icon, label, visible, onToggleVisible, onClick, onDelete }: { active?: boolean; icon: ReactElement; label: string; visible?: boolean; onToggleVisible?: () => void; onClick: () => void; onDelete?: () => void }) {
    return <div data-director-scene-row="true" className={`flex h-8 w-full items-center gap-1 px-1 text-left text-xs transition ${active ? "bg-black/10 dark:bg-white/10" : "hover:bg-black/5 dark:hover:bg-white/5"}`}>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 px-1 text-left" onClick={(event) => { onClick(); releaseDirectorFocusAfterPointer(event); }}>
            <span className="[&>svg]:size-3.5">{icon}</span>
            <span className={`truncate ${visible === false ? "opacity-40 line-through" : ""}`}>{label}</span>
        </button>
        {onToggleVisible ? <button type="button" aria-label={`${visible === false ? "显示" : "隐藏"}${label}`} title={visible === false ? `显示${label}` : `隐藏${label}`} aria-pressed={visible !== false} className="grid size-6 shrink-0 place-items-center rounded opacity-60 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10" onClick={(event) => { event.stopPropagation(); onToggleVisible(); releaseDirectorFocusAfterPointer(event); }}>{visible === false ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}</button> : null}
        {onDelete ? <button type="button" aria-label={`删除${label}`} title={`删除${label}`} className="grid size-6 shrink-0 place-items-center rounded opacity-60 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10" onClick={(event) => { event.stopPropagation(); onDelete(); releaseDirectorFocusAfterPointer(event); }}><Trash2 className="size-3.5" /></button> : null}
    </div>;
}

function AddMenuButton({ label, items }: { label: string; items: MenuItem[] }) {
    return <DropdownMenu>
        <DropdownMenuTrigger render={<button type="button" aria-label={label} title={label} className="grid size-8 shrink-0 place-items-center rounded-md transition hover:bg-black/5 dark:hover:bg-white/10"><Plus className="size-3.5" /></button>} />
        <DropdownMenuContent align="end">{items.map((item) => <DropdownMenuItem key={item.key} onClick={item.onClick}><span className="mr-1.5 inline-flex">{item.icon}</span>{item.label}</DropdownMenuItem>)}</DropdownMenuContent>
    </DropdownMenu>;
}

function QuickAdd({ label, icon, onClick }: { label: string; icon: ReactElement; onClick: () => void }) { return <button type="button" className="flex h-8 items-center gap-1.5 border px-2 text-[10px] transition hover:bg-black/5 dark:hover:bg-white/5" onClick={(event) => { onClick(); releaseDirectorFocusAfterPointer(event); }}><span className="[&>svg]:size-3.5">{icon}</span><span className="truncate">{label}</span></button>; }

/** 顶栏图标钮。点完必须释放焦点：焦点留在按钮上会让快捷键守卫吃掉 W/E/R/Delete。 */
export function DirectorIconButton({ label, disabled, children, onClick }: { label: string; disabled?: boolean; children: ReactNode; onClick: () => void }) { return <button type="button" aria-label={label} title={label} disabled={disabled} className="grid size-8 shrink-0 place-items-center rounded-md transition hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10" onClick={(event) => { onClick(); releaseDirectorFocusAfterPointer(event); }}>{children}</button>; }
