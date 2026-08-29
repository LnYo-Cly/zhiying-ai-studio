研究已完成。以下是报告内容。

# 开源画布/设计工具交互实现要点调研（供手写画布对标）

数据来源：React Flow v12 官方 API 文档与源码 `base.css`、tldraw 官方 SDK 文档与官方博客（hit-area 实测文）、Excalidraw 仓库文档/源码分析（zread）、Figma 官方帮助文档、Material/NNGroup 动效标准。所有数值均为默认值，标注「实测/源码」的为直接验证。

---

## 1. React Flow（v12）默认形态

**样式（源码 `packages/system/src/styles/base.css`，全走 CSS 变量）**
- 框选矩形 `.react-flow__selection`：`background: rgba(150,150,180,0.1)`；`border: 1px dotted rgba(155,155,155,0.8)` —— **极淡填充 + 1px 点线边框**，多选后的组外接矩形 `.react-flow__nodesselection-rect` 复用同一套样式。
- 节点选中：**不做 focus ring / 阴影，只换边框色**——默认 `1px solid #bbb` → 选中 `1px solid #555`，且 `outline: none`（`:focus/:focus-visible` 同样处理）。选中态 = 1 个 CSS 变量切换，成本极低。
- Handle：实心圆点，`background: #333`，默认 6px（`.react-flow__handle`）。
- Edge 默认 `stroke: #b1b1b7 / strokeWidth: 2`，选中变 `#555`。

**Edge 命中与删除**
- 每条边在可视 path 下叠一条**宽 20px 的透明交互 path**（`interactionWidth` 默认 20），所以细线也容易 hover/点击——手写 SVG 连线必须复制这一条。
- hover 高亮：`onEdgeMouseEnter/Leave` 换色（社区标准做法）。
- 删除：默认键 `Backspace` 删除选中元素；自定义删除按钮放在 `EdgeLabelRenderer`（HTML portal 覆盖层，按钮永远朝上、不随缩放变糊）；可拖拽端点重连（`reconnectRadius: 10`，拖到无效处释放即删）。

**Handle 连线交互**
- `connectOnClick: true`：**点一下源 handle → 点目标 handle 即连线**（不只是拖拽），Escape 取消。
- `connectionRadius: 20`：连线释放时距目标 handle 20px 内自动吸附。
- `connectionDragThreshold: 1`：移动 1px 才开始画线，防误触。

**多选行为**
- 默认框选需按住 `Shift` 拖（`selectionKeyCode: 'Shift'`）；`selectionOnDrag` 可改为直接拖-pane 框选。
- `selectionMode: 'full'`——**只有完全被框住的节点才选中**（可选 `'partial'`）。
- `multiSelectionKeyCode: Ctrl/Cmd` 点选追加；`selectNodesOnDrag: true` 拖动即选中；选中节点整体拖动；Backspace 删除；方向键移动选中节点（a11y）。
- `elevateNodesOnSelect: true`：选中节点 z-index 自动置顶。

**Snap grid**：`snapToGrid` 默认关；开启后拖拽位置实时 round 到 `snapGrid` 网格；网格点阵只是 `<Background>` 的纯视觉渲染，与吸附逻辑解耦。

**Minimap 默认形态**：右下角；节点 = SVG 矩形，`nodeColor #e2e2e2`、`nodeStrokeWidth 2`、`nodeBorderRadius 5`；视口遮罩 `rgba(240,240,240,0.6)`；**默认不可交互**（`pannable/zoomable: false`，需显式开启）；`offsetScale: 5` 留边距；暗色模式走 CSS 变量换色而非换布局。

**Controls 默认形态**：左下角纵向按钮条：zoom in / zoom out / fitView / 锁定交互开关，SVG 图标按钮 + tooltip，样式同 CSS 变量体系。

**视口/关键阈值汇总**：`minZoom 0.5 / maxZoom 2`；`zoomOnScroll: true`（**滚轮直接缩放**，与 Figma 相反）；`zoomOnPinch/zoomOnDoubleClick: true`；`panActivationKeyCode: 'Space'`；`nodeDragThreshold: 1`、`paneClickDistance: 0`、`nodeClickDistance: 0`；自动卷屏 `autoPanOnNodeDrag/Connect: true`，`autoPanSpeed: 15`。

---

## 2. tldraw

**选择手柄（官方博客用 Hammerspoon 扫出的实测 hit-area 图，2026 年更新）**
- 8 向手柄：4 角 + 4 边。
- **角部 resize 命中区 = 从几何角向外偏移的正方形，面积略大于边命中区**；边命中区是沿边的窄条。
- **旋转命中区 = 更外一层的正方形，其内角落在几何角上**——即「角外再往外一点就是旋转」，无可见旋转柄。v5.2 专门修过「角落旋转柄更好抓」。
- 光标按命中区实时切换（resize 双向箭头 / 旋转圆箭头）；多数工具在 hover 时就换光标，Excalidraw 只在按下后才换（tldraw 博客点名这个差异）。
- 横向对照（同文实测）：Figma 角命中区是圆、旋转区是包住角的弧段、边命中区更大；Canva/Miro/Excalidraw 用独立可见旋转 knob，无旋转命中区；Draw.io 无边命中区。**手写建议抄 tldraw 方案：corner/edge/rotate 三层正方形命中区，尺寸 edge < corner < rotate。**

**Snap 指示线（官方 SDK 文档，实数值）**
- 吸附阈值 = **8 屏幕像素 / 当前 zoom**（200% zoom 时为 4 画布单位）——阈值永远以屏幕像素计，缩放不改手感。
- 三类吸附：bounds（边/中心/角对齐）、handle（端点吸到轮廓关键点）、**gap（等距吸附：等分间隙 + 复制已有间距）**。
- 实现结构：拖拽 delta + 吸附系统返回的 `nudge` 向量；被拖拽元素自身不可作为吸附目标；只对视口内元素算吸附（性能）；吸附线经 `setIndicators/clearIndicators` 单独一层渲染。
- 每个形状可声明 snap points（默认 bbox 四角 + 中心）。

**「on canvas」光标**：工具态用原生 CSS cursor 切换；**协作光标（含名字标签）绘制在画布 overlay 层**而非 DOM——跟随画布变换，元素重绘不重绘光标。选中态 UI（手柄/边框/吸附线）也是独立 foreground overlay（`SelectionForegroundOverlayUtil`），与形状渲染解耦。

**空态**：SDK 默认空白画布不放任何提示（纯净画布 + 工具栏）；需要引导时由宿主加 DOM overlay。手写建议：空态提示放 DOM 层、画布层永远干净。

---

## 3. Figma

**缩放手感（官方帮助文档）**
- 鼠标：`Ctrl/Cmd + 滚轮` 缩放，**缩放锚点 = 光标位置**（光标下的内容保持不动）；裸滚轮 = 平移（垂直+横向）。中键按住拖 = 平移。
- 触控板：双指捏合缩放（锚点 = 手势中心），双指滑动平移。
- 双击缩放关闭（Figma 里双击进入编辑态，不劫持给缩放——与 React Flow 相反）。
- `Shift+2` = zoom to selection，`Shift+1` = zoom to fit——**带约 200ms 的平滑视口动画**（不是瞬移）。
- **深链接定位**：URL 带 `node-id` 参数，打开文件时自动定位并缩放到该节点（zoom-to-selection 同款动画）。手写版 = `#node=<id>` → 解析 → 动画插值 viewport（x/y/zoom 三个量同时缓动）。

**空格拖拽**：按住 Space 临时切手型工具（grab 光标），任何工具下可用；松开恢复。React Flow（`panActivationKeyCode: 'Space'`）与 Excalidraw（「Space = 临时手型」）都抄了这一条——**三家一致，必做**。

**对齐线视觉（红色，独树一帜）**
- 拖拽时的对齐参考线为**红色细线（≈ #F24822 Figma red）**，多数竞品用蓝/绿，Figma 用红以在蓝色选中框（≈ #18A0FB）中高对比跳出。
- 拖拽中显示间距标注；**选中 + Alt + hover 其他元素 = 红色虚线 + 距离数字**（官方 Measure distances 文档）。
- 手写版：选中色与对齐线色必须互补拉开，暗色主题下选中用主题蓝、对齐线用红/橙系。

---

## 4. Excalidraw

**框选语义（现状，源码/仓库文档验证）**
- 当前默认 = **contain（完全包含才选中）**，按住 `Shift` 切换为 **overlap（相交即选中）**（gesture 快捷键表原文：`Shift | Drag with selection | Box selection mode switches from "contain" to "overlap"`）。
- 「从左往右=包含、从右往左=相交」的 AutoCAD 式方向语义在 issue #692/#2376 中被提议、**未被采纳**；issue #2377 讨论过全面改 Figma 式相交默认，最终落地形态就是 Shift 切换。
- 对照：Figma 默认相交；React Flow 默认 `'full'` 可选 `'partial'`。**三家不统一，但「默认 contain + Shift 放宽」是 Excalidraw 的可抄方案；对节点画布更推荐 Figma 式相交默认**（节点是大卡片，框到一角即选中更顺手）。

**点击 vs 拖拽阈值（抖动容忍）**
- React Flow 的对应实现是显式常量：`nodeDragThreshold: 1`（拖 1px 才算 drag，否则算 click）、`paneClickDistance: 0`、`connectionDragThreshold: 1`。
- Excalidraw 侧：pointer 位移未达阈值的新元素走 `isInvisiblySmallElement` 早退不渲染；点击命中用「内部射线投射 + 轮廓距离检查」双模（`shouldTestInside` 决定模式），并对上一次命中做单条目缓存（拖拽全程免重复 hit-test）。
- 实践值：**click/drag 分界 1–4px；命中缓存 per-drag；触控可放宽到 ~8px**。

**其他可抄细节**
- 三层画布架构：顶层 interactive canvas 独占指针事件，下层 static/new-element 画布零事件——光标移动、框选、吸附线重绘不触发元素重绘（5000 元素场景依然顺滑）。
- 吸附距离同为 **8 屏幕像素 / zoom**（500% zoom 时 = 1.6 画布单位）；绑定距离在 zoom < 1 时反向放大、**上限 30px**（缩小后更容易吸上）。
- 空格临时手型；滚轮平移、Ctrl/Cmd+滚轮缩放（锚定光标）。
- 选择手柄 hit-area 实测（tldraw 博客）：**edge 与 corner 同尺寸正方形**，无旋转命中区，用顶部外置可见旋转 knob——对 DOM 节点卡最易实现。

---

## 5. 交互微动效标准（Material / NNGroup / gesture-motion 共识）

- **时长**：微交互（hover、选中、handle 出现）100–200ms；常规状态过渡 200–300ms；>500ms 被感知为「卡」（NNGroup）。**退出动画永远比进入快**（Material：exit ≈ 进入时长的 2/3）。
- **缓动**：进入 `cubic-bezier(0.2, 0, 0, 1)`（fast-out-slow-in，Material standard）；退出 `cubic-bezier(0.4, 0, 1, 1)`（accelerate）；**手势驱动运动（拖拽、甩动、放置）用 spring 不用定长曲线**——必须可中断、跟手。
- **节点拖起**：scale 1.00→1.02~1.05 + 阴影加深一层（如 4px→16px 模糊、y 偏移 2→8）+ z 置顶，100–150ms 进入缓动；拖起瞬间阴影先动（抬起感）。
- **放置 settle**：释放后 scale 回 1 + 阴影回落，spring（Framer Motion snappy 档 ≈ stiffness 400–500 / damping 30–40），总时长 150–250ms；带一点 overshoot（1.008→1.00）但不弹两下。
- **菜单/工具条弹出**：`transform-origin` 钉在锚点（handle 或节点右上角），scale 0.95→1 + opacity 0→1，100–150ms；关闭 75–100ms；弹出方向自动避让视口边缘。
- **缩放/平移动画**（fitView、zoom-to-selection）：x/y/zoom 三量同时 ease，约 200–250ms；zoom 用对数插值否则视觉上减速不均。
- 所有拖拽中的反馈（框选矩形、连线预览、吸附线）**无动画、逐帧直渲染**——只对状态切换（选中、弹出、放置）做动效。

---

## 手写画布的交互验收清单（20 条）

1. 框选矩形 = `rgba(150,150,180,0.1)` 填充 + `1px dotted rgba(155,155,155,0.8)` 边框（或暗色等价），多选组外接框复用同一样式。
2. 节点选中态 = 边框色切换（如 `#bbb`→`#555` 暗色等价）+ z-index 置顶，**不新增阴影/光环**；选中态样式只有一个 CSS 变量。
3. 框选语义二选一并全局一致：相交选中（Figma 式，推荐）或 contain 默认 + Shift 切相交（Excalidraw 式）；清单里明确写死当前实现。
4. 点击/拖拽分界：pointer 位移 >1px 才进入拖拽，≤阈值按 click 处理（选中/取消选中）；连线 handle 同阈值防误触。
5. 每条 SVG 边下叠一条 `strokeWidth ≥ 20` 的透明命中 path；hover 高亮换色即时（无过渡或 ≤50ms）。
6. Edge 删除至少两路：Backspace 删选中 + hover 显示按钮（HTML overlay，不随 zoom 缩放）。
7. Handle 连线支持「点-点」模式（点源 handle → 点目标 handle，Escape 取消），不只拖拽。
8. 连线释放时距目标 handle 20px 内磁吸；重连拖拽的判定半径 ~10px。
9. 吸附阈值以屏幕像素计：8px / zoom；被拖拽元素自身不参与吸附目标；只对视口内元素求吸附。
10. 吸附指示线独立渲染层，逐帧直出，无过渡动画；颜色与选中色互补（暗色主题：选中蓝 + 对齐红/橙）。
11. 选择手柄三层命中区：edge 窄条 < corner 方块（外偏移）< rotate 外层方块（tldraw 式）；或 Excalidraw 式外置可见旋转 knob——二选一，全画布统一。
12. 手柄命中区 hover 即换光标（resize 双箭头 / 旋转圆箭头），不等 mousedown。
13. 缩放：Ctrl/Cmd+滚轮 = 缩放且**锚定光标**；裸滚轮 = 平移（Figma 式）；触控板捏合 = 缩放（锚定手势中心）；双击不劫持给缩放。
14. Space 按住 = 临时手型平移（grab 光标），松开还原当前工具；中键拖拽平移。
15. 拖动节点/连线至视口边缘自动卷屏（速度 ~15px/帧 档位），框选时同样生效。
16. `Shift+2` 类快捷键 = 动画缩放到选中（x/y/zoom 同时缓动 200–250ms，zoom 对数插值），`Shift+1` = fit 全图；URL 支持节点锚点定位并走同一动画。
17. 拖起动效：scale 1.02–1.05 + 阴影加深，100–150ms 进入缓动；放置 settle 用 spring 150–250ms、单次 overshoot；拖拽中位移本身零动画。
18. 弹出菜单：transform-origin 在锚点、scale 0.95→1 + fade 100–150ms、自动避让视口；关闭 75–100ms；退出动画恒快于进入。
19. Minimap（若做）：右下角、SVG 矩形节点 + 视口遮罩（rgba 半透明）、默认点击即定位，pannable/zoomable 可选；暗色模式只换变量。
20. 空态/提示/协作光标全部放 DOM overlay 层，画布渲染层零指针事件依赖（光标移动与元素重绘互不触发）。

---

**来源**：[React Flow <ReactFlow/> API](https://reactflow.dev/api-reference/react-flow)（默认值全表）· [React Flow base.css 源码](https://github.com/xyflow/xyflow/blob/master/packages/system/src/styles/base.css)（选中/框选/手柄默认样式）· [React Flow MiniMap](https://reactflow.dev/api-reference/components/minimap) · [React Flow Custom Edges](https://reactflow.dev/examples/edges/custom-edges) · [React Flow Edge 类型（不可见命中 path）](https://reactflow.dev/api-reference/types/edge) · [tldraw Snapping](https://tldraw.dev/sdk-features/snapping)（8px 阈值/三类吸附/indicators）· [tldraw: An exhaustive review of design tool hover areas](https://tldraw.dev/blog/a-review-of-design-tool-hover-areas)（各工具 hit-area 实测）· [tldraw Handles](https://tldraw.dev/docs/handles) 与 [v5.2.0 release notes](https://github.com/tldraw/tldraw/blob/main/apps/docs/content/releases/v5.2.0.mdx) · [Excalidraw #692](https://github.com/excalidraw/excalidraw/issues/692) / [#2376](https://github.com/excalidraw/excalidraw/issues/2376) / [#2377](https://github.com/excalidraw/excalidraw/issues/2377)（框选语义决策史）· Excalidraw 源码分析（zread：[Gesture & Input](https://zread.ai/excalidraw/excalidraw/21-gesture-and-input-handling)、[Snapping](https://zread.ai/excalidraw/excalidraw/14-snapping-and-alignment)、[Multi-Canvas](https://zread.ai/excalidraw/excalidraw/11-multi-canvas-architecture)、[Collision](https://zread.ai/excalidraw/excalidraw/16-collision-detection-and-hit-testing)）· [Figma: Pan and zoom](https://help.figma.com/hc/en-us/articles/1500004414582-Pan-and-zoom-in-FigJam) 与 [View options](https://help.figma.com/hc/en-us/articles/360041065034-Adjust-your-zoom-and-view-options)（Shift+1/2）与 [Measure distances](https://help.figma.com/hc/en-us/articles/360039956974-Measure-distances-between-layers)（红色测量线）· [Material Motion Speed](https://m2.material.io/design/motion/speed.html) · [NNGroup 动画时长](https://www.nngroup.com/articles/animation-duration/) · [To Spring or Not to Spring](https://ui-skills.com/topics/framer-motion/to-spring-or-not-to-spring/)

未验证项（已在上文标注或规避）：Figma 选中蓝/对齐红的具体色值（≈ 号标注）；React Flow Controls 默认按钮顺序（凭文档记忆，形态描述可靠）。