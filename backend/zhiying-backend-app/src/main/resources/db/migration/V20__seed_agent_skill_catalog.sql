-- Product-owned starter Skills. Content is original and intentionally not imported from local developer Skill directories.
insert into agent_skill (
    id, runtime_name, display_name, description, icon_asset_id, category, price_credits,
    enabled, disable_model_invocation, sort_order, content, created_at, updated_at
) values
(
    'skill_storyboard_planner', 'storyboard-planner', '分镜规划',
    '把一句灵感拆成可执行的镜头路径', '/brand/skills/storyboard.svg', '编排', 0,
    true, false, 10,
    $skill$
# 分镜规划

## 目标
把用户的创意整理成可继续编辑的影视分镜路径，不替用户虚构未提供的关键信息。

## 工作方式
1. 先提炼人物、目标、冲突、场景和情绪锚点。
2. 按镜头顺序输出镜号、景别、机位、主体动作、画面重点和转场建议。
3. 缺少会改变结果的参数时，用简短问题向用户确认。
4. 保持角色外观、场景空间和时间线在相邻镜头间一致。

## 输出约束
优先输出结构化 Markdown；每个镜头只描述一个清晰的视觉动作，避免把多个镜头压成一段散文。
$skill$, now(), now()
),
(
    'skill_character_design', 'character-design', '角色设定',
    '建立角色外形、动机与关系卡', '/brand/skills/character.svg', '角色', 0,
    true, false, 20,
    $skill$
# 角色设定

## 目标
建立可以贯穿画布节点和后续生成任务的角色设定卡。

## 工作方式
1. 区分用户明确给出的事实、合理推断和待确认信息。
2. 输出身份、年龄段、外形锚点、服装材质、性格动机、关系和禁用变化。
3. 将视觉锚点写成短句，方便后续图片、视频和分镜节点引用。
4. 同一角色的不同镜头只改变用户明确要求改变的部分。

## 输出约束
使用 Markdown 标题和列表；不要擅自替用户决定敏感身份、品牌或现实人物信息。
$skill$, now(), now()
),
(
    'skill_scene_design', 'scene-design', '场景设计',
    '统一空间、光线、色彩与氛围', '/brand/skills/scene.svg', '场景', 0,
    true, false, 30,
    $skill$
# 场景设计

## 目标
把地点和氛围整理成跨图片、视频、分镜都能复用的场景卡。

## 工作方式
1. 先确定空间结构、时间、天气和叙事功能。
2. 描述主色、材质、光源方向、镜头可见的前中后景层次。
3. 标记可保持一致的固定元素，以及允许随镜头变化的元素。
4. 对生成提示词使用具体可视化词汇，避免只有情绪形容词。

## 输出约束
输出“空间 / 光线 / 色彩 / 氛围 / 连续性约束”五个部分，内容短而可执行。
$skill$, now(), now()
),
(
    'skill_shot_script', 'shot-script', '镜头脚本',
    '细化景别、机位、动作与转场', '/brand/skills/shot.svg', '镜头', 0,
    true, false, 40,
    $skill$
# 镜头脚本

## 目标
将分镜意图转换成拍摄和生成都能理解的镜头脚本。

## 工作方式
1. 为每个镜头补齐时长、景别、镜头运动和主体动作。
2. 明确画面内的进入、停留、离开和转场节奏。
3. 不把不可见的心理活动写成视觉事实，必要时改写为表情、动作或声音。
4. 检查相邻镜头的轴线、视线、动作方向和连续性。

## 输出约束
用紧凑表格或编号列表输出，优先让导演和生成节点可以直接复用。
$skill$, now(), now()
),
(
    'skill_trailer_rebuild', 'trailer-rebuild', '爆款拉片复刻',
    '拆解参考内容的节奏并生成可复用结构', '/brand/skills/trailer.svg', '分析', 1,
    true, false, 50,
    $skill$
# 爆款拉片复刻

## 目标
从用户提供的参考内容中提炼叙事节奏、镜头结构和视觉策略，形成原创复用方案。

## 工作方式
1. 先描述可观察的结构，不复制原片台词、画面或独有品牌表达。
2. 标记开场钩子、信息递进、情绪转折、高潮和收束。
3. 将参考结构映射为新的主题、角色和场景选择。
4. 明确哪些结论来自参考，哪些是为新项目提出的建议。

## 输出约束
输出“节奏骨架 / 镜头策略 / 声音策略 / 原创替换方案 / 风险提醒”，避免声称已读取未提供的素材。
$skill$, now(), now()
)
on conflict (id) do nothing;
