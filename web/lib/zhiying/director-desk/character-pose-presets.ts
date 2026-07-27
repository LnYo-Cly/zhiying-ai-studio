/**
 * 知影3D导演台 - 角色姿态预设数据
 * 基于 LnYo-Cly/storyai-3d-director-desk fork版本
 * 移植并适配知影项目的姿态系统
 */

import type { CharacterPosePreset } from "./types";

/**
 * 角色姿态预设数据集合
 * 包含11种基础姿态，覆盖常见的人物姿态需求
 */
export const CHARACTER_POSE_PRESETS: CharacterPosePreset[] = [
  {
    id: "stand",
    label: "站立",
    controls: {},
  },
  {
    id: "t-pose",
    label: "T型",
    controls: {
      "leftShoulder.spread": -70,
      "rightShoulder.spread": 70,
      "leftShoulder.pitch": 15,
      "rightShoulder.pitch": 15,
      "leftElbow.bend": 10,
      "rightElbow.bend": 10,
    },
  },
  {
    id: "walk",
    label: "行走",
    controls: {
      "leftShoulder.pitch": 20,
      "rightShoulder.pitch": -20,
      "leftHip.pitch": -20,
      "rightHip.pitch": 20,
      "leftKnee.bend": 12,
      "rightKnee.bend": 4,
    },
  },
  {
    id: "run",
    label: "跑步",
    controls: {
      "leftShoulder.pitch": 42,
      "rightShoulder.pitch": -42,
      "leftHip.pitch": -35,
      "rightHip.pitch": 40,
      "leftKnee.bend": 28,
      "rightKnee.bend": 18,
    },
  },
  {
    id: "sit",
    label: "坐姿",
    controls: {
      "torso.pitch": -10,
      "leftHip.pitch": 80,
      "rightHip.pitch": 80,
      "leftKnee.bend": 90,
      "rightKnee.bend": 90,
    },
  },
  {
    id: "crouch",
    label: "蹲下",
    controls: {
      "body.offsetY": -0.43,
      "body.pitch": -26,
      "torso.pitch": -24,
      "head.pitch": 22,
      "leftHip.pitch": 92,
      "rightHip.pitch": 92,
      "leftKnee.bend": 112,
      "rightKnee.bend": 112,
      "leftShoulder.pitch": 52,
      "rightShoulder.pitch": 50,
      "leftShoulder.spread": -10,
      "rightShoulder.spread": 10,
      "leftElbow.bend": 80,
      "rightElbow.bend": 76,
    },
  },
  {
    id: "kneel-one",
    label: "单膝跪",
    controls: {
      "body.offsetY": -0.42,
      "body.pitch": -16,
      "torso.pitch": -10,
      "head.pitch": 12,
      "leftHip.pitch": 68,
      "leftKnee.bend": 86,
      "leftFoot.pitch": 20,
      "rightHip.pitch": -15,
      "rightKnee.bend": 80,
      "rightFoot.pitch": 60,
      "leftShoulder.pitch": 5,
      "leftShoulder.spread": 10,
      "leftShoulder.twist": -10,
      "leftElbow.bend": 30,
      "rightShoulder.pitch": -18,
      "rightShoulder.spread": 10,
      "rightElbow.bend": 18,
    },
  },
  {
    id: "kneel-two",
    label: "双膝跪",
    controls: {
      "body.offsetY": -0.4,
      "body.pitch": 2,
      "torso.pitch": 8,
      "head.pitch": -2,
      "leftShoulder.pitch": -10,
      "rightShoulder.pitch": -10,
      "leftShoulder.spread": -5,
      "rightShoulder.spread": 5,
      "leftElbow.bend": 8,
      "rightElbow.bend": 8,
      "leftHip.pitch": -8,
      "rightHip.pitch": -8,
      "leftKnee.bend": 126,
      "rightKnee.bend": 126,
      "leftFoot.pitch": -20,
      "rightFoot.pitch": -20,
    },
  },
  {
    id: "hands-on-hips",
    label: "叉腰",
    controls: {
      "leftShoulder.pitch": -36,
      "rightShoulder.pitch": -36,
      "leftShoulder.spread": 0,
      "rightShoulder.spread": 0,
      "leftShoulder.twist": 80,
      "rightShoulder.twist": -80,
      "leftElbow.bend": 86,
      "rightElbow.bend": 86,
      "leftHand.roll": -35,
      "rightHand.roll": 35,
    },
  },
  {
    id: "lean",
    label: "倚靠",
    controls: {
      "body.roll": -10,
      "leftHip.spread": -8,
      "rightHip.spread": 8,
      "head.roll": 6,
    },
  },
  {
    id: "bow",
    label: "鞠躬",
    controls: {
      "body.pitch": 32,
      "torso.pitch": 18,
      "head.pitch": -42,
      "leftHip.pitch": 12,
      "rightHip.pitch": 12,
      "leftKnee.bend": 8,
      "rightKnee.bend": 8,
      "leftShoulder.pitch": -8,
      "rightShoulder.pitch": -8,
      "leftElbow.bend": 4,
      "rightElbow.bend": 4,
    },
  },
  {
    id: "wave",
    label: "挥手",
    controls: {
      "rightShoulder.pitch": -40,
      "rightShoulder.spread": 60,
      "rightShoulder.twist": -90,
      "rightElbow.bend": 90,
      "rightHand.roll": -90,
      "head.pitch": -8,
      "head.yaw": -12,
      "torso.yaw": 6,
    },
  },
  {
    id: "jump",
    label: "跳跃",
    controls: {
      "body.offsetY": 0.32,
      "leftHip.pitch": -45,
      "rightHip.pitch": -55,
      "leftKnee.bend": 80,
      "rightKnee.bend": 75,
      "leftFoot.pitch": -30,
      "rightFoot.pitch": -35,
      "leftShoulder.pitch": 35,
      "rightShoulder.pitch": 30,
      "leftElbow.bend": 25,
      "rightElbow.bend": 20,
      "torso.pitch": 8,
      "head.pitch": -12,
    },
  },
];

/**
 * 获取角色姿态预设
 * @param poseId - 姿态ID
 * @returns 姿态预设对象，未找到时返回站立姿态
 */
export function getCharacterPosePreset(poseId: string | null | undefined): CharacterPosePreset {
  const preset = CHARACTER_POSE_PRESETS.find((p) => p.id === poseId);
  return preset ?? CHARACTER_POSE_PRESETS[0]; // 默认返回站立姿态
}

/**
 * 应用角色姿态预设到基础控制参数
 * @param poseId - 姿态ID
 * @param baseControls - 基础控制参数
 * @returns 应用姿态后的控制参数
 */
export function applyCharacterPosePreset(
  poseId: string | null | undefined,
  baseControls: Record<string, number> = {}
): Record<string, number> {
  const preset = getCharacterPosePreset(poseId);
  return { ...baseControls, ...preset.controls };
}