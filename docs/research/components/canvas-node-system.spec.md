# liblib.tv 创作态画布节点系统 — 复刻规格

> 来源：登录后实勘 `https://www.liblib.tv/canvas?newProject=true` + 「查看创作过程」只读画布弹窗。
> 功能性架构/交互分析 + 测量样式（事实）。知影按此对齐，用知影自己的占位数据。
> 对照基准：知影 `web/components/create/canvas/*` 已是 LibTV §11 自研复刻（见审计结论）。

## 1. 路由与布局

- URL：`/canvas?spaceId=<id>&projectId=<id>`（新建带 `newProject=true`）。
- 知影对应：`web/app/canvas/page.tsx`（`/canvas`，`RequireAuth` 包 `CreateFlow`，接收 `?prompt&projectId&model&ratio&duration&sessionId`）。基本一致。

## 2. 顶部导航条（navigation）

从左到右：
1. **项目名输入框**（value 默认「未命名工作区」）— inline 可编辑。
2. **画布页签**「画布 1」expandable dialog（多画布切换/新建）。
3. **模式切换**：【工作流 pressed ｜ 故事板】两态 toggle。
4. **发布与分享** expandable dialog。
5. 右侧：积分超市 / 开通会员「限时 40 折」/ 积分余额（数字）/ 头像 / **打开 Agent**。

## 3. 左侧工具栏（竖排图标列）

图标从上到下：添加节点 / 移动 / 打开工具箱 / 素材库 / 角色库 / 历史记录 / 快捷键 / 教程。
- 知影对应：`workflow-sidebar.tsx`。基本一致。

## 4.「添加节点」菜单（节点分类 — 关键差距点）

**节点（9 项）**：文本 · 图片 · 视频 · **智能剪辑 Beta** · 导演台 NEW · **逐帧拉片 SD 2.5** · 音频 · 脚本 · 素材库
**资源**：上传 · 从生成历史选择

与知影 `WorkflowNodeKind` 对照（审计 §2）：
| liblib | 知影 kind | 差距 |
| --- | --- | --- |
| 文本 | `text` | ✓ |
| 图片 | `image` | ✓（含文生图模式） |
| 视频 | `video` | ✓（含图生视频/首尾帧） |
| 音频 | `audio` | ✓ |
| 脚本 | `script` | ✓（知影 label 在卡片叫"思考"、模板叫"脚本汇聚"，需统一） |
| 导演台 | `director` | ✓ |
| **智能剪辑** | — | **新增 kind**（视频混剪/拼接） |
| **逐帧拉片** | — | **新增 kind**（视频逐帧分析） |
| 素材库 | — | 资源入口，非生成节点 |

**重大架构差异（需产品决策）**：
- liblib 的**角色 / 场景不是画布节点**，而是「角色库 / 素材库」侧栏资产。知影把 `character` / `scene` 做成了画布节点 kind。
- liblib 的**分镜（shot）不是工作流节点**，而是独立的「故事板」模式（按类型分泳道）。知影有 `shot` kind 但无 panel（"即将上线"）。
- → 决策点：知影是沿用现有"角色/场景/分镜为节点"模型（只做打磨），还是向 liblib 对齐成"资产库 + 故事板模式"（大重构）。

## 5. 画布交互

- **背景**：点状网格（`react-flow__background`）。知影 `canvas-stage.tsx` 圆点 `#474747`，一致。
- **双击空白**：自由生成节点（弹生成入口）。
- **快捷生成按钮**（空画布中央提示）：故事脚本生成 / 角色三视图 / 全能参考生视频 SD 2.5 / 音频生视频 SD 2.5。
- **节点交互**：拖拽移动（pointer 直接写 DOM transform，pointerup commit）、缩放（ctrl/meta wheel，围绕光标）、平移（空白拖拽）、选中（2.4px 白色 outline）。知影 `use-canvas-gestures.ts` / `use-canvas-viewport.ts` 已实现，一致。
- **连线**：SVG cubic-bezier（对称控制点）+ 32px 透明命中 + 1-2px 可见描边 + 有内容时 `edge-flow` 流动动画。端口左 input(target)/右 output(source)，80px 命中圆 + 20px 视觉圆，按 `1/zoom` 反缩放。知影 `workflow-edge-layer.tsx` / `workflow-port-button.tsx` 已实现，一致。

## 6. 节点卡片视觉（node-shell）— 图片节点实测

```
.react-flow__node-image (622×350, position:absolute, transform matrix 平移)
└─ .node-shell relative
   ├─ .node-floating-ui  (24px 浮动顶部工具栏; transition-[transform,opacity] duration-150 ease-out)
   └─ .group.overflow-visible.rounded-xl  ← 主卡片
      bg: #262626 (rgb 38,38,38) | radius: 12px (rounded-xl)
      ├─ 头部：标题「图片节点 1」
      ├─ 尝试操作条：图生图 / 图片高清 / 参考 / 标记 / 风格
      └─ 参数底栏：模型「Lib Image」·「16:9 · 标准画质 · 2K · 1张」· 积分「18」
```

- 选中态：`outline: 2.4px solid #F7F7F7`。
- 浮动工具栏 hover 出现：`duration-150 ease-out` 的 transform+opacity。
- 知影对应：`workflow-node-card.tsx`（261 行，LibTV §11 对齐）、`workflow-node-preview.tsx`、`workflow-node-card-header.tsx`。视觉基本等价，需核对：浮动工具栏触发与 duration、参数底栏文案模板、选中态色（知影用 `#f0c65f` 金色 ring vs liblib 白色 outline — 差异点）。

## 7. 节点参数面板（选中节点 → 底部抽屉 / 内联 composer）

- 知影已实现：`node-detail-drawer.tsx`（底部上滑抽屉，可拖拽 resize，按 kind 分发 panel）+ `node-local-composer.tsx`（节点下方内联 composer：prompt + 模型 + 图/视频参数 + references slots）。
- 8 个 panel：text / script / image / video / audio / character / scene / route。
- 差距：`shot` panel 未实现（占位"即将上线"）。

## 8. 边类型语义（差距点）

- 知影 4 种 edgeKind（reference/continuity/compose/result）全部天蓝 `rgba(56,189,248,*)` 仅 alpha 不同，无视觉语义区分。
- 待 liblib 进一步比对各边类型颜色/线型（本次未连接多节点测全，QA 阶段补）。

## 9. 底部工具栏

资产管理 / 整理画布（Alt+Shift+F，自动布局）/ 切换小地图 / 隐藏节点连线 / 网格吸附 / 缩放选项。
- 知影对应：`canvas-toolbar.tsx`。基本一致。

## 10. 故事板模式（知影缺失）

- 触发：顶栏【工作流｜故事板】toggle。
- 形态：同一批节点按类型分横向泳道（文本 / 图片 / 视频 …），每条泳道有标题 + 内容卡 + 「放大图片/放大视频」。
- 本质：工作流图数据的另一种（时间线/泳道）视图。
- 知影：仅有工作流图视图，无泳道视图。

## 待补（QA / 深入阶段）

- 多节点连接后各 edgeKind 颜色/线型差异、连线预览动画参数。
- 导演台节点（3D）参数面板与 Route 编辑器细节。
- 智能剪辑 / 逐帧拉片 节点的 panel 结构（需补 kind 后定义）。
- 端口拖拽到空白 → QuickConnect 候选列表（liblib 是否含全部 kind）。
