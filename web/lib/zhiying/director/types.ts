export type DirectorVec3 = [number, number, number];
export type DirectorQuat = [number, number, number, number];

export type DirectorTransform = {
    position: DirectorVec3;
    rotation: DirectorVec3;
    scale: DirectorVec3;
};

export type DirectorPrimitiveKind = "box" | "sphere" | "cylinder" | "plane" | "character";
export type DirectorObjectKind = "primitive" | "model" | "actor" | "billboard";
export type DirectorPose = "neutral" | "stand" | "t_pose" | "walk" | "run" | "sit" | "squat" | "kneel_single" | "kneel_double" | "hands_hips" | "lean" | "bow" | "think" | "fight" | "kick" | "throw" | "push" | "wave" | "reach" | "arms_crossed" | "phone";
export type DirectorCameraMove = "static" | "push_in" | "pull_out" | "pan_left" | "pan_right" | "tilt_up" | "tilt_down" | "orbit_left" | "orbit_right" | "handheld";
export type DirectorShotSize = "extreme_wide" | "wide" | "full" | "medium" | "close_up" | "extreme_close_up";
export type DirectorRenderMode = "beauty" | "clay" | "depth" | "normal" | "pose";
export type DirectorKeyframeEasing = "step" | "linear" | "smooth" | "custom";
/** 自定义缓动的三次贝塞尔控制点 [x1,y1,x2,y2]（fork RouteCustomEasing 语义）。 */
export type DirectorCubicBezier = [number, number, number, number];

export type DirectorKeyframe = {
    id: string;
    time: number;
    transform: DirectorTransform;
    /** 摄影机专用：该时刻的焦点。缺省沿用摄影机静态 target（旧数据语义不变）。 */
    target?: DirectorVec3;
    /** 摄影机专用：该时刻的视场角。缺省沿用摄影机静态 fov（pilot 记录会写入）。 */
    fov?: number;
    easing?: DirectorKeyframeEasing;
    /** easing==="custom" 时的贝塞尔控制点；缺省按线性处理。 */
    easingCurve?: DirectorCubicBezier;
};

export type DirectorFingerBone =
    | "leftThumb1" | "leftThumb2" | "leftThumb3" | "leftIndex1" | "leftIndex2" | "leftIndex3" | "leftMiddle1" | "leftMiddle2" | "leftMiddle3" | "leftRing1" | "leftRing2" | "leftRing3" | "leftPinky1" | "leftPinky2" | "leftPinky3"
    | "rightThumb1" | "rightThumb2" | "rightThumb3" | "rightIndex1" | "rightIndex2" | "rightIndex3" | "rightMiddle1" | "rightMiddle2" | "rightMiddle3" | "rightRing1" | "rightRing2" | "rightRing3" | "rightPinky1" | "rightPinky2" | "rightPinky3";

export type DirectorHumanoidBone = "root" | "hips" | "spine" | "chest" | "neck" | "head" | "leftShoulder" | "leftUpperArm" | "leftLowerArm" | "leftHand" | "rightShoulder" | "rightUpperArm" | "rightLowerArm" | "rightHand" | "leftUpperLeg" | "leftLowerLeg" | "leftFoot" | "rightUpperLeg" | "rightLowerLeg" | "rightFoot" | DirectorFingerBone;

export type DirectorBoneKeyframe = {
    id: string;
    time: number;
    rotation: DirectorQuat;
    easing?: DirectorKeyframeEasing;
    easingCurve?: DirectorCubicBezier;
};

export type DirectorBoneTrack = {
    bone: DirectorHumanoidBone;
    keyframes: DirectorBoneKeyframe[];
};

/**
 * 时间轴上一个可删除关键帧的定位信息。
 * 三类覆盖当前时间轴真正可见的关键帧轨道：对象 transform、对象骨骼、摄影机。
 */
export type DirectorKeyframeDeleteTarget =
    | { track: "object-transform"; objectId: string; keyframeId: string }
    | { track: "object-bone"; objectId: string; bone: DirectorHumanoidBone; keyframeId: string }
    | { track: "camera"; cameraId: string; keyframeId: string };

/** 骨架族（fork 三 rig 语义的数据面）：按骨骼命名识别骨架来源，指导映射与展示。 */
export type DirectorRigProfile = "mixamo" | "ue4" | "bip" | "generic" | "unknown";

export type DirectorRig = {
    status: "unmapped" | "ready";
    boneMap: Partial<Record<DirectorHumanoidBone, string>>;
    animationNames: string[];
    /** 侦测到的骨架族；旧数据缺省为 unknown。 */
    profile?: DirectorRigProfile;
};

export type DirectorPersonaBodyType = "slim" | "standard" | "stocky" | "burly";
export type DirectorPersonaHeightPolicy = "auto" | "grounded" | "free";

/**
 * 演员语义人设（updream 对齐）：体型/身高/姿势微调/移动辅助。
 * 全部可选——旧场景数据不迁移；渲染层按缺省语义处理 undefined。
 */
export type DirectorPersona = {
    bodyType?: DirectorPersonaBodyType;
    /** 目标身高（厘米），驱动模型整体缩放。 */
    heightCm?: number;
    /** 前倾角（度），绕躯干 X 轴。 */
    postureLean?: number;
    /** 转身角（度），绕躯干 Y 轴。 */
    postureTurn?: number;
    /** 侧倾角（度），绕躯干 Z 轴。 */
    postureTilt?: number;
    /** 移动辅助：自动规避碰撞（F6 碰撞接管执行层，此字段为语义标记）。 */
    avoidCollision?: boolean;
    /** 移动辅助：限制在场景范围。 */
    clampToScene?: boolean;
    safeDistanceM?: number;
    heightPolicy?: DirectorPersonaHeightPolicy;
};

export type DirectorMotionClip = {
    id: string;
    name: string;
    sourceAnimation: string;
    start: number;
    duration: number;
    playbackRate: number;
    loop: boolean;
};

export type DirectorObject = {
    id: string;
    name: string;
    kind: DirectorObjectKind;
    primitive?: DirectorPrimitiveKind;
    transform: DirectorTransform;
    color: string;
    visible: boolean;
    castShadow: boolean;
    receiveShadow: boolean;
    pose?: DirectorPose;
    rig?: DirectorRig;
    motionClips?: DirectorMotionClip[];
    activeMotionClipId?: string;
    boneOverrides?: Partial<Record<DirectorHumanoidBone, DirectorQuat>>;
    boneTracks?: DirectorBoneTrack[];
    persona?: DirectorPersona;
    sourceNodeId?: string;
    assetId?: string;
    storageKey?: string;
    url?: string;
    mimeType?: string;
    keyframes: DirectorKeyframe[];
};

export type DirectorCamera = {
    id: string;
    name: string;
    transform: DirectorTransform;
    target: DirectorVec3;
    focalLength: number;
    fov: number;
    aperture: number;
    focusDistance: number;
    near: number;
    far: number;
    keyframes: DirectorKeyframe[];
};

export type DirectorLight = {
    id: string;
    name: string;
    type: "directional" | "point" | "spot" | "ambient";
    /** 缺省视为 true；false 时灯光不参与渲染。 */
    visible?: boolean;
    transform: DirectorTransform;
    color: string;
    intensity: number;
    angle?: number;
    penumbra?: number;
    castShadow: boolean;
};

export type DirectorShot = {
    id: string;
    name: string;
    cameraId: string;
    duration: number;
    fps: 24 | 25 | 30;
    shotSize: DirectorShotSize;
    cameraMove: DirectorCameraMove;
    prompt: string;
    previewNodeId?: string;
    depthNodeId?: string;
    normalNodeId?: string;
};

/** 全景背景（storyai fork 语义）：equirectangular=真 2:1 等距柱状图；backdrop=普通图投影适配的内翻球。 */
export type DirectorPanorama = {
    /** 持久化地址：storage URI 或 data: URL（blob: 不允许入库——刷新即死）。 */
    url: string;
    fileName: string;
    projectionMode: "equirectangular" | "backdrop";
    /** 背景水平转角（度），转 backgroundRotation.y / dome rotation。 */
    yaw: number;
    /** backdrop dome 半径。 */
    radius: number;
};

export type DirectorScene = {
    id: string;
    version: 1;
    title: string;
    background: string;
    environmentIntensity: number;
    gridVisible: boolean;
    /** 全景背景；null/缺省=纯色背景，旧场景不迁移。 */
    panorama?: DirectorPanorama | null;
    /** 路径碰撞（fork pathCollision）：演员/运动对象被推出道具包围盒，摄影机不穿地不穿物。缺省 false。 */
    pathCollisionEnabled?: boolean;
    objects: DirectorObject[];
    cameras: DirectorCamera[];
    lights: DirectorLight[];
    shots: DirectorShot[];
    activeShotId: string;
    createdAt: string;
    updatedAt: string;
};

export type DirectorSceneOutput = {
    scene: DirectorScene;
    shot: DirectorShot;
    prompt: string;
    beauty: Blob;
    depth?: Blob;
    normal?: Blob;
    clayVideo?: Blob;
    clayVideoMimeType?: string;
};
