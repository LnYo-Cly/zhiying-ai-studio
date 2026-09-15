# 画布深度优化设计（P0–P4）— 2026-08-31

> 接续 `2026-08-30-canvas-ux-redesign-design.md`（方案 B 视觉交互层重做，已落地 aa860eb/147e177）。
> 规格来源：`docs/research/canvas-competitor-dom-teardown-2026-08-30.md`（下称 §x）、
> `docs/research/infinite-canvas-behavior-source-read-2026-08-31.md`（下称 SR §x，basketikun 自研画布）。
> 每条给出现状锚点（文件:行）、目标交互序列、组件级改动与验收门，供直接转 HA 任务。\n> 模型路由修订（2026-08-31）：已派历史线保留原 Luna 记录；此后新实现默认 `grok-impl @ max`（runtime `grok2api` / `grok-4.5`），前端完成后的 GUI 复核默认 `grok-gui-acceptance @ max`。

## 0. 底账

**已对齐、本轮不重做**：双浮层（框外标题+框外 Composer）、port 80px 热区+跟随、inline TipTap 文本编辑、多选三件套（包络+工具栏+打组）、组包围盒、生成 shimmer（骨架+扫光+进度胶囊+取消）、错误 overlay+重试、网格吸附、min/maxZoom 0.1–8、小地图、整理画布、批量下载、run-selection、键盘 nudge、Delete 无确认。

**缺口按价值排序**：生成生命周期可靠性（P0）→ 交互手感（P1）→ 组交互完整性（P2）→ 画布配套产能（P3）→ DAG 陈旧（P4 缓做）。

---

## P0 生成生命周期可靠性 ★最高价值

用户信任问题：生成一旦开始，任何路径都必须收敛到「成功 / 可重试的失败」二态之一，不允许永远转圈。四个子项全部来自 SR §1（basketikun 已验证机制）。

### G1 中断恢复（SR §1.4）

**现状**：`use-workspace-generation-poller.ts:46` 只轮询 `status==="generating" && submissionId` 存在的节点；`generating` 但无 `submissionId` 的节点被静默跳过——上个会话崩溃/关页后**永久转圈**。轮询失败路径（`:80`）无限 2s soft retry，无硬上限。

**目标交互**：重开页面 2s 内，遗留转圈节点变成红字「生成已中断」+ 重试 pill。

**改动**：
1. 新 hook `use-generation-recovery.ts`（<80 行）：workspace 首次装载 workflow 后扫描一次——
   - `generating` 且无 `submissionId` → 翻 `error` + `errorDetails="生成已中断（会话已结束）"`；
   - 有 `submissionId` → 交给 poller 继续轮询（现状已恢复，不动）。
2. poller 加硬上限：同一 `submissionId` 连续 5 次请求异常（非 `queued/running/终态`，即 404/网络错）→ 翻 `error` + `errorDetails="生成任务已失效（结果丢失）"`，停表。
3. 挂载点：`use-canvas-workspace-setup.ts` 装载持久化文档的 then 链末尾，只跑一次（ref 门）。

**验收**：手动把 localStorage 里某节点改成 `generating` 无 `submissionId` → 刷新页面 → 2s 内出现中断态；有 `submissionId` 的保持转圈且轮询日志继续。

### G2 errorDetails 真实错误文案（SR §1.1/1.3）

**现状**：`workflow-node-card.tsx:206` 错误文案写死「生成失败」，无原因；重试按钮语义是**重开 Composer 改参数**（`zhiying:canvas-retry-generation` → poller:112 只设面板），不是重发。

**改动**：
1. `WorkflowNode` 加 `errorDetails?: string`（`workflow-types.ts:88` 结构体）。
2. `applyComposerSubmission` 失败终态路径写入上游 message（submission status 里已有的 error 文本透传；没有则缺省「生成失败」）。
3. 错误 overlay 显示 `errorDetails`，`max-w-[260px]` 居中列、`text-[11px] leading-5 text-accent-danger`（对齐 SR §1.3 规格）。
4. 重试 pill 拆双动作：主按钮**直接重发同 prompt**（原 submission 参数重建提交），旁挂小图标「编辑」= 现行重开 Composer。pill 的 click 与 mousedown 双 `stopPropagation`（防误触节点拖拽，SR §1.3）。

**验收**：构造上游失败（额度不足/内容审核拒绝）→ 节点显示具体原因；重试=同参数重发且不触发节点拖拽。

### G3 批量子资产粒度状态（SR §1.1）

**现状**：一次生成 N 张图全靠节点级 `status` 汇总——部分失败=整节点 error，失败那张无法单独重试。

**改动**：
1. image content 的多图数组元素升级 `{ url, status?: "loading"|"error"|"success", errorDetails?: string }`（`workflow-types.ts` NodeContent image 分支）。
2. `image-card-strip.tsx` 每张卡：loading=缩略图位骨架 shimmer；error=红角标，hover 浮出两动作（重试本张 / 删除本张），SR §1.3 的 `BatchImageFailureActions` 同款。
3. 节点级汇总规则：全部子资产 error 才整节点 error；任一 loading → 节点 generating；否则 success。
4. 重试单张：以该次提交参数重建单张请求（走既有 composer edit 提交通道）。

**验收**：n=4 生成中手动让 1 张失败 → 该张红角标可单独重试，其余 3 张正常，节点不进整卡 error。

### G4 取消/失败语义分离（SR §1.4）

**现状**：取消走 `cancelComposerSubmission` 后由 `applyComposerSubmission` 落状态——canceled 终态若被当 error 渲染，用户主动取消会看到红色失败。

**改动**：canceled 终态 → 节点回 `default`（有旧内容则保留旧内容 + `success` 视觉），不写 `errorDetails`、不显示 error overlay。仅 failure 终态走 G2 路径。

---

## P1 交互手感

### I1 框选三改（SR §2）

**现状**：`use-canvas-gestures.ts:249` 框选有 3px moved 阈值；无 `buttons===0` 安全阀；选区框实线（`canvas-stage.tsx:177`）。

**改动**：
1. **去阈值**：`marqueeDraft` 创建即渲染选区框（down 即起框）；up 时 `moved===false` → 保持现行「空点按清选」语义（抑制标志链已存在，不动）。
2. **安全阀**：`move` 回调首行判 `event.buttons===0` → 清 `marqueeDraft`（鼠标在窗外释放不再残留选框）。
3. **虚线视觉**：选区框 `border-dashed`（屏幕空间渲染已天然缩放无关，`stage.tsx:177` 在 root transform 外——只需换虚线样式对齐 SR §2.2 的 6:4 观感）。

**验收**：按下即见框；拖出窗口松手回来自无残留；Shift 起框继承现有选区（现状 additive/base 已支持，回归即可）。

### I2 自定义光标系统（§9）

**现状**：`canvas-workspace-view.tsx:140` 只有 `cursor-default / cursor-grab(grabbing)`（手型工具）。

**改动**：`globals.css` 加内联 SVG data URI 光标——深填充 `#181818` + 白描边 1.3125 + `feDropShadow`，20×20、热点 `3 2`、fallback `default`（LibTV 三层构造，§9 规格）。表面分工表：

| 表面 | 光标 |
| --- | --- |
| 画布空白（select 工具） | 自定义 SVG 箭头 |
| 画布空白（pan/手型/Space 按住） | grab / active:grabbing |
| port 命中区（连线中） | crosshair |
| edge 命中区 | pointer |
| 文本节点 | cursor-text（现状已对） |
| resize 手柄 | nwse-resize（现状已对） |
| Alt 拖拽中 | copy |
| 引用拾取：可引用节点 | pointer；不可引用 | not-allowed |

### I3 模式状态机（§10）

**现状**：`referencePickActive` 已有 banner（`canvas-stage.tsx:178`）但无画布级模式 class；光标/禁用逻辑散在 JS。

**改动**：viewport 根元素挂模式 class，CSS 后代选择器统一驱动（LibTV 纯 CSS 方案，零 JS 逐节点计算）：
- `mode-reference-pick`：节点卡挂 `data-ref-pickable="0|1|connected"` 三态 → 对应 `not-allowed / pointer / default`；banner 保留。
- `mode-alt-copy`：拖拽源复制中 → `copy` 光标（I4 触发）。
- `mode-capture` / `mode-focus`：预留给取图/聚焦模式，本轮只留 class 挂载位不实现业务。
落点：`viewportClassName` 动态拼接一处（`canvas-workspace-view.tsx:140`）。

### I4 Alt+拖拽复制（§10 `canvas-alt-copy-drag`）

**改动**：`use-canvas-interactions.ts` 的 `onDragStart` 判 `event.altKey` → dragDraft 标记 `duplicate: true`；up 提交时改为「复制节点（深拷贝 content/引用，新 id）落在新位置」，标题加「副本」后缀。拖拽期间挂 `mode-alt-copy` class（I3）。多选拖拽同理支持 Alt。

**验收**：Alt 拖出副本、原件不动、光标为 copy；取消（Esc/拖回原位）不产生副本。

### I5 创建位置错位偏移（§8.5 —— 两家竞品都没有，超越点）

**改动**：`workflow-node-factory` 建点位置若与现有节点包围盒相交（复用 `lib/collision`），按 (+40,+40) 阶梯找空位（上限 8 步后随机散布）。菜单建点、双击建点、Agent spawn 全部走同一入口。

---

## P2 组交互完整性（SR §3）

**现状**：打组=多选工具栏动作（LibTV 模式，保留）；`GroupLayer`（`multi-select-layer.tsx:88`）是成员包围盒+10px 内衬+组名 tab，`NodeGroup.nodeIds` 平面引用（与 basketikun `metadata.groupId` 语义同构）。缺：拖入成组、组选中展开、组/多选视觉区分。

### U1 拖入成组 + 拖出移出（SR §3.2）

**改动**：
1. 拖动预览期：被拖节点（单/多选）**中心点**落入某组 AABB → 该组高亮 drop-target（外圈 `ring-2 ring-accent-info/40` + 内衬 `bg-accent-info/[0.06]` 双环）；多组命中取渲染序最上。
2. 松手：入组 → `nodeIds` 追加 + **24px 内边距钳制**（成员整体越界则平移收回组界）；中心点已在组外 → 自动移出。组自身不可被拖入组。
3. 落点：`use-canvas-gestures.ts` 单拖/多选拖的 `up` 提交函数 + `GroupLayer` 接收 `dropTargetGroupId` prop 渲染高亮。

### U2 组选中展开（SR §3.2）

**改动**：点组框空白 → 组全员 + 组进选择集（多选工具栏出现，可整组拖/删/运行）；点成员节点仍独立选中（成员渲染在组框之上，现状命中序已正确）。拖组框 = 复用 `multiDragDraft` 整组平移（`onGroupFrameDragStart` 现只拖 nodeIds，扩展为带组框）。

### U3 组视觉

**改动**：组框 `border-dashed` + 永远垫底（`CanvasStageNodeLayer` 中 GroupLayer 先渲染，已垫底，回归确认）；与多选包络框（solid `#4c8dff`）形成视觉区分。

---

## P3 画布配套产能（LibTV 侧）

### S1 故事板视图（§16）

**规格**：顶栏 `工作流 | 故事板` segmented 切换（画布态保留，切回还原视口）。
- 列 = 画布出现的**媒体类**节点类型，固定序 音频→文本→图片→视频；工具类节点（导演台/智能剪辑/ComfyUI）不建列。
- 条目 = **节点内资产**（每张生成图/每段视频/每条文本），非节点。条目名「节点名 - 副本」，元数据印面：图片 `宽×高`、视频 `模型分 · 时长 · 分辨率`、上传件原文件名。
- 每条目两动作：**添加到对话**（注入右侧 Agent 上下文）/ 查看详情（打开既有 node-detail-drawer）。
- 空态：深色块 + 语义线性图标 + 「待确认后生成」。
- 组件：新 `storyboard-view.tsx`（派生数据 `useMemo` 从 `workflow.nodes` 抽取）+ `canvas-header.tsx` 加切换；Agent 面板跨视图常驻（现状右侧栏已在画布外层，天然满足）。

### S2 assetboard 左侧 explorer（§17）

**规格**：左侧全高停靠、竖向拖宽、底部「← 收起」。双页签：
- **画布**：节点清单按类型分组（40px 圆角缩略图+节点名），行动作=**定位到节点**（复用 `flyTo`/`fitCanvas` 聚焦）+ 更多操作（重命名/复制）；头部类型筛选 `全部∨` + 搜索；底栏「共 N 节点」。
- **资产**：`个人 | Agent` 分段 + 搜索 + 文件夹树，对接既有 `assetLibrary` 与 `library-asset-api`。

### S3 角色库模态（§18）

**规格**：居中模态 ≈900×700（非停靠）。精选区=角色名+标签排+**四联预览**（全身/面部特写/表情九宫格 3×3/多视角板）+`应用至画布` 主按钮（建 character 节点并引用）。下方卡片单行横滚（圆形箭头）。无搜索框，出口=× 与应用。
**依赖**：预设角色资产集需后端契约（角色→多视角图集）；后端就绪前前端先接静态集占位，结构按最终契约设计。

### S4 亮色主题 token 覆写（§19）

**规格**：亮色画布=一份 token 覆写 + 自定义 variant，不重写组件。以 §19 完整清单为对称参照，映射到智影既有语义 token（`bg-surface-canvas`/`text-ink-*`/`border-line-*`…）出一张暗/亮对照表，挂 `canvas-light` 类到画布子树根。入口（何时切亮色）留产品决策位，本轮只交付 token 表与 variant 管道。

---

## P4 DAG 陈旧机制（缓做，单独立项）

`isStale` + `staleVersion`（§11：上游变更标记下游产物过期，重算提示）。这是 DAG 产品的骨架能力但牵动边语义与重算编排，不在本轮；P0–P3 落地时在 `WorkflowNode` 预留 `stale?: boolean` 字段位即可。

---

## 实施切包（HA 任务映射）

| 包 | 内容 | 主要文件面 | 模型建议 | 前置 |
| --- | --- | --- | --- | --- |
| T1 | P0 全部（G1–G4） | workflow-types / poller / 新 recovery hook / node-card / image-card-strip / composer 提交链 | **已派 luna-impl @ max（历史记录；后续修复/新包默认 grok-impl @ max）** | 无 |
| T2 | I1 框选三改 | use-canvas-gestures / canvas-stage | **grok-impl @ max（grok-4.5）** | 无 |
| T3 | I2+I3+I4 光标/模式/Alt 复制 | globals.css / canvas-workspace-view / use-canvas-interactions / node-card（ref-pickable 属性） | **grok-impl @ max（grok-4.5）**（视觉交互由 grok-gui-acceptance 复核） | 无 |
| T4 | I5+P2 全部（U1–U3） | workflow-node-factory / gestures / multi-select-layer / use-canvas-selection | **grok-impl @ max（grok-4.5）** | T2（同碰 gestures，串行） |
| T5 | S1 故事板 | 新 storyboard-view / canvas-header | **已派 luna-impl @ max（历史记录；后续修复/新包默认 grok-impl @ max）** | 无 |
| T6 | S2 assetboard | 新 assetboard-panel / library-asset-api | **已派 luna-impl @ max（历史记录；后续修复/新包默认 grok-impl @ max）** | 无 |
| T7 | S3 角色库 | 新 character-library-modal（后端契约另立任务） | **已派 luna-impl @ max（历史记录；后续修复/新包默认 grok-impl @ max）** | 后端契约 |
| T8 | S4 light token 表 | globals.css / token 对照文档 | **grok-impl @ max（grok-4.5）** | 无 |

并行约束：T1/T3/T5/T6 文件面互不重叠可并行；T2→T4 串行（同改 gestures）。

**每包验收门**（除各自条目内验收外统一）：`npm run lint --prefix web` + 聚焦测试绿；T1/T4/T5 须浏览器实操走查（视觉验收不委托模型自报）。

## 明确不做 / 缓做

- **不迁移 CopilotKit/Mantine**：Agent 侧栏维持自研（§8.6 仅作参考，当前 Agent 面板已成型）。
- **不做空态工具条**（Neowow 式）：智影空态 Composer 已覆盖。
- **不做多端口边模型**：保持 source/target 单进单出语义。
- **LibTV 生成态活体 DOM**：仍待授权（消耗竞品额度）；basketikun 源码规格已足够 P0 实施，不阻塞。
- **P4 陈旧机制**：单独立项。
