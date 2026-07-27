# 知影3D导演台集成指南

## 🚀 快速开始

### 安装和导入

```typescript
// 导入导演台模块
import {
  CHARACTER_POSE_PRESETS,
  getCharacterPosePreset,
  applyCharacterPosePreset,
  type EnhancedDirectorDeskContext,
  type DirectorCharacter,
} from "@/lib/zhiying/director-desk";
```

### 基础使用示例

#### 1. 应用角色姿态

```typescript
// 应用"行走"姿态到基础控制参数
const baseControls = {};
const walkControls = applyCharacterPosePreset("walk", baseControls);

console.log(walkControls);
// {
//   "leftShoulder.pitch": 20,
//   "rightShoulder.pitch": -20,
//   "leftHip.pitch": -20,
//   "rightHip.pitch": 20,
//   "leftKnee.bend": 12,
//   "rightKnee.bend": 4
// }
```

#### 2. 导演台iframe通信

```typescript
// 构建增强的导演台上下文
const directorContext: EnhancedDirectorDeskContext = {
  // 现有字段
  prompt: "帮我在场景中添加一个行走的角色",
  inputs: [],
  panorama: {
    url: "https://example.com/panorama.jpg",
    yaw: 90,
    radius: 50
  },

  // 新增字段
  characterPosePresets: CHARACTER_POSE_PRESETS,
  selectedObjectId: "character-001",
  selectedObjectTransform: {
    position: [0, 0, 0],
    rotation: [0, 90, 0],
    scale: [1, 1, 1]
  },
  characters: [
    {
      id: "character-001",
      kind: "character",
      name: "角色1",
      color: "#4F8EF7",
      transform: {
        position: [0, 0, 0],
        rotation: [0, 90, 0],
        scale: [1, 1, 1]
      },
      poseId: "walk"
    }
  ],
  operation: "edit"
};

// 发送到iframe
iframeRef.current?.contentWindow.postMessage({
  type: "DIRECTOR_DESK_CONTEXT",
  context: directorContext
}, "*");
```

#### 3. 姿态选择UI组件

```typescript
import { useState } from "react";
import { CHARACTER_POSE_PRESETS, applyCharacterPosePreset } from "@/lib/zhiying/director-desk";

function PoseSelector({ onPoseSelect }: { onPoseSelect: (poseId: string) => void }) {
  const [selectedPose, setSelectedPose] = useState<string>("stand");

  return (
    <div className="pose-selector">
      <h3>选择角色姿态</h3>
      <div className="pose-grid">
        {CHARACTER_POSE_PRESETS.map(preset => (
          <button
            key={preset.id}
            className={`pose-item ${selectedPose === preset.id ? 'active' : ''}`}
            onClick={() => {
              setSelectedPose(preset.id);
              onPoseSelect(preset.id);
            }}
          >
            <div className="pose-icon">{getPoseIcon(preset.id)}</div>
            <div className="pose-label">{preset.label}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function getPoseIcon(poseId: string): string {
  const icons: Record<string, string> = {
    "stand": "🧍",
    "walk": "🚶",
    "run": "🏃",
    "sit": "🪑",
    "crouch": "🧎",
    "kneel-one": "🙇",
    "kneel-two": "🙇‍♂️",
    "wave": "👋",
    "jump": "🦘",
  };
  return icons[poseId] || "🧍";
}
```

## 🔧 高级用法

### 姿态过渡动画

```typescript
import { createPoseTransitionData } from "@/lib/zhiying/director-desk";

// 创建从"站立"到"跑步"的过渡动画
const transitionData = createPoseTransitionData("stand", "run", {
  duration: 2.0,  // 2秒过渡
  easing: "ease-in-out"
});

console.log(transitionData);
// {
//   fromControls: {},
//   toControls: { "leftShoulder.pitch": 42, ... },
//   differences: { "leftShoulder.pitch": 42, ... },
//   duration: 2.0,
//   easing: "ease-in-out"
// }

// 在动画循环中使用
function animatePose(progress: number) {
  const currentControls = {};
  
  for (const [key, diff] of Object.entries(transitionData.differences)) {
    const fromValue = transitionData.fromControls[key] ?? 0;
    const toValue = fromValue + diff;
    const easeProgress = applyEasing(progress, transitionData.easing);
    currentControls[key] = fromValue + (toValue - fromValue) * easeProgress;
  }
  
  return currentControls;
}

function applyEasing(t: number, easing: string): number {
  switch (easing) {
    case "ease-in": return t * t;
    case "ease-out": return t * (2 - t);
    case "ease-in-out": return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
    default: return t; // linear
  }
}
```

### 姿态验证

```typescript
import { validatePoseControls } from "@/lib/zhiying/director-desk";

const customControls = {
  "leftShoulder.pitch": 200,  // 超出范围
  "rightShoulder.pitch": -50,
  "body.offsetY": 0.5
};

const validation = validatePoseControls(customControls);

if (!validation.valid) {
  console.error("姿态参数验证失败:");
  validation.errors.forEach(error => console.error(`  - ${error}`));
  // 输出:
  // 姿态参数验证失败:
  //   - leftShoulder.pitch: 角度值 200 超出范围 (-180 到 180)
}
```

### 姿态差异计算

```typescript
import { computePoseDifference } from "@/lib/zhiying/director-desk";

// 计算两个姿态之间的差异
const differences = computePoseDifference("stand", "run");

console.log("从站立到跑步需要调整的控制点:");
for (const [key, value] of Object.entries(differences)) {
  console.log(`  ${key}: ${value > 0 ? '+' : ''}${value}`);
}

// 输出:
// 从站立到跑步需要调整的控制点:
//   leftShoulder.pitch: +42
//   rightShoulder.pitch: -42
//   leftHip.pitch: -35
//   rightHip.pitch: +40
//   leftKnee.bend: +28
//   rightKnee.bend: +18
```

## 🌐 与现有系统集成

### 扩展画布节点类型

```typescript
// 在 workflow-model.ts 中扩展节点类型
export interface WorkflowNode {
  // ... 现有字段

  // 导演台集成字段
  directorDeskContext?: EnhancedDirectorDeskContext;
  characterPoseData?: {
    selectedPoseId: CharacterPoseId;
    customControls: Record<string, number>;
  };
}
```

### Agent工具集成

```typescript
// Studio Agent 可以使用姿态系统
const agentTools = [
  {
    name: "set_character_pose",
    description: "设置3D场景中角色的姿态",
    parameters: {
      type: "object",
      properties: {
        characterId: { type: "string", description: "角色ID" },
        poseId: {
          type: "string",
          enum: CHARACTER_POSE_PRESETS.map(p => p.id),
          description: "姿态ID"
        }
      },
      required: ["characterId", "poseId"]
    }
  }
];
```

## 📋 开发检查清单

### 第一阶段 (当前)
- [x] 类型定义和接口
- [x] 角色姿态预设数据
- [x] 基础工具函数
- [x] 集成文档
- [ ] React UI组件
- [ ] iframe通信实现
- [ ] 单元测试

### 第二阶段 (计划中)
- [ ] 姿态过渡动画
- [ ] 多角色同步编辑
- [ ] 姿态保存/加载
- [ ] 自定义姿态创建

### 第三阶段 (高级功能)
- [ ] 动作循环系统
- [ ] 路线编辑
- [ ] 碰撞检测
- [ ] 时间轴控制

## 🔍 调试技巧

### 查看所有可用姿态

```typescript
import { CHARACTER_POSE_PRESETS } from "@/lib/zhiying/director-desk";

console.table(CHARACTER_POSE_PRESETS.map(preset => ({
  ID: preset.id,
  名称: preset.label,
  控制点数量: Object.keys(preset.controls).length
})));
```

### 实时姿态预览

```typescript
// 开发模式下启用实时预览
if (process.env.NODE_ENV === "development") {
  window.previewPose = (poseId: string) => {
    const preset = getCharacterPosePreset(poseId);
    console.log("姿态预览:", preset);
    return preset;
  };
  console.log("姿态预览已启用: window.previewPose('run')");
}
```

---

**最后更新**: 2026-07-27  
**版本**: 1.0.0  
**维护者**: LnYo-Cly