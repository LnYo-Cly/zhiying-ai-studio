/**
 * 知影3D导演台 - 工具函数
 * 提供姿态控制和数据处理的实用函数
 */

import type { CharacterPoseId, CharacterControlKey, CharacterPosePreset } from "./types";
import { CHARACTER_POSE_PRESETS } from "./character-pose-presets";

/**
 * 合并姿态控制参数
 * 多个控制参数对象合并，后面的覆盖前面的
 */
export function mergePoseControls(
  ...controlSets: Array<Record<string, number> | undefined>
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const controls of controlSets) {
    if (controls) {
      Object.assign(result, controls);
    }
  }
  return result;
}

/**
 * 获取姿态控制点值
 * 安全获取控制参数值，不存在时返回默认值
 */
export function getPoseControlValue(
  controls: Record<string, number>,
  key: CharacterControlKey,
  defaultValue: number = 0
): number {
  return controls[key] ?? defaultValue;
}

/**
 * 标准化姿态ID
 * 将各种可能的输入转换为有效的姿态ID
 */
export function normalizePoseId(input: string | null | undefined): CharacterPoseId | null {
  if (!input) return null;

  // 检查是否为有效的姿态ID
  const validIds: CharacterPoseId[] = [
    "stand", "t-pose", "walk", "run", "sit", "crouch",
    "kneel-one", "kneel-two", "hands-on-hips", "lean", "bow", "wave", "jump"
  ];

  if (validIds.includes(input as CharacterPoseId)) {
    return input as CharacterPoseId;
  }

  // 尝试模糊匹配
  const normalized = input.toLowerCase().replace(/[^a-z0-9-]/g, "");
  const matched = validIds.find(id => id.toLowerCase().replace(/[^a-z0-9-]/g, "") === normalized);

  return matched ?? null;
}

/**
 * 验证姿态控制参数
 * 检查控制参数值是否在合理范围内
 */
export function validatePoseControls(
  controls: Record<string, number>
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  for (const [key, value] of Object.entries(controls)) {
    // 角度值范围检查 (-180 到 180)
    if (key.includes(".pitch") || key.includes(".yaw") || key.includes(".roll")) {
      if (value < -180 || value > 180) {
        errors.push(`${key}: 角度值 ${value} 超出范围 (-180 到 180)`);
      }
    }

    // 伸缩值范围检查 (-180 到 180)
    if (key.includes(".spread") || key.includes(".bend")) {
      if (value < -180 || value > 180) {
        errors.push(`${key}: 伸缩值 ${value} 超出范围 (-180 到 180)`);
      }
    }

    // 偏移值范围检查 (-1 到 1)
    if (key.includes(".offsetY")) {
      if (value < -1 || value > 1) {
        errors.push(`${key}: 偏移值 ${value} 超出范围 (-1 到 1)`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * 计算两个姿态之间的差异
 * 返回控制参数的差异对象
 */
export function computePoseDifference(
  fromPoseId: string,
  toPoseId: string
): Record<string, number> {
  const fromPreset = CHARACTER_POSE_PRESETS.find(p => p.id === fromPoseId);
  const toPreset = CHARACTER_POSE_PRESETS.find(p => p.id === toPoseId);

  if (!fromPreset || !toPreset) {
    return {};
  }

  const differences: Record<string, number> = {};
  const allKeys = new Set([
    ...Object.keys(fromPreset.controls),
    ...Object.keys(toPreset.controls)
  ]);

  for (const key of allKeys) {
    const fromValue = fromPreset.controls[key as CharacterControlKey] ?? 0;
    const toValue = toPreset.controls[key as CharacterControlKey] ?? 0;

    if (fromValue !== toValue) {
      differences[key] = toValue - fromValue;
    }
  }

  return differences;
}

/**
 * 姿态过渡参数
 */
export interface PoseTransitionOptions {
  /** 过渡持续时间 (秒) */
  duration?: number;
  /** 缓动函数类型 */
  easing?: "linear" | "ease-in" | "ease-out" | "ease-in-out";
  /** 是否自动应用 */
  autoApply?: boolean;
}

/**
 * 创建姿态过渡数据
 * 生成用于动画过渡的插值数据
 */
export function createPoseTransitionData(
  fromPoseId: string,
  toPoseId: string,
  options: PoseTransitionOptions = {}
): {
  fromControls: Record<string, number>;
  toControls: Record<string, number>;
  differences: Record<string, number>;
  duration: number;
  easing: string;
} {
  const fromPreset = CHARACTER_POSE_PRESETS.find(p => p.id === fromPoseId);
  const toPreset = CHARACTER_POSE_PRESETS.find(p => p.id === toPoseId);

  const fromControls = fromPreset?.controls ?? {};
  const toControls = toPreset?.controls ?? {};
  const differences = computePoseDifference(fromPoseId, toPoseId);

  return {
    fromControls,
    toControls,
    differences,
    duration: options.duration ?? 1.0,
    easing: options.easing ?? "ease-in-out",
  };
}