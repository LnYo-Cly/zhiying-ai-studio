/**
 * 知影角色路线编辑系统 - 曲线插值算法测试
 * P0-角色路线编辑系统研究与设计
 * 团队A - 基础架构组
 */

import { describe, it, expect } from "vitest";
import {
  interpolateRoute,
  getRoutePositionAtTime,
  calculateRouteLength,
  validateRoutePoints,
} from "./spline";
import type { RoutePoint } from "./types";

describe("spline - 曲线插值算法", () => {
  describe("interpolateRoute", () => {
    it("应该处理空路线点数组", () => {
      const points: RoutePoint[] = [];
      const result = interpolateRoute(points, "catmull-rom");
      expect(result).toEqual([]);
    });

    it("应该处理单个路线点", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [0, 0, 0] },
      ];
      const result = interpolateRoute(points, "catmull-rom");
      expect(result).toEqual([]);
    });

    it("应该正确插值两个点 (线性)", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [0, 0, 0] },
        { id: "p2", position: [10, 0, 0] },
      ];

      const result = interpolateRoute(points, "linear", 10);

      expect(result.length).toBeGreaterThan(0);
      expect(result[0].position).toEqual([0, 0, 0]); // 起点
      expect(result[result.length - 1].position).toEqual([10, 0, 0]); // 终点
    });

    it("应该正确插值多个点 (Catmull-Rom)", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [0, 0, 0] },
        { id: "p2", position: [5, 5, 0] },
        { id: "p3", position: [10, 0, 0] },
      ];

      const result = interpolateRoute(points, "catmull-rom", 20);

      expect(result.length).toBeGreaterThan(0);
      expect(result[0].position).toEqual([0, 0, 0]); // 起点
      expect(result[result.length - 1].position).toEqual([10, 0, 0]); // 终点

      // 检查时间戳递增
      for (let i = 1; i < result.length; i++) {
        expect(result[i].timestamp).toBeGreaterThanOrEqual(result[i - 1].timestamp);
      }
    });

    it("应该使用路线点时间戳生成非均匀时间轴", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [0, 0, 0], timestamp: 0 },
        { id: "p2", position: [10, 0, 0], timestamp: 0.25 },
        { id: "p3", position: [20, 0, 0], timestamp: 1 },
      ];

      const result = interpolateRoute(points, "linear", 4);

      expect(result[4].timestamp).toBe(0.25);
      expect(result[4].position).toEqual([10, 0, 0]);
    });
  });

  describe("getRoutePositionAtTime", () => {
    const testPoints: RoutePoint[] = [
      { id: "p1", position: [0, 0, 0] },
      { id: "p2", position: [5, 5, 5] },
      { id: "p3", position: [10, 0, 0] },
    ];

    it("应该返回起点位置 (t=0)", () => {
      const result = getRoutePositionAtTime(testPoints, "catmull-rom", 0);
      expect(result).not.toBeNull();
      expect(result?.position).toEqual([0, 0, 0]);
      expect(result?.pointIndex).toBe(0);
    });

    it("应该返回终点位置 (t=1)", () => {
      const result = getRoutePositionAtTime(testPoints, "catmull-rom", 1);
      expect(result).not.toBeNull();
      expect(result?.position).toEqual([10, 0, 0]);
      expect(result?.pointIndex).toBe(2);
    });

    it("应该返回中间位置 (t=0.5)", () => {
      const result = getRoutePositionAtTime(testPoints, "catmull-rom", 0.5);
      expect(result).not.toBeNull();
      expect(result?.timestamp).toBe(0.5);

      expect(result?.position).toEqual([5, 5, 5]);
    });

    it("应该按路线点时间戳查找位置", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [0, 0, 0], timestamp: 0 },
        { id: "p2", position: [10, 0, 0], timestamp: 0.25 },
        { id: "p3", position: [20, 0, 0], timestamp: 1 },
      ];

      const result = getRoutePositionAtTime(points, "linear", 0.5);

      expect(result?.position[0]).toBeCloseTo(13.333, 3);
      expect(result?.pointIndex).toBe(1);
    });

    it("应该处理无效时间戳", () => {
      const result1 = getRoutePositionAtTime(testPoints, "catmull-rom", -0.1);
      const result2 = getRoutePositionAtTime(testPoints, "catmull-rom", 1.1);
      const result3 = getRoutePositionAtTime(testPoints, "catmull-rom", Number.NaN);

      expect(result1).toBeNull();
      expect(result2).toBeNull();
      expect(result3).toBeNull();
    });

    it("应该处理空路线点数组", () => {
      const result = getRoutePositionAtTime([], "catmull-rom", 0.5);
      expect(result).toBeNull();
    });
  });

  describe("calculateRouteLength", () => {
    it("应该计算直线距离", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [0, 0, 0] },
        { id: "p2", position: [10, 0, 0] },
      ];

      const length = calculateRouteLength(points, "linear");
      expect(length).toBeCloseTo(10, 0); // 允许一定误差
    });

    it("应该计算对角线距离", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [0, 0, 0] },
        { id: "p2", position: [10, 10, 10] },
      ];

      const length = calculateRouteLength(points, "linear");
      const expected = Math.sqrt(10 * 10 + 10 * 10 + 10 * 10); // √300 ≈ 17.32
      expect(length).toBeCloseTo(expected, 0);
    });

    it("应该处理空路线", () => {
      const length = calculateRouteLength([], "catmull-rom");
      expect(length).toBe(0);
    });

    it("应该处理单点路线", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [5, 5, 5] },
      ];

      const length = calculateRouteLength(points, "catmull-rom");
      expect(length).toBe(0);
    });
  });

  describe("validateRoutePoints", () => {
    it("应该验证有效的路线点", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [0, 0, 0] },
        { id: "p2", position: [10, 0, 0] },
      ];

      const result = validateRoutePoints(points);
      expect(result.isValid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it("应该检测路线点数量不足", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [0, 0, 0] },
      ];

      const result = validateRoutePoints(points);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("路线至少需要2个点");
    });

    it("应该检测路线点数量过多", () => {
      const points: RoutePoint[] = Array.from({ length: 201 }, (_, i) => ({
        id: `p${i}`,
        position: [i, 0, 0],
      }));

      const result = validateRoutePoints(points);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("路线点数量不能超过200个");
    });

    it("应该检测无效的ID", () => {
      const points: RoutePoint[] = [
        { id: "", position: [0, 0, 0] },
        { id: "p2", position: [10, 0, 0] },
      ];

      const result = validateRoutePoints(points);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes("ID"))).toBe(true);
    });

    it("应该检测无效的位置坐标", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [0, 0] as any }, // 错误: 只有2个坐标
        { id: "p2", position: [10, 0, 0] },
      ];

      const result = validateRoutePoints(points);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes("坐标"))).toBe(true);
    });

    it("应该检测非有限的坐标值", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [NaN, 0, 0] },
        { id: "p2", position: [10, 0, 0] },
      ];

      const result = validateRoutePoints(points);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes("非有限数值"))).toBe(true);
    });

    it("应该检测无效的时间戳", () => {
      const points: RoutePoint[] = [
        { id: "p1", position: [0, 0, 0], timestamp: -0.1 },
        { id: "p2", position: [10, 0, 0] },
      ];

      const result = validateRoutePoints(points);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes("时间戳"))).toBe(true);
    });
  });

  describe("性能测试", () => {
    it("应该在合理时间内处理大量路线点", () => {
      const points: RoutePoint[] = Array.from({ length: 100 }, (_, i) => ({
        id: `p${i}`,
        position: [i * 10, 0, 0],
      }));

      const start = performance.now();
      const result = interpolateRoute(points, "catmull-rom", 20);
      const duration = performance.now() - start;

      expect(result.length).toBeGreaterThan(0);
      expect(duration).toBeLessThan(50); // 应该在50ms内完成
    });

    it("应该在合理时间内进行时间戳查询", () => {
      const points: RoutePoint[] = Array.from({ length: 100 }, (_, i) => ({
        id: `p${i}`,
        position: [i * 10, 0, 0],
      }));

      const start = performance.now();
      for (let t = 0; t <= 1; t += 0.01) {
        getRoutePositionAtTime(points, "catmull-rom", t);
      }
      const duration = performance.now() - start;

      expect(duration).toBeLessThan(100); // 100次查询应该在100ms内完成
    });
  });
});
