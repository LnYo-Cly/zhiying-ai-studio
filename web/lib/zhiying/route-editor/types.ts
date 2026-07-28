/**
 * 知影角色路线编辑系统 - 类型定义
 * P0-角色路线编辑系统研究与设计
 * 团队A - 基础架构组
 */

/**
 * 路线点定义
 * 表示角色在3D空间中的单个路径点
 */
export interface RoutePoint {
  /** 唯一标识符 */
  id: string;
  /** 3D位置坐标 [x, y, z] */
  position: [number, number, number];
  /** 时间轴时间戳 (0-1范围，相对于总时长) */
  timestamp?: number;
  /** 关联姿态ID (可选) */
  poseId?: string;
}

/**
 * 插值算法类型
 */
export type InterpolationType = "catmull-rom" | "linear";

/**
 * 路线定义
 * 表示角色的完整移动路径
 */
export interface Route {
  /** 路线唯一标识符 */
  id: string;
  /** 关联角色ID */
  characterId: string;
  /** 路线点集合 (按时间顺序排列) */
  points: RoutePoint[];
  /** 插值算法类型 */
  interpolationType: InterpolationType;
  /** 是否循环播放 */
  loop?: boolean;
  /** 总时长 (秒) */
  duration?: number;
  /** 是否贴地移动，缺省为 true */
  snapToGround?: boolean;
}

/**
 * 路线编辑器配置
 */
export interface RouteEditorConfig {
  /** 最大路线点数量 */
  maxPoints: number;
  /** 默认插值算法 */
  defaultInterpolation: InterpolationType;
  /** 默认路线时长 (秒) */
  defaultDuration: number;
  /** 是否显示网格 */
  showGrid: boolean;
  /** 是否显示坐标轴 */
  showAxes: boolean;
}

/**
 * 路线播放状态
 */
export interface RoutePlaybackState {
  /** 是否正在播放 */
  isPlaying: boolean;
  /** 当前播放时间 (秒) */
  currentTime: number;
  /** 当前播放进度 (0-1) */
  progress: number;
  /** 当前位置 (3D坐标) */
  currentPosition: [number, number, number] | null;
  /** 当前应用的姿态ID */
  currentPoseId: string | null;
}

/**
 * 路线编辑事件
 */
export type RouteEditorEvent =
  | { type: "point-added"; point: RoutePoint; index: number }
  | { type: "point-removed"; pointId: string; index: number }
  | { type: "point-moved"; pointId: string; newPosition: [number, number, number] }
  | { type: "route-selected"; routeId: string }
  | { type: "playback-started" }
  | { type: "playback-paused" }
  | { type: "playback-stopped" }
  | { type: "playback-progress"; progress: number };

/**
 * 插值结果
 */
export interface InterpolationResult {
  /** 插值点位置 */
  position: [number, number, number];
  /** 插值点时间戳 (0-1) */
  timestamp: number;
  /** 对应的路线点索引 (用于姿态切换) */
  pointIndex: number;
}

/**
 * 路线验证结果
 */
export interface RouteValidationResult {
  /** 是否有效 */
  isValid: boolean;
  /** 错误信息 */
  errors: string[];
  /** 警告信息 */
  warnings: string[];
}
