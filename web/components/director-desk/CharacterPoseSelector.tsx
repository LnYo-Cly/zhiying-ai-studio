/**
 * 角色姿态选择器组件
 * 提供可视化的姿态选择界面，支持13种预定义姿态
 */

"use client";

import { CHARACTER_POSE_PRESETS, getCharacterPosePreset } from "@/lib/zhiying/director-desk";

interface CharacterPoseSelectorProps {
  /** 当前选中的姿态ID */
  selectedPoseId: string;
  /** 姿态选择回调函数 */
  onPoseSelect: (poseId: string) => void;
  /** 是否显示搜索框 */
  showSearch?: boolean;
  /** 是否紧凑模式 */
  compact?: boolean;
}

// 姿态图标映射
const POSE_ICONS: Record<string, string> = {
  "stand": "🧍",
  "t-pose": "🧘",
  "walk": "🚶",
  "run": "🏃",
  "sit": "🪑",
  "crouch": "🧎",
  "kneel-one": "🙇",
  "kneel-two": "🙇‍♂️",
  "hands-on-hips": "🙅",
  "lean": "🧱",
  "bow": "🙇‍♀️",
  "wave": "👋",
  "jump": "🦘",
};

export function CharacterPoseSelector({
  selectedPoseId,
  onPoseSelect,
  showSearch = true,
  compact = false,
}: CharacterPoseSelectorProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [hoveredPoseId, setHoveredPoseId] = useState<string | null>(null);

  // 过滤姿态列表
  const filteredPoses = CHARACTER_POSE_PRESETS.filter((pose) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      pose.label.toLowerCase().includes(query) ||
      pose.id.toLowerCase().includes(query)
    );
  });

  // 获取姿态图标
  const getPoseIcon = (poseId: string): string => {
    return POSE_ICONS[poseId] || "🧍";
  };

  // 处理姿态选择
  const handlePoseSelect = (poseId: string) => {
    onPoseSelect(poseId);
  };

  return (
    <div className="character-pose-selector">
      {/* 头部：标题和搜索 */}
      <div className="pose-selector-header">
        <h3 className="pose-selector-title">角色姿态</h3>
        {showSearch && (
          <input
            type="text"
            placeholder="搜索姿态..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pose-search-input"
          />
        )}
      </div>

      {/* 姿态网格 */}
      <div
        className={`pose-grid ${compact ? 'compact' : ''}`}
        onMouseLeave={() => setHoveredPoseId(null)}
      >
        {filteredPoses.map((pose) => (
          <button
            key={pose.id}
            type="button"
            className={`pose-item ${
              selectedPoseId === pose.id ? 'selected' : ''
            } ${
              hoveredPoseId === pose.id ? 'hovered' : ''
            }`}
            onClick={() => handlePoseSelect(pose.id)}
            onMouseEnter={() => setHoveredPoseId(pose.id)}
            title={pose.label}
          >
            {/* 姿态图标 */}
            <div className="pose-icon">
              {getPoseIcon(pose.id)}
            </div>

            {/* 姿态标签 */}
            {!compact && (
              <div className="pose-label">
                {pose.label}
              </div>
            )}

            {/* 选中指示器 */}
            {selectedPoseId === pose.id && (
              <div className="selected-indicator">✓</div>
            )}
          </button>
        ))}
      </div>

      {/* 底部：当前选中信息 */}
      {selectedPoseId && (
        <div className="pose-selector-footer">
          <span className="current-pose-label">
            当前姿态: {getCharacterPosePreset(selectedPoseId)?.label}
          </span>
        </div>
      )}

      {/* 无搜索结果提示 */}
      {filteredPoses.length === 0 && (
        <div className="no-results">
          未找到匹配的姿态 "{searchQuery}"
        </div>
      )}
    </div>
  );
}

// 默认导出
export default CharacterPoseSelector;