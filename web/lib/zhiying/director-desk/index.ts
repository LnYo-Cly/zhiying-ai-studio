/**
 * 知影3D导演台集成模块
 * 导出导演台相关的类型、数据和工具函数
 */

// 类型定义
export type {
  CharacterPoseId,
  CharacterControlKey,
  CharacterPosePreset,
  DirectorTransform,
  DirectorCharacter,
  EnhancedDirectorDeskContext,
  DirectorInput,
  DirectorPanorama,
} from "./types";

// 姿态预设数据和工具
export {
  CHARACTER_POSE_PRESETS,
  getCharacterPosePreset,
  applyCharacterPosePreset,
} from "./character-pose-presets";

// 工具函数
export {
  mergePoseControls,
  getPoseControlValue,
  normalizePoseId,
  validatePoseControls,
} from "./utils";

// 类型常量
export const DIRECTOR_DESK_VERSION = "1.0.0" as const;
export const SUPPORTED_POSE_COUNT = 13;