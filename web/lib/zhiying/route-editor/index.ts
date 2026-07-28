/**
 * 知影角色路线编辑系统 - 主模块
 * P0-角色路线编辑系统研究与设计
 * 团队A - 基础架构组
 */

// 类型定义
export type {
  RoutePoint,
  InterpolationType,
  Route,
  RouteEditorConfig,
  RoutePlaybackState,
  RouteEditorEvent,
  InterpolationResult,
  RouteValidationResult,
} from "./types";

// 曲线插值算法
export {
  interpolateRoute,
  getRoutePositionAtTime,
  calculateRouteLength,
  validateRoutePoints,
} from "./spline";

// 工具函数
export {
  generateId,
  createEmptyRoute,
  createRoutePoint,
  addRoutePoint,
  removeRoutePoint,
  updateRoutePointPosition,
  getRoutePoint,
  calculateRouteTimestamps,
  normalizeRouteTimestamps,
  normalizeRoute,
  validateRoute,
  cloneRoute,
  mergeRoutes,
  reverseRoute,
  positionToString,
  stringToPosition,
} from "./utils";

// 默认配置
export const DEFAULT_ROUTE_EDITOR_CONFIG = {
  maxPoints: 200,
  defaultInterpolation: "catmull-rom" as const,
  defaultDuration: 10,
  showGrid: true,
  showAxes: true,
} as const;

// 版本信息
export const ROUTE_EDITOR_VERSION = "1.0.0" as const;
