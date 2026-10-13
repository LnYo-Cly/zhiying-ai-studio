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
  // ---- 宫格生成（影策 nine_grid 组对照：版式写进提示词，经同一 Composer 提交）----
  "nine-grid": "以这张图为基准生成 3×3 多机位联系表：同一主体、同一场景的 9 个不同机位与景别，九格拼成一张图，保持人物身份、服装、场景与风格一致",
  "four-grid": "以这张图为基准生成 2×2 剧情推演联系表：同一故事线的连续 4 个瞬间，四格拼成一张图，保持主体与风格一致",
  "face-three-view": "以这张图为基准生成角色脸部三视图联系表（3×2：正面、左右三刻面 × 两种表情），六格拼成一张图，保持面部特征一致",
  "product-three-view": "以这张图为基准生成产品三视图联系表（3×2：正视、侧视、俯视与细节等多角度），六格拼成一张图，保持产品外观与材质一致",
  "grid-25": "以这张图为基准生成 5×5 连贯分镜联系表：同一故事的 25 个连续分镜，拼成一张图，保持角色、场景与风格连贯",
  "character-three-view": "以这张图为基准生成 16:9 角色三视图联系表（正面、侧面、背面全身），拼成一张横构图，保持角色特征、服装与风格一致",
  "light-correction": "对这张图做电影级光影校正：修正光位、光质与阴影过渡，使场景更真实自然，保持主体、构图与色彩基调不变",
  "projection-after": "推演这张画面 3 秒后的下一帧：保持主体、场景与风格连续，合理表现动作与变化",
  "projection-before": "推演这张画面 5 秒前的上一帧：保持主体、场景与风格连续，合理倒推此前瞬间",
} as const;

export type ImageModelEditKey = keyof typeof IMAGE_MODEL_EDIT_PRESETS;

export function isImageModelEditKey(value: string): value is ImageModelEditKey {
  return value in IMAGE_MODEL_EDIT_PRESETS;
}
