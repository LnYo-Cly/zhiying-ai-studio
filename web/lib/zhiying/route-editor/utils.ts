/**
 * 知影角色路线编辑系统 - 工具函数
 * P0-角色路线编辑系统研究与设计
 * 团队A - 基础架构组
 */

import type { Route, RoutePoint, RouteValidationResult } from "./types";

/**
 * 生成唯一ID
 */
export function generateId(prefix: string = "route"): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * 创建空路线
 */
export function createEmptyRoute(characterId: string): Route {
  return {
    id: generateId("route"),
    characterId,
    points: [],
    interpolationType: "catmull-rom",
    loop: false,
    duration: 10, // 默认10秒
    snapToGround: true,
  };
}

/**
 * 创建路线点
 */
export function createRoutePoint(
  position: [number, number, number],
  timestamp?: number,
  poseId?: string
): RoutePoint {
  return {
    id: generateId("point"),
    position,
    timestamp,
    poseId,
  };
}

/**
 * 规范化时间戳，使路线覆盖完整时长且按点顺序单调不减。
 */
export function normalizeRouteTimestamps(points: RoutePoint[], loop = false): RoutePoint[] {
  const lastIndex = points.length - 1;
  let previousTimestamp = 0;
  const epsilon = 0.000001;

  return points.map((point, index) => {
    const defaultTimestamp = index / (loop ? Math.max(points.length, 1) : Math.max(lastIndex, 1));
    const requestedTimestamp =
      typeof point.timestamp === "number" && Number.isFinite(point.timestamp)
        ? point.timestamp
        : defaultTimestamp;
    const remaining = lastIndex - index;
    const maxTimestamp = loop
      ? 1 - (remaining + 1) * epsilon
      : index === lastIndex
        ? 1
        : 1 - remaining * epsilon;
    const timestamp = index === 0
      ? 0
      : !loop && index === lastIndex
        ? 1
        : Math.min(maxTimestamp, Math.max(previousTimestamp + epsilon, requestedTimestamp));

    previousTimestamp = timestamp;
    return { ...point, timestamp };
  });
}

/**
 * 补齐由外部编辑器提供的路线默认值。
 */
export function normalizeRoute(route: Route): Route {
  return {
    ...route,
    duration:
      typeof route.duration === "number" &&
      Number.isFinite(route.duration) &&
      route.duration > 0
        ? route.duration
        : 10,
    snapToGround: route.snapToGround ?? true,
    points: normalizeRouteTimestamps(route.points, route.loop),
  };
}

/**
 * 添加路线点到路线
 */
export function addRoutePoint(route: Route, point: RoutePoint, index?: number): Route {
  const newPoints = [...route.points];

  if (index === undefined) {
    newPoints.push(point);
  } else {
    newPoints.splice(index, 0, point);
  }

  return {
    ...route,
    points: normalizeRouteTimestamps(newPoints, route.loop),
  };
}

/**
 * 删除路线点
 */
export function removeRoutePoint(route: Route, pointId: string): Route {
  return {
    ...route,
    points: normalizeRouteTimestamps(route.points.filter((p) => p.id !== pointId), route.loop),
  };
}

/**
 * 更新路线点位置
 */
export function updateRoutePointPosition(
  route: Route,
  pointId: string,
  newPosition: [number, number, number]
): Route {
  return {
    ...route,
    points: normalizeRouteTimestamps(
      route.points.map((p) =>
        p.id === pointId ? { ...p, position: newPosition } : p
      ),
      route.loop
    ),
  };
}

/**
 * 获取路线点
 */
export function getRoutePoint(route: Route, pointId: string): RoutePoint | null {
  return route.points.find((p) => p.id === pointId) || null;
}

/**
 * 计算路线时间戳
 * 自动为路线点分配时间戳 (基于顺序均匀分布)
 */
export function calculateRouteTimestamps(route: Route): Route {
  const points = normalizeRouteTimestamps(route.points.map((point) => ({ ...point, timestamp: undefined })), route.loop);

  return {
    ...route,
    points,
  };
}

/**
 * 验证路线数据
 */
export function validateRoute(route: Route): RouteValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 基本结构验证
  if (!route.id || route.id.trim() === "") {
    errors.push("路线缺少有效的ID");
  }

  if (!route.characterId || route.characterId.trim() === "") {
    errors.push("路线缺少关联的角色ID");
  }

  if (!Array.isArray(route.points)) {
    errors.push("路线点数据格式无效");
    return { isValid: false, errors, warnings };
  }

  // 路线点数量检查
  if (route.points.length < 2) {
    errors.push("路线至少需要2个点");
  }

  if (route.points.length > 200) {
    errors.push("路线点数量不能超过200个");
  }

  // 路线点验证
  for (let i = 0; i < route.points.length; i++) {
    const point = route.points[i];

    if (!point.id || point.id.trim() === "") {
      errors.push(`路线点${i}缺少有效的ID`);
    }

    if (!Array.isArray(point.position) || point.position.length !== 3) {
      errors.push(`路线点${i}的位置坐标无效`);
    } else {
      const [x, y, z] = point.position;
      if (!isFinite(x) || !isFinite(y) || !isFinite(z)) {
        errors.push(`路线点${i}的坐标包含非有限数值`);
      }
    }

    if (
      point.timestamp !== undefined &&
      (!Number.isFinite(point.timestamp) || point.timestamp < 0 || point.timestamp > 1)
    ) {
      errors.push(`路线点${i}的时间戳必须在[0,1]范围内`);
    }
  }

  if (
    route.duration !== undefined &&
    (!Number.isFinite(route.duration) || route.duration <= 0)
  ) {
    errors.push("路线时长必须为正数");
  }

  // 时间戳顺序检查
  if (route.points.length >= 2) {
    let lastTimestamp = -1;
    for (const point of route.points) {
      if (point.timestamp !== undefined) {
        if (point.timestamp < lastTimestamp) {
          errors.push("路线点时间戳必须单调递增");
          break;
        }
        lastTimestamp = point.timestamp;
      }
    }
  }

  // 插值类型检查
  if (route.interpolationType !== "catmull-rom" && route.interpolationType !== "linear") {
    errors.push("路线插值类型仅支持 Catmull-Rom 或 Linear");
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * 克隆路线
 */
export function cloneRoute(route: Route): Route {
  return {
    ...route,
    id: generateId("route"),
    points: route.points.map((point) => ({
      ...point,
      id: generateId("point"),
    })),
  };
}

/**
 * 合并两条路线
 * 将route2的点追加到route1末尾
 */
export function mergeRoutes(route1: Route, route2: Route): Route {
  return {
    ...route1,
    points: normalizeRouteTimestamps([...route1.points, ...route2.points], route1.loop),
  };
}

/**
 * 反转路线
 */
export function reverseRoute(route: Route): Route {
  const reversedPoints = [...route.points].reverse();

  return {
    ...route,
    points: normalizeRouteTimestamps(reversedPoints.map((point) => ({ ...point, timestamp: undefined })), route.loop),
  };
}

/**
 * 路线点位置到字符串
 * 用于显示和调试
 */
export function positionToString(position: [number, number, number]): string {
  const [x, y, z] = position;
  return `(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`;
}

/**
 * 字符串到路线点位置
 * 用于解析用户输入
 */
export function stringToPosition(str: string): [number, number, number] | null {
  try {
    // 支持 "x,y,z" 或 "(x,y,z)" 格式
    const cleaned = str.replace(/[()]/g, "").trim();
    const parts = cleaned.split(",").map((s) => parseFloat(s.trim()));

    if (parts.length === 3 && parts.every((v) => isFinite(v))) {
      return parts as [number, number, number];
    }

    return null;
  } catch {
    return null;
  }
}
