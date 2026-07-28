/**
 * 知影角色路线编辑系统 - 工具函数测试
 * P0-角色路线编辑系统研究与设计
 * 团队A - 基础架构组
 */

import { describe, it, expect } from "vitest";
import {
  generateId,
  createEmptyRoute,
  createRoutePoint,
  addRoutePoint,
  removeRoutePoint,
  updateRoutePointPosition,
  getRoutePoint,
  calculateRouteTimestamps,
  normalizeRoute,
  validateRoute,
  cloneRoute,
  mergeRoutes,
  reverseRoute,
  positionToString,
  stringToPosition,
} from "./utils";
import type { Route } from "./types";

describe("utils - 工具函数", () => {
  describe("generateId", () => {
    it("应该生成唯一ID", () => {
      const id1 = generateId("test");
      const id2 = generateId("test");

      expect(id1).not.toBe(id2);
      expect(id1).toMatch(/^test-\d+-[a-z0-9]+$/);
    });

    it("应该支持自定义前缀", () => {
      const id = generateId("custom");
      expect(id).toMatch(/^custom-/);
    });
  });

  describe("createEmptyRoute", () => {
    it("应该创建空路线", () => {
      const route = createEmptyRoute("char-123");

      expect(route.characterId).toBe("char-123");
      expect(route.points).toEqual([]);
      expect(route.interpolationType).toBe("catmull-rom");
      expect(route.loop).toBe(false);
      expect(route.duration).toBe(10);
      expect(route.snapToGround).toBe(true);
    });

    it("应该生成唯一的路线ID", () => {
      const route1 = createEmptyRoute("char-123");
      const route2 = createEmptyRoute("char-123");

      expect(route1.id).not.toBe(route2.id);
    });
  });

  describe("createRoutePoint", () => {
    it("应该创建路线点", () => {
      const point = createRoutePoint([1, 2, 3], 0.5, "pose-123");

      expect(point.position).toEqual([1, 2, 3]);
      expect(point.timestamp).toBe(0.5);
      expect(point.poseId).toBe("pose-123");
      expect(point.id).toMatch(/^point-/);
    });

    it("应该创建可选参数的路线点", () => {
      const point = createRoutePoint([1, 2, 3]);

      expect(point.position).toEqual([1, 2, 3]);
      expect(point.timestamp).toBeUndefined();
      expect(point.poseId).toBeUndefined();
    });
  });

  describe("addRoutePoint", () => {
    it("应该在末尾添加路线点", () => {
      const route: Route = createEmptyRoute("char-123");
      const point = createRoutePoint([5, 5, 5]);

      const newRoute = addRoutePoint(route, point);

      expect(newRoute.points).toHaveLength(1);
      expect(newRoute.points[0]).toMatchObject({
        id: point.id,
        position: point.position,
        timestamp: 0,
      });
    });

    it("应该在指定位置插入路线点", () => {
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0]),
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      const newPoint = createRoutePoint([5, 0, 0]);
      const newRoute = addRoutePoint(route, newPoint, 1);

      expect(newRoute.points).toHaveLength(3);
      expect(newRoute.points[1]).toMatchObject({
        id: newPoint.id,
        position: newPoint.position,
        timestamp: 0.5,
      });
    });

    it("应该保持路线不可变性", () => {
      const route: Route = createEmptyRoute("char-123");
      const point = createRoutePoint([5, 5, 5]);

      const newRoute = addRoutePoint(route, point);

      expect(route.points).toHaveLength(0); // 原路线未修改
      expect(newRoute.points).toHaveLength(1); // 新路线已添加
    });
  });

  describe("removeRoutePoint", () => {
    it("应该删除指定的路线点", () => {
      const point1 = createRoutePoint([0, 0, 0]);
      const point2 = createRoutePoint([10, 0, 0]);
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [point1, point2],
        interpolationType: "catmull-rom",
      };

      const newRoute = removeRoutePoint(route, point2.id);

      expect(newRoute.points).toHaveLength(1);
      expect(newRoute.points[0]).toMatchObject({
        id: point1.id,
        position: point1.position,
        timestamp: 0,
      });
    });

    it("应该保持路线不可变性", () => {
      const point1 = createRoutePoint([0, 0, 0]);
      const point2 = createRoutePoint([10, 0, 0]);
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [point1, point2],
        interpolationType: "catmull-rom",
      };

      removeRoutePoint(route, point2.id);

      expect(route.points).toHaveLength(2); // 原路线未修改
    });
  });

  describe("updateRoutePointPosition", () => {
    it("应该更新路线点位置", () => {
      const point = createRoutePoint([0, 0, 0]);
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [point],
        interpolationType: "catmull-rom",
      };

      const newPosition: [number, number, number] = [5, 5, 5];
      const newRoute = updateRoutePointPosition(route, point.id, newPosition);

      expect(newRoute.points[0].position).toEqual(newPosition);
    });

    it("应该保持其他路线点不变", () => {
      const point1 = createRoutePoint([0, 0, 0]);
      const point2 = createRoutePoint([10, 0, 0]);
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [point1, point2],
        interpolationType: "catmull-rom",
      };

      const newPosition: [number, number, number] = [5, 5, 5];
      const newRoute = updateRoutePointPosition(route, point1.id, newPosition);

      expect(newRoute.points[0].position).toEqual(newPosition);
      expect(newRoute.points[1].position).toEqual([10, 0, 0]);
    });
  });

  describe("getRoutePoint", () => {
    it("应该找到存在的路线点", () => {
      const point = createRoutePoint([5, 5, 5]);
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [point],
        interpolationType: "catmull-rom",
      };

      const found = getRoutePoint(route, point.id);
      expect(found).toEqual(point);
    });

    it("应该返回null对于不存在的路线点", () => {
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [],
        interpolationType: "catmull-rom",
      };

      const found = getRoutePoint(route, "non-existent");
      expect(found).toBeNull();
    });
  });

  describe("calculateRouteTimestamps", () => {
    it("应该为所有路线点分配时间戳", () => {
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0]),
          createRoutePoint([5, 5, 5]),
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      const newRoute = calculateRouteTimestamps(route);

      expect(newRoute.points[0].timestamp).toBe(0);
      expect(newRoute.points[1].timestamp).toBe(0.5);
      expect(newRoute.points[2].timestamp).toBe(1);
    });

    it("应该保持路线不可变性", () => {
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0]),
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      calculateRouteTimestamps(route);

      expect(route.points[0].timestamp).toBeUndefined();
      expect(route.points[1].timestamp).toBeUndefined();
    });
  });

  describe("normalizeRoute", () => {
    it("应该补齐外部路线默认值并保持时间戳单调", () => {
      const route = normalizeRoute({
        id: "route-1",
        characterId: "char-123",
        points: [
          { id: "p1", position: [0, 0, 0], timestamp: 0.4 },
          { id: "p2", position: [5, 0, 0], timestamp: 0.8, poseId: "walk" },
          { id: "p3", position: [10, 0, 0], timestamp: 0.2 },
        ],
        interpolationType: "linear",
      });

      expect(route.duration).toBe(10);
      expect(route.snapToGround).toBe(true);
      expect(route.points.map((point) => point.timestamp)).toEqual([0, 0.8, 1]);
      expect(route.points[1]?.poseId).toBe("walk");
    });

    it("应该保留有效时长并修复无效时间戳", () => {
      const route = normalizeRoute({
        id: "route-1",
        characterId: "char-123",
        duration: 12.5,
        points: [
          { id: "p1", position: [0, 0, 0] },
          { id: "p2", position: [5, 0, 0], timestamp: Number.NaN },
          { id: "p3", position: [10, 0, 0] },
        ],
        interpolationType: "linear",
      });

      expect(route.duration).toBe(12.5);
      expect(route.points.map((point) => point.timestamp)).toEqual([0, 0.5, 1]);
    });
  });

  describe("validateRoute", () => {
    it("应该验证有效的路线", () => {
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0]),
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      const result = validateRoute(route);
      expect(result.isValid).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
    });

    it("应该检测无效的路线ID", () => {
      const route: Route = {
        id: "",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0]),
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      const result = validateRoute(route);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("路线缺少有效的ID");
    });

    it("应该检测无效的角色ID", () => {
      const route: Route = {
        id: "route-1",
        characterId: "",
        points: [
          createRoutePoint([0, 0, 0]),
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      const result = validateRoute(route);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("路线缺少关联的角色ID");
    });

    it("应该检测路线点数量不足", () => {
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      const result = validateRoute(route);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("路线至少需要2个点");
    });

    it("应该警告路线点数量过多", () => {
      const points = Array.from({ length: 201 }, () => createRoutePoint([0, 0, 0]));
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points,
        interpolationType: "catmull-rom",
      };

      const result = validateRoute(route);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("路线点数量不能超过200个");
    });

    it("应该拒绝不支持的插值类型", () => {
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0]),
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "unknown" as any,
      };

      const result = validateRoute(route);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("路线插值类型仅支持 Catmull-Rom 或 Linear");
    });

    it("应该拒绝非单调时间戳", () => {
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0], 0),
          createRoutePoint([5, 0, 0], 0.8),
          createRoutePoint([10, 0, 0], 0.4),
        ],
        interpolationType: "linear",
      };

      const result = validateRoute(route);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("路线点时间戳必须单调递增");
    });

    it("应该拒绝无效时长", () => {
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        duration: 0,
        points: [
          createRoutePoint([0, 0, 0]),
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "linear",
      };

      const result = validateRoute(route);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("路线时长必须为正数");
    });
  });

  describe("cloneRoute", () => {
    it("应该创建路线的深拷贝", () => {
      const original: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0]),
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      const cloned = cloneRoute(original);

      expect(cloned.id).not.toBe(original.id);
      expect(cloned.points.length).toBe(original.points.length);
      expect(cloned.characterId).toBe(original.characterId);
      expect(cloned.interpolationType).toBe(original.interpolationType);

      // 路线点也应该有新的ID
      expect(cloned.points[0].id).not.toBe(original.points[0].id);
    });
  });

  describe("mergeRoutes", () => {
    it("应该合并两条路线", () => {
      const route1: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0]),
          createRoutePoint([5, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      const route2: Route = {
        id: "route-2",
        characterId: "char-123",
        points: [
          createRoutePoint([5, 0, 0]),
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      const merged = mergeRoutes(route1, route2);

      expect(merged.points).toHaveLength(4);
      expect(merged.points[0].position).toEqual([0, 0, 0]);
      expect(merged.points[3].position).toEqual([10, 0, 0]);
    });
  });

  describe("reverseRoute", () => {
    it("应该反转路线点的顺序", () => {
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0]),
          createRoutePoint([5, 5, 5]),
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      const reversed = reverseRoute(route);

      expect(reversed.points[0].position).toEqual([10, 0, 0]);
      expect(reversed.points[1].position).toEqual([5, 5, 5]);
      expect(reversed.points[2].position).toEqual([0, 0, 0]);
    });

    it("应该反转时间戳", () => {
      const route: Route = {
        id: "route-1",
        characterId: "char-123",
        points: [
          createRoutePoint([0, 0, 0]),
          { id: "p2", position: [5, 5, 5], timestamp: 0.5 },
          createRoutePoint([10, 0, 0]),
        ],
        interpolationType: "catmull-rom",
      };

      const reversed = reverseRoute(route);

      expect(reversed.points[0].timestamp).toBe(0);
      expect(reversed.points[1].timestamp).toBe(0.5);
      expect(reversed.points[2].timestamp).toBe(1);
    });
  });

  describe("positionToString", () => {
    it("应该将位置转换为字符串", () => {
      const str = positionToString([1.234, 2.345, 3.456]);
      expect(str).toBe("(1.23, 2.35, 3.46)");
    });

    it("应该处理负数", () => {
      const str = positionToString([-1.5, -2.5, -3.5]);
      expect(str).toBe("(-1.50, -2.50, -3.50)");
    });
  });

  describe("stringToPosition", () => {
    it("应该解析标准格式", () => {
      const pos = stringToPosition("1.5, 2.5, 3.5");
      expect(pos).toEqual([1.5, 2.5, 3.5]);
    });

    it("应该解析括号格式", () => {
      const pos = stringToPosition("(1.5, 2.5, 3.5)");
      expect(pos).toEqual([1.5, 2.5, 3.5]);
    });

    it("应该处理负数", () => {
      const pos = stringToPosition("-1.5, -2.5, -3.5");
      expect(pos).toEqual([-1.5, -2.5, -3.5]);
    });

    it("应该拒绝无效格式", () => {
      expect(stringToPosition("invalid")).toBeNull();
      expect(stringToPosition("1, 2")).toBeNull(); // 只有2个坐标
      expect(stringToPosition("1, 2, 3, 4")).toBeNull(); // 4个坐标
    });

    it("应该拒绝非数值", () => {
      expect(stringToPosition("a, b, c")).toBeNull();
    });
  });
});
