/**
 * 图片模型编辑预设：这些不是本地算法，走 zhiying:composer-edit 打开 Composer
 * （预填提示词 + 源图资产，用户确认后真实提交图像编辑模型）。
 * 与卡片工具条「高清/变体」同一真实链路；UI 上归在「模型编辑」组，不冒充本地处理。
 */
export const IMAGE_MODEL_EDIT_PRESETS = {
  "text-edit": "编辑画面中的文字内容，保持其余元素、构图与风格不变",
  expression: "调整画面中人物的表情与神态，保持人物身份、姿态、构图与风格不变",
  texture: "调整画面材质质感（皮肤、布料、金属、环境细节）的表现，保持构图与内容不变",
  angle: "生成同一主体的另一个视角，保持人物身份、服装、场景与风格一致",
  relight: "重新设计画面打光（光位、光质、氛围），保持主体、构图与色彩基调不变",
  "character-sheet": "基于这张图生成角色/场景设定稿（多视角设定图），保持主体特征与风格一致",
  "ai-panorama": "把这张图延展为等距柱状投影（equirectangular）360° 全景图，保持场景内容与风格一致",
} as const;

export type ImageModelEditKey = keyof typeof IMAGE_MODEL_EDIT_PRESETS;

export function isImageModelEditKey(value: string): value is ImageModelEditKey {
  return value in IMAGE_MODEL_EDIT_PRESETS;
}
