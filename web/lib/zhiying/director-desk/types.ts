/**
 * 知影3D导演台集成类型定义
 * 基于 LnYo-Cly/storyai-3d-director-desk fork版本
 * 集成角色姿态系统核心功能
 */

/**
 * 角色姿态预设ID
 * 支持的基础姿态集合
 */
export type CharacterPoseId =
  | "stand"
  | "t-pose"
  | "walk"
  | "run"
  | "sit"
  | "crouch"
  | "kneel-one"
  | "kneel-two"
  | "hands-on-hips"
  | "lean"
  | "bow"
  | "wave"
  | "jump";

/**
 * 骨骼控制点映射
 * 支持的骨骼控制点定义
 */
export type CharacterControlKey =
  | "body.pitch"
  | "body.yaw"
  | "body.roll"
  | "body.offsetY"
  | "torso.pitch"
  | "torso.yaw"
  | "torso.roll"
  | "head.pitch"
  | "head.yaw"
  | "head.roll"
  | "leftShoulder.pitch"
  | "leftShoulder.yaw"
  | "leftShoulder.roll"
  | "leftShoulder.spread"
  | "leftShoulder.twist"
  | "rightShoulder.pitch"
  | "rightShoulder.yaw"
  | "rightShoulder.roll"
  | "rightShoulder.spread"
  | "rightShoulder.twist"
  | "leftElbow.bend"
  | "rightElbow.bend"
  | "leftHand.pitch"
  | "leftHand.yaw"
  | "leftHand.roll"
  | "rightHand.pitch"
  | "rightHand.yaw"
  | "rightHand.roll"
  | "leftHip.pitch"
  | "leftHip.yaw"
  | "leftHip.roll"
  | "leftHip.spread"
  | "rightHip.pitch"
  | "rightHip.yaw"
  | "rightHip.roll"
  | "rightHip.spread"
  | "leftKnee.bend"
  | "rightKnee.bend"
  | "leftFoot.pitch"
  | "leftFoot.yaw"
  | "leftFoot.roll"
  | "rightFoot.pitch"
  | "rightFoot.yaw"
  | "rightFoot.roll";

/**
 * 角色姿态预设定义
 * 静态姿态配置，用于角色初始状态设定
 */
export interface CharacterPosePreset {
  /** 姿态唯一标识符 */
  id: CharacterPoseId;
  /** 姿态显示名称 */
  label: string;
  /** 骨骼控制点参数映射表 */
  controls: Partial<Record<CharacterControlKey, number>>;
}

/**
 * 3D变换参数
 * 用于描述对象在3D空间中的位置、旋转和缩放
 */
export interface DirectorTransform {
  /** 位置坐标 [x, y, z] */
  position: [number, number, number];
  /** 旋转角度 [pitch, yaw, roll] (度) */
  rotation: [number, number, number];
  /** 缩放比例 [scaleX, scaleY, scaleZ] */
  scale: [number, number, number];
}

/**
 * 角色对象定义
 * 3D场景中的角色对象
 */
export interface DirectorCharacter {
  /** 对象唯一ID */
  id: string;
  /** 对象类型标识 */
  kind: "character";
  /** 角色名称 */
  name: string;
  /** 角色颜色 (十六进制) */
  color: string;
  /** 3D变换参数 */
  transform: DirectorTransform;
  /** 当前应用的姿态ID */
  poseId?: CharacterPoseId;
  /** 自定义骨骼控制参数 (覆盖预设) */
  poseControls?: Partial<Record<CharacterControlKey, number>>;
  /** 人群组ID (如果属于人群组) */
  crowdId?: string | null;
  /** 是否可见 */
  visible?: boolean;
  /** 是否锁定 (禁止编辑) */
  locked?: boolean;
}

/**
 * 导演台上下文接口扩展
 * 现有导演台iframe通信协议的增强版本
 */
export interface EnhancedDirectorDeskContext {
  // === 现有字段 ===
  prompt: string;
  inputs: DirectorInput[];
  panorama?: DirectorPanorama;

  // === 新增字段 ===

  /** 角色姿态预设数据 */
  characterPosePresets?: CharacterPosePreset[];

  /** 当前选中的角色ID */
  selectedObjectId?: string | null;

  /** 当前选中对象的变换参数 */
  selectedObjectTransform?: DirectorTransform;

  /** 场景中的所有角色对象 */
  characters?: DirectorCharacter[];

  /** 导演台操作类型 */
  operation?: "view" | "edit" | "capture";

  /** 捕获的参考帧数据URL */
  capturedFrameUrl?: string;
}

/**
 * 导演输入资产 (现有类型)
 */
export interface DirectorInput {
  kind: string;
  id: string;
  title: string;
  url?: string;
}

/**
 * 全景场景配置 (现有类型)
 */
export interface DirectorPanorama {
  url: string;
  yaw: number;
  radius: number;
}