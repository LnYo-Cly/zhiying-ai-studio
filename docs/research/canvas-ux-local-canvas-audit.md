# zhiying 画布交互审计（只读）

审计范围：`web/components/create/canvas/*`、`web/components/create/hooks/use-canvas-*.ts`。关键文件行数：canvas-stage.tsx 329 / workflow-node-card.tsx 365 / use-canvas-gestures.ts 283 / use-canvas-viewport.ts 292 / use-canvas-keyboard.ts 71 / workflow-edge-layer.tsx 78 / canvas-context-menu-items.ts 29 / workflow-node-menu.tsx 95 / workflow-port-button.tsx 136 / node-generating-shimmer.tsx 88。

---

## 1. 节点选择/拖拽

**现状**：选中态=每类节点专属色 border + `ring-2 ring-inset ring-<色>/20` + z-30（canvas-types.ts:241-252 nodeKindMeta.selected）；hover 仅非文本节点 `hover:border-[#565b64]`；拖拽阈值 3 世界像素（use-canvas-gestures.ts:67），rAF + DOM 直写 transform（性能功底很好）；多选拖拽整组 delta 平移（multiDragDraft），组框拖拽、框选（Shift 加选）齐备；点击/拖拽冲突用 suppressNodeClickRef + setTimeout(0)/400ms 兜底抑制。
**差距**：无 Shift/Ctrl+点击加选——selectNode 永远 `new Set([nodeId])`（use-canvas-selection.ts:145 附近），多选只能框选；拖拽中无任何 elevation（阴影不变、无 scale、无 z 提升、卡片无 `cursor: grab/grabbing`）；无对齐吸附线/智能参考线（只有 16px 网格 snap，且默认关）；无 Alt+拖拽复制、无方向键微移。
**建议**：selectNode 接收 modifier（~30 行，use-canvas-selection.ts + workflow-node-card.tsx onClick 传 event）；拖拽 started 时给卡片挂 `dragging` class（阴影加深 + scale(1.01) + cursor-grabbing，~15 行 CSS + gestures 里 1 行）；方向键 nudge（1px/Shift 10px，~25 行进 use-canvas-keyboard.ts）。

## 2. 连线

**现状**：端口 80px 命中区 + 20px 视觉 "+"，磁吸跟随（80ms/400ms 回弹），选中或拖线时才显示；支持点击-点击和拖拽两种连线模式（4px 阈值，use-canvas-connections.ts:92）；拖拽中合法目标 sky 高亮、非法目标 0.3 透明度；松手落空白弹 quick-connect 建节点面板；预览线为 7-7 虚线 sky + 端点圆。边：贝塞尔曲线、32px 透明命中描边、点击选中、选中 2.2px/有流 1.6px 虚线动画/普通 1.0px、按 kind 四色（canvas-types.ts:263-269）。删边=点选边 + Delete。
**差距**：`replaceEdgeId` 重连是死代码——没有任何入口把它初始化为真实 edge id（仅 draft 内部透传），即**已有连线无法拖拽改接**，只能删了重连；边无 hover 态（颜色/粗细不变、无 hover 删除 X）、无右键菜单、无箭头指示方向（仅 hasFlow 时两点有圆点）、edge.label 不渲染在画布上；端口在未选中时靠 hover 唤出，可发现性弱于即梦/Comfy 的常显小圆点。
**建议**：边中点加拖拽把手写入 replaceEdgeId 打通既有重连逻辑（~60 行，workflow-edge-layer.tsx + use-canvas-connections.ts）；hover 边高亮 + 中点浮动删除按钮（~40 行）；非选中节点常显 6px 小圆点、hover 扩为 "+"（workflow-port-button.tsx ~10 行）。

## 3. 右键/上下文菜单

**现状**：canvas-context-menu-items.ts 共 29 行两个分支——节点 5 项（打开详细编辑/复制节点/锁定·解锁/分隔/删除）、空白 6 项（上传/添加节点/撤销 ⌘Z/重做 ⇧⌘Z/清空画布）；有 icon、hint、destructive、disabled 态；一级扁平。双击空白弹的 WorkflowNodeMenu 是另一套：200px 宽、9 种节点 + 上传/生成历史两组、Beta/NEW 徽章（workflow-node-menu.tsx）。
**差距**：节点菜单缺高频项：重命名、成组/取消成组、排列、运行、复制粘贴；多选态右键无批量菜单（批量操作只在浮动工具条）；连线上无右键菜单（删除/改类型/看详情）；无二级子菜单结构，锁与删除挤在一层；菜单项无快捷键列（仅 undo/redo 有）。
**建议**：节点分支按选中数分支（多选=成组/排列/批量删除），补「重命名/运行」两项（canvas-context-menu-items.ts +10 行、use-canvas-selection.ts handleContextAction +15 行）；edge 分支 3 项：删除连线/重连/详情（+25 行）。

## 4. 快捷键

**现状**（use-canvas-keyboard.ts 完整清单）：Space 按住平移、Esc 级联关闭（富文本→内联编辑→连线→菜单→缩放菜单→面板→跟随→清选区）、Delete/Backspace 删选中（含边）、⌘Z/⇧⌘Z、Alt+Shift+F 或 0=整理、1=100% 缩放、V/H 切选择/抓手。工具条快捷键面板（canvas-toolbar.tsx:213）与实现一致。
**差距**（对比 Comfy/Figma 基线）：无 Ctrl+C/V/X、无 Ctrl+D 快速复制（右键才有）、无 Ctrl+A 全选、无方向键微移、无 +/- 缩放、无「缩放适配」键（fit 只在菜单里，`0` 被 organize 占了，Figma 惯例 0/Shift+1=fit）、无 Tab/Enter 在节点间导航、无 Ctrl+拖拽复制。且 `0`=`organize` 与 `1`=`100%` 的语义和 Figma 相反。
**建议**：补 Ctrl+A/C/V/D + 方向键 nudge + Shift+1=fitCanvas（use-canvas-keyboard.ts 共 ~45 行，复制粘贴走 clipboard 内部结构即可，duplicateNode 已存在于 use-canvas-node-mutations.ts）。

## 5. 缩放/平移/小地图

**现状**：裸滚轮=平移、Ctrl/Cmd+滚轮=指针中心缩放、Shift=横向；0.1–8x、步进 0.1；帧路径命令式直写 transform+pattern，state 150ms debounce 提交（性能架构正确）；按钮缩放 200ms/fit 300ms 动画且可被中断；视口按项目 localStorage 持久化。小地图默认**关闭**（use-canvas-workspace-state.ts:37），150×110，节点灰色矩形（选中浅灰）+ 视口遮罩，支持点击/拖拽导航（rAF），包围盒记忆化。缩放入口：工具条 popover（百分比可输入、放大/缩小/适合屏幕、预设档）。
**差距**：缩放预设只有 `[0.5, 1, 8]`（canvas-types.ts:179）——没有 200%/25% 常用档、8 这个档位奇怪；无右下角常驻 ± 缩放控件（即梦/Figma 标配，现在要开 popover 两步）；小地图默认关、无节点类型着色、不画边、无视口矩形拖拽边框语义（整块 crosshair）；`changeCanvasZoom` 走视口中心而非指针。
**建议**：预设改 `[0.25, 0.5, 1, 2, 4]`（1 行）；canvas-toolbar.tsx 加常驻 zoom pill（- 百分比 + fit，~30 行）；小地图矩形按 nodeKindMeta.port 着色（~8 行，canvas-toolbar.tsx:173）。

## 6. 视觉细节

**现状**：卡片 rounded-[12px] + border-line + shadow-card + `transition duration-150`；三态视觉分明：选中=类别色 ring、highlighted=amber #f0c65f（参考挑选）、错误=#7f1d1d 边 + 覆盖层 + 重试按钮；生成中=整卡 shimmer。标题浮在卡上方 24px、按 1/zoom 反缩放保持屏幕恒定字号；端口/菜单同样反缩放。连线四色语义（reference 蓝/continuity 琥珀/compose 紫/result 绿）。
**差距**：选中态 11 种节点 11 套颜色，多选时视觉噪杂且与「系统级选中=品牌色」的惯例（Figma 蓝框）冲突；hover 态弱（仅边框微亮，无阴影提升）；`hasFlow` 时边被强制覆盖成 sky 动画（workflow-edge-layer.tsx:35）——kind 色彩语义在最有信息量的时刻丢失；边无箭头、无标签；文本节点 shadow-none 与其他节点阴影层次不一致。
**建议**：选中统一为单一品牌色 ring + 保留类别色只做端口/徽章（canvas-types.ts 改 selected 字符串，~11 行）；hasFlow 改为「kind 色 + 流动虚线动画」而非换色（edge-layer ~5 行）；边终点加小箭头 marker（~15 行）。

## 7. 空态 / undo 反馈 / 生成动画

**现状**：空态=居中虚线 CTA「双击画布添加节点 / 或从右侧 Agent 用一句话开始创作」（canvas-workspace-view.tsx:201-208），可点击、有 hover；undo/redo 反馈=左下 statusLine banner 文字「已撤销。」；生成中=NodeGeneratingShimmer：骨架（空体）或旧图压暗虚化（再生成）、2.4s 扫光、底部胶囊含类型图标+百分比/阶段+ETA（图 1min/视频 2-5min）+取消按钮，标题栏另有 spinner，reduced-motion 支持。
**差距**：空态没有模板/起手式入口（即梦有「图生视频/剧本→分镜」起手模板卡）；undo 反馈无「重做」撤销动作按钮（toast 一次性），也无撤销历史可视（canvasPanel "history" 面板存在但与快捷反馈断裂）；进度无排队位次、无耗时统计、完成后无进入/退出过渡（shimmer 突然消失）；批量生成无整体进度。
**建议**：空态加 3 个起手模板卡（~30 行）；banner 组件加 action 按钮支持「重做」（use-canvas-history.ts + banner ~25 行）；shimmer 退出加 200ms fade（~10 行 CSS）。

---

## Top15 改造清单（按影响力排序）

| # | 改造 | 文件（绝对路径前缀 `G:\My_Project\python\gitlab\产品\zhiying\web\`） | 估行 |
|---|---|---|---|
| 1 | Shift/Ctrl+点击多选 + Ctrl+A 全选 | `components/create/hooks/use-canvas-selection.ts`（selectNode 加 modifier）、`workflow-node-card.tsx` onClick 传 event、`use-canvas-keyboard.ts` | ~45 |
| 2 | 剪贴板：Ctrl+C/V/D 复制粘贴 | 新 `hooks/use-canvas-clipboard.ts` + `use-canvas-keyboard.ts`（复用 use-canvas-node-mutations.ts 的 duplicateNode/detach 逻辑） | ~90 |
| 3 | 边重连：中点把手拖拽（打通 replaceEdgeId 死代码） | `components/create/canvas/workflow-edge-layer.tsx` + `hooks/use-canvas-connections.ts` | ~60 |
| 4 | 边 hover 态 + 悬浮删除按钮 + 边右键菜单 | `workflow-edge-layer.tsx`、`canvas-context-menu-items.ts`、`use-canvas-selection.ts` handleContextAction | ~65 |
| 5 | 方向键微移（1px / Shift 10px，含多选） | `hooks/use-canvas-keyboard.ts` + 复用 moveWorkflowNode | ~25 |
| 6 | 拖拽 elevation：dragging class（阴影/scale/cursor） | `workflow-node-card.tsx`（shellClass）、`use-canvas-gestures.ts`（started 时挂 class），CSS 在 globals | ~20 |
| 7 | 快捷键补齐：Shift+1=fit、±=缩放、`0` 语义改回 fit | `hooks/use-canvas-keyboard.ts` + `canvas-toolbar.tsx` 快捷键面板文案同步 | ~15 |
| 8 | 选中态统一品牌色 ring（去 11 色噪杂） | `components/create/canvas/canvas-types.ts` nodeKindMeta.selected（241-252 行） | ~12 |
| 9 | 常驻缩放控件（zoom pill：-/百分比/+/fit）+ 预设档修正 | `components/create/canvas/canvas-toolbar.tsx`（155-166 行区域）、`canvas-types.ts:179` | ~35 |
| 10 | 小地图默认开 + 节点按 kind 着色 | `hooks/use-canvas-workspace-state.ts:37`、`canvas-toolbar.tsx:173`（fill 用 nodeKindMeta.port） | ~12 |
| 11 | 节点/多选/边右键菜单扩容（重命名/运行/成组/排列） | `canvas-context-menu-items.ts`、`hooks/use-canvas-selection.ts`（handleContextAction 分支） | ~50 |
| 12 | hasFlow 边保留 kind 色 + 箭头 marker + 边标签 | `workflow-edge-layer.tsx`、`canvas-utils.ts` buildCurve | ~25 |
| 13 | 空态起手模板卡（剧本→分镜→视频三卡） | `canvas-workspace-view.tsx`（201-208 行区域） | ~35 |
| 14 | undo toast 带「重做」action | `hooks/use-canvas-history.ts` + banner/statusLine 组件 | ~30 |
| 15 | 端口常显小圆点（未选中时 6px，hover 放大） | `components/create/canvas/workflow-port-button.tsx`（visible/opacity 逻辑 ~125 行处） | ~15 |

**总评**：性能架构（DOM 直写、rAF 节流、视口裁剪、memo 边界、命令式视口）已是企业级水准；差距集中在**编辑操作完备性**（多选修饰键、剪贴板、微移、边重连）与**状态反馈细节**（拖拽 elevation、边 hover、统一选中色、undo 可逆提示）——全部是增改交互层，不动渲染内核。