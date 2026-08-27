# AI 短剧「剧本 + 分镜」设计调研与方案（2026-08-24）

来源：4 路并行调研（LibTV / LTX Studio / 国内五家 / 行业模式），5 agent、66 次检索/阅读。

## 竞品关键发现

### LibTV（liblib.tv）
- 脚本节点三输入模式：剧本粘贴 / 视频拉片参考 / 角色图锚点 → 生成结构化「脚本视图」
- 镜头卡片：镜号、时长、画面描述、角色、景别、运镜；**无独立台词/首尾帧字段**（台词靠 Seedance 音画直出，首帧靠分镜图连视频节点）
- 顶部「生成分镜」批量出每镜分镜图 +「批量生成视频」一键转视频；单镜可单独重生
- "/" 键九宫格/剧情推演/角色三视图；工作流打组成模板

### LTX Studio（script-first 标杆）
- 四视图：Gen Space / Storyboard / Timeline / Pitch Deck
- AI Storyboard Generator 四步向导：Concept → Settings → **Elements 审核（自动抽取角色/地点/物体）** → Shot Breakdown **生成前预审**（烧算力前人工确认）
- Shot card 六字段：画面（首帧种子）/ 一句话描述 / 运镜指令 / 台词 VO / cast 引用 / location 引用
- 单格重生成/换模型/Retake 局部重拍；运镜三档强度（Scene/Natural/Extreme）
- 核心理念：**script stays attached**——剧本持续附着，改剧本可追溯影响哪些镜头

### 国内五家（即梦/可灵/SkyReels/海螺/Pika）
- 即梦小章鱼 Octo：剧本→故事板→场次→分镜四级自动拆解；任意节点改提示词单独重生；**拆解时素材审计**（剧本提及但无资产 → 一键创建）
- 可灵 3.0：表单式分镜，字段三元组「景别+内容+声音」；智能分镜/自定义双模式；无原生单镜重 roll，靠 Omni 指令编辑
- 海螺 H3：多段一次提交按序生成；**「指令编辑代替重生成」**（省积分）；画面与音频描述分开成句准确率更高
- 共性趋势：字段收敛「景别+画面+声音」；单镜修改从重 roll 转向指令编辑；一致性统一「独立资产+生成时挂参考」；编辑器从流水线向无限画布靠拢

### 行业模式
- 层级共识：Project → Scene → Shot → Generation(1:N 重roll)
- 编辑器共识：自动格式化 + 场景卡片大纲栏 + 剧本一键解析成结构化镜头表后微调
- Fountain 为交换格式标准（元素级自动格式化第一版不做）

## 知影方案

### 剧本编辑器 = script 节点详情抽屉双 Tab
- **Tab 剧本**：场景块编辑器（场景头 INT./EXT. 地点-时间 + 自由正文 + synopsis），左侧场序大纲栏拖拽重排；剧本持续附着 + 场级过期标记（改场次 → 该场镜头标「已过期」→ 增量重拆单场）
- **Tab 分镜**：按场分组镜头卡片流

### 拆解管线（两级一次 + 预审闸门）
剧本 → AI 一次返回 scenes+shots → 场级预审（增删改场，不耗积分）→ 确认后进首帧生成

### 镜头卡片字段
常显：镜号+时长 / 首帧缩略（空态=生成钮）/ 画面描述 / 角色 chips（引用画布 character 节点）/ 景别×机位×运镜组合选择器 / 台词+音效（两个可空独立输入）
折叠：本镜参考图 / 模型风格 override / 衔接方式（硬切/叠化/承接上镜）/ 用上一镜尾帧做参考

### 卡片级交互
生成首帧 / 首帧转视频 / 重 roll（新候选）/ 指令式局部修 / 多候选缩略条切换
场级：整场批量首帧 / 批量转视频 / 重拆此场
产物不覆盖：每次生成 spawn 画布媒体节点 + result 边挂回 shot

### 超越点（vs 四家）
1. 真节点引用一致性（characterRefs→画布节点，依赖可见/全局传播/跨项目复用）
2. 1:N generations 候选管理（shot 定义与生成尝试分离，候选留痕可回切）
3. 台词+音效结构化且可选（兼容音画直出与台词对齐两路线）
4. 拆解时素材审计（即梦 Octo 能力平移：一键创建缺失 character 节点）
5. 双修改通道（指令局部修 + 整卡重 roll）
6. 抽屉↔画布同源（卡片首帧即画布节点，无第二份状态）

### 数据层级
```
Project → ScriptNode(screenplay + scenes) → SceneSection(shots) → StoryboardShot → Generation(画布媒体节点, result 边 1:N)
```
StoryboardShot: id/number/shotSize/cameraAngle/cameraMove/visual/dialogue/sfx/durationSeconds/characterRefs/firstFrameNodeId/continuityFromPrev
旧 `{kind:"script"; shots}` 读取时包默认场（向后兼容）
Generation 不建新容器：复用 image/video 节点 + result 边
prompt 三段式：首帧图 + visual + 运镜指令，角色参考图从 characterRefs 节点自动取

### 不做清单
- storyboard 泳道视图（用户否决，移除现有 storyboard 视图）
- 时间线/轨道剪辑器（成片导出后置）
- 独立全屏剧本工作站（全屏=抽屉放大态）
- Fountain 元素级自动格式化（仅导入导出）
- shot 内嵌富文本
- 台词并入画面描述 / script 内存角色外貌文本（一律引用节点）
- 3D 导演台/九宫格/逐帧拉片（后置）
- shot/generation 独立持久化表（先随 WorkflowDocument）

### 落地顺序
1. schema 扩展 + 剧本 Tab（场块编辑/粘贴/上游带入）
2. AI 拆解（scenes+shots 一次返回 + 场级预审）
3. 镜头卡片流（characterRefs chips）
4. 单镜首帧生成（result 边回挂）
5. 批量与转视频
6. 指令式局部修
