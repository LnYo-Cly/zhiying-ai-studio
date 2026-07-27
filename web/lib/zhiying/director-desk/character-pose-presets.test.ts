/**
 * 角色姿态预设系统单元测试
 * 测试13种姿态数据的完整性和功能正确性
 */

import { describe, it, expect, test } from '@jest/globals';
import {
  CHARACTER_POSE_PRESETS,
  getCharacterPosePreset,
  applyCharacterPosePreset
} from './character-pose-presets';

describe('角色姿态预设系统', () => {
  describe('CHARACTER_POSE_PRESETS 数据完整性', () => {
    it('应该包含13种姿态', () => {
      expect(CHARACTER_POSE_PRESETS).toHaveLength(13);
    });

    it('每个姿态应该有必需的字段', () => {
      CHARACTER_POSE_PRESETS.forEach(preset => {
        expect(preset).toHaveProperty('id');
        expect(preset).toHaveProperty('label');
        expect(preset).toHaveProperty('controls');
        expect(typeof preset.id).toBe('string');
        expect(typeof preset.label).toBe('string');
        expect(typeof preset.controls).toBe('object');
      });
    });

    it('姿态ID应该是唯一的', () => {
      const ids = CHARACTER_POSE_PRESETS.map(p => p.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(ids.length);
    });

    it('每个姿态应该有有效的控制点', () => {
      CHARACTER_POSE_PRESETS.forEach(preset => {
        Object.keys(preset.controls).forEach(key => {
          expect(typeof preset.controls[key]).toBe('number');
          expect(preset.controls[key]).toBeGreaterThanOrEqual(-180);
          expect(preset.controls[key]).toBeLessThanOrEqual(180);
        });
      });
    });
  });

  describe('getCharacterPosePreset', () => {
    it('应该返回正确的姿态预设', () => {
      const preset = getCharacterPosePreset('walk');
      expect(preset).toBeDefined();
      expect(preset?.id).toBe('walk');
      expect(preset?.label).toBe('行走');
    });

    it('未找到时应该返回站立姿态', () => {
      const preset = getCharacterPosePreset('non-existent');
      expect(preset).toBeDefined();
      expect(preset?.id).toBe('stand');
    });

    it('应该处理null和undefined输入', () => {
      const preset1 = getCharacterPosePreset(null);
      const preset2 = getCharacterPosePreset(undefined);
      expect(preset1?.id).toBe('stand');
      expect(preset2?.id).toBe('stand');
    });

    it('应该返回姿态的副本而不是引用', () => {
      const preset1 = getCharacterPosePreset('walk');
      const preset2 = getCharacterPosePreset('walk');
      expect(preset1).not.toBe(preset2);
      expect(preset1).toEqual(preset2);
    });
  });

  describe('applyCharacterPosePreset', () => {
    it('应该正确应用姿态到基础控制', () => {
      const baseControls = { 'body.pitch': 10 };
      const result = applyCharacterPosePreset('walk', baseControls);

      expect(result['body.pitch']).toBe(20); // walk姿态的body.pitch值
      expect(result['leftShoulder.pitch']).toBe(20);
      expect(result['rightShoulder.pitch']).toBe(-20);
    });

    it('应该保留基础控制中不被姿态覆盖的值', () => {
      const baseControls = { 'custom.control': 50 };
      const result = applyCharacterPosePreset('walk', baseControls);

      expect(result['custom.control']).toBe(50);
    });

    it('应该处理空的基础控制', () => {
      const result = applyCharacterPosePreset('walk', {});

      expect(Object.keys(result).length).toBeGreaterThan(0);
    });

    it('应该处理null基础控制', () => {
      const result = applyCharacterPosePreset('walk', null as any);

      expect(Object.keys(result).length).toBeGreaterThan(0);
    });

    it('应该应用正确的行走姿态控制点', () => {
      const result = applyCharacterPosePreset('walk', {});

      // 验证行走姿态的关键控制点
      expect(result['leftShoulder.pitch']).toBe(20);
      expect(result['rightShoulder.pitch']).toBe(-20);
      expect(result['leftHip.pitch']).toBe(-20);
      expect(result['rightHip.pitch']).toBe(20);
      expect(result['leftKnee.bend']).toBe(12);
      expect(result['rightKnee.bend']).toBe(4);
    });
  });

  describe('特定姿态数据验证', () => {
    it('站立姿态应该没有控制点修改', () => {
      const preset = getCharacterPosePreset('stand');
      expect(preset?.controls).toEqual({});
    });

    it('T型姿态应该设置手臂为T形', () => {
      const preset = getCharacterPosePreset('t-pose');
      expect(preset?.controls['leftShoulder.spread']).toBe(-70);
      expect(preset?.controls['rightShoulder.spread']).toBe(70);
    });

    it('跑步姿态应该比行走姿态有更大的动作幅度', () => {
      const runPose = getCharacterPosePreset('run');
      const walkPose = getCharacterPosePreset('walk');

      expect(Math.abs(runPose!.controls['leftShoulder.pitch']!)).toBeGreaterThan(Math.abs(walkPose!.controls['leftShoulder.pitch']!));
      expect(Math.abs(runPose!.controls['leftHip.pitch']!)).toBeGreaterThan(Math.abs(walkPose!.controls['leftHip.pitch']!));
    });

    it('蹲下姿态应该包含body.offsetY调整', () => {
      const preset = getCharacterPosePreset('crouch');
      expect(preset?.controls['body.offsetY']).toBe(-0.43);
    });

    it('跳跃姿态应该包含正向的body.offsetY', () => {
      const preset = getCharacterPosePreset('jump');
      expect(preset!.controls['body.offsetY']).toBeGreaterThan(0);
    });
  });

  describe('边界条件和错误处理', () => {
    it('应该处理所有13种姿态ID', () => {
      const poseIds = CHARACTER_POSE_PRESETS.map(p => p.id);

      poseIds.forEach(id => {
        const preset = getCharacterPosePreset(id);
        expect(preset).toBeDefined();
        expect(preset?.id).toBe(id);
      });
    });

    it('应该正确处理姿态控制点的数值范围', () => {
      CHARACTER_POSE_PRESETS.forEach(preset => {
        Object.values(preset.controls).forEach(value => {
          expect(value).toBeGreaterThanOrEqual(-180);
          expect(value).toBeLessThanOrEqual(180);
        });
      });
    });

    it('姿态标签应该是中文', () => {
      const hasChineseLabel = CHARACTER_POSE_PRESETS.some(preset =>
        /[一-龥]/.test(preset.label)
      );
      expect(hasChineseLabel).toBe(true);
    });
  });
});