/**
 * 知影角色路线编辑系统 - 曲线插值算法
 * P0-角色路线编辑系统研究与设计
 * 团队A - 基础架构组
 */

import type { RoutePoint, InterpolationType, InterpolationResult } from "./types";
import { normalizeRouteTimestamps } from "./utils";

/**
 * 3D向量类型 (用于插值计算)
 */
type Vec3 = [number, number, number];

/**
 * 向量加法
 */
function vec3Add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/**
 * 向量减法
 */
function vec3Sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/**
 * 向量标量乘法
 */
function vec3Scale(v: Vec3, scalar: number): Vec3 {
  return [v[0] * scalar, v[1] * scalar, v[2] * scalar];
}

/**
 * Catmull-Rom样条插值
 * 在p1和p2之间插值，使用p0和p3作为控制点
 *
 * @param p0 - 第一个控制点
 * @param p1 - 第二个控制点 (段起点)
 * @param p2 - 第三个控制点 (段终点)
 * @param p3 - 第四个控制点
 * @param t - 插值参数 [0, 1]
 * @returns 插值点位置
 */
function catmullRomInterpolate(
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  t: number
): Vec3 {
  const t2 = t * t;
  const t3 = t2 * t;

  // Catmull-Rom基函数
  // P(t) = 0.5 * ((2*P1) + (-P0 + P2)*t + (2*P0 - 5*P1 + 4*P2 - P3)*t^2 + (-P0 + 3*P1 - 3*P2 + P3)*t^3)

  const c0 = vec3Scale(p1, 2);
  const c1 = vec3Scale(vec3Sub(p2, p0), t);
  const c2 = vec3Scale(
    vec3Sub(vec3Add(vec3Sub(vec3Scale(p0, 2), vec3Scale(p1, 5)), vec3Scale(p2, 4)), p3),
    t2
  );
  const c3 = vec3Scale(
    vec3Add(
      vec3Sub(vec3Scale(p1, 3), p0),
      vec3Sub(p3, vec3Scale(p2, 3))
    ),
    t3
  );

  const result = vec3Scale(vec3Add(vec3Add(vec3Add(c0, c1), c2), c3), 0.5);
  return result;
}

/**
 * 线性插值
 */
function linearInterpolate(p1: Vec3, p2: Vec3, t: number): Vec3 {
  return [
    p1[0] + (p2[0] - p1[0]) * t,
    p1[1] + (p2[1] - p1[1]) * t,
    p1[2] + (p2[2] - p1[2]) * t,
  ];
}

/**
 * 获取路线点的位置向量
 */
function getPointPosition(point: RoutePoint): Vec3 {
  return point.position;
}

/**
 * 获取辅助控制点 (用于Catmull-Rom首尾处理)
 * 策略: 重复端点以保持切线方向
 */
function getControlPoint(points: RoutePoint[], index: number, offset: number): RoutePoint {
  const targetIndex = index + offset;

  // 边界处理: 重复端点
  if (targetIndex < 0) {
    return points[0];
  }
  if (targetIndex >= points.length) {
    return points[points.length - 1];
  }

  return points[targetIndex];
}

/**
 * 路线插值计算
 * 根据指定的插值算法计算路线上的点
 *
 * @param points - 路线点数组
 * @param interpolationType - 插值算法类型
 * @param segmentCount - 每段插值点数 (控制平滑度)
 * @returns 插值结果数组
 */
export function interpolateRoute(
  points: RoutePoint[],
  interpolationType: InterpolationType,
  segmentCount: number = 20
): InterpolationResult[] {
  if (points.length < 2) {
    return [];
  }

  const timedPoints = normalizeRouteTimestamps(points);
  const results: InterpolationResult[] = [];

  for (let i = 0; i < timedPoints.length - 1; i++) {
    const startTimestamp = timedPoints[i].timestamp ?? 0;
    const endTimestamp = timedPoints[i + 1].timestamp ?? 1;

    for (let s = 0; s < segmentCount; s++) {
      const t = s / segmentCount;
      const globalT = startTimestamp + (endTimestamp - startTimestamp) * t;

      let position: Vec3;

      if (interpolationType === "catmull-rom") {
        // Catmull-Rom需要4个控制点
        const p0 = getPointPosition(getControlPoint(timedPoints, i, -1));
        const p1 = getPointPosition(timedPoints[i]);
        const p2 = getPointPosition(timedPoints[i + 1]);
        const p3 = getPointPosition(getControlPoint(timedPoints, i + 1, 1));

        position = catmullRomInterpolate(p0, p1, p2, p3, t);
      } else {
        const p1 = getPointPosition(timedPoints[i]);
        const p2 = getPointPosition(timedPoints[i + 1]);

        position = linearInterpolate(p1, p2, t);
      }

      results.push({
        position,
        timestamp: globalT,
        pointIndex: i,
      });
    }
  }

  // 添加最后一个点
  const lastPoint = timedPoints[timedPoints.length - 1];
  results.push({
    position: lastPoint.position,
    timestamp: 1,
    pointIndex: points.length - 1,
  });

  return results;
}

/**
 * 在指定时间戳获取路线位置
 *
 * @param points - 路线点数组
 * @param interpolationType - 插值算法类型
 * @param timestamp - 时间戳 [0, 1]
 * @returns 插值结果，如果时间戳无效则返回null
 */
export function getRoutePositionAtTime(
  points: RoutePoint[],
  interpolationType: InterpolationType,
  timestamp: number
): InterpolationResult | null {
  if (points.length < 2 || !Number.isFinite(timestamp) || timestamp < 0 || timestamp > 1) {
    return null;
  }

  const hasExplicitTimestamps = points.some(
    (point) => typeof point.timestamp === "number" && Number.isFinite(point.timestamp)
  );
  const timedPoints = hasExplicitTimestamps ? normalizeRouteTimestamps(points) : points;

  // 边界处理
  if (timestamp === 0) {
    return {
      position: timedPoints[0].position,
      timestamp: 0,
      pointIndex: 0,
    };
  }

  if (timestamp === 1) {
    return {
      position: timedPoints[timedPoints.length - 1].position,
      timestamp: 1,
      pointIndex: timedPoints.length - 1,
    };
  }

  let segmentIndex: number;
  let segmentT: number;

  if (!hasExplicitTimestamps) {
    const scaledTimestamp = timestamp * (points.length - 1);
    segmentIndex = Math.min(Math.floor(scaledTimestamp), points.length - 2);
    segmentT = scaledTimestamp - segmentIndex;
  } else {
    segmentIndex = timedPoints.length - 2;
    for (let i = 0; i < timedPoints.length - 1; i++) {
      if (timestamp <= (timedPoints[i + 1].timestamp ?? 1)) {
        segmentIndex = i;
        break;
      }
    }

    const segmentStart = timedPoints[segmentIndex].timestamp ?? 0;
    const segmentEnd = timedPoints[segmentIndex + 1].timestamp ?? 1;
    segmentT = segmentEnd === segmentStart ? 0 : (timestamp - segmentStart) / (segmentEnd - segmentStart);
  }

  let position: Vec3;

  if (interpolationType === "catmull-rom") {
    const p0 = getPointPosition(getControlPoint(timedPoints, segmentIndex, -1));
    const p1 = getPointPosition(timedPoints[segmentIndex]);
    const p2 = getPointPosition(timedPoints[segmentIndex + 1]);
    const p3 = getPointPosition(getControlPoint(timedPoints, segmentIndex + 1, 1));

    position = catmullRomInterpolate(p0, p1, p2, p3, segmentT);
  } else {
    const p1 = getPointPosition(timedPoints[segmentIndex]);
    const p2 = getPointPosition(timedPoints[segmentIndex + 1]);

    position = linearInterpolate(p1, p2, segmentT);
  }

  return {
    position,
    timestamp,
    pointIndex: segmentIndex,
  };
}

/**
 * 计算路线总长度 (近似值)
 * 用于性能监控和路线复杂度评估
 */
export function calculateRouteLength(
  points: RoutePoint[],
  interpolationType: InterpolationType
): number {
  if (points.length < 2) {
    return 0;
  }

  const interpolated = interpolateRoute(points, interpolationType, 10);
  let length = 0;

  for (let i = 1; i < interpolated.length; i++) {
    const prev = interpolated[i - 1].position;
    const curr = interpolated[i].position;

    const dx = curr[0] - prev[0];
    const dy = curr[1] - prev[1];
    const dz = curr[2] - prev[2];

    length += Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  return length;
}

/**
 * 验证路线数据有效性
 */
export function validateRoutePoints(points: RoutePoint[]): {
  isValid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (points.length < 2) {
    errors.push("路线至少需要2个点");
  }

  if (points.length > 200) {
    errors.push("路线点数量不能超过200个");
  }

  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    const previousTimestamp = points[i - 1]?.timestamp;

    if (!point.id || point.id.trim() === "") {
      errors.push(`路线点${i}缺少有效的ID`);
    }

    if (!Array.isArray(point.position) || point.position.length !== 3) {
      errors.push(`路线点${i}的位置坐标无效`);
    }

    // 检查坐标是否为有限数
    const [x, y, z] = point.position;
    if (!isFinite(x) || !isFinite(y) || !isFinite(z)) {
      errors.push(`路线点${i}的坐标包含非有限数值`);
    }

    // 检查时间戳
    if (
      point.timestamp !== undefined &&
      (!Number.isFinite(point.timestamp) || point.timestamp < 0 || point.timestamp > 1)
    ) {
      errors.push(`路线点${i}的时间戳必须在[0,1]范围内`);
    }

    if (
      i > 0 &&
      point.timestamp !== undefined &&
      previousTimestamp !== undefined &&
      point.timestamp < previousTimestamp
    ) {
      errors.push(`路线点${i}的时间戳必须单调递增`);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}
