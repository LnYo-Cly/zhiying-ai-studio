# basketikun/infinite-canvas 行为源码读解 — 生成态/框选/打组（2026-08-31）

> 方法：clone `basketikun/infinite-canvas` @ `ed013e8e5ce8ccab47cf2fc779f8e94555eb4c23`（证据 README 记录的评审版本）直接读源码。
> 定位：补 `canvas-competitor-dom-teardown-2026-08-30.md` §20 中因浏览器输入通道受限未采成的三个行为项。
> 注意：这是**另一参考项目**（非 LibTV/Neowow），规格是自研画布实现，引用时须注明来源。

## 0. 底座

- 栈：Vite + React 19 + Tailwind v4 + antd + zustand + radix（`web/package.json`）
- **没有 React Flow / @xyflow**——无限画布完全自研（`components/canvas/infinite-canvas.tsx` 256 行：viewport `{x,y,k}` 变换、滚轮以光标为锚缩放、`data-node-id`/`data-connection-id` DOM 标记做命中）
- 核心文件：`pages/canvas/project.tsx`（3201 行，交互主战场）、`components/canvas/canvas-node.tsx`（960 行）、`lib/canvas/canvas-node-geometry.ts`（几何）、`types/canvas.ts`（模型）

## 1. 生成中 / 失败态

### 1.1 状态机

```ts
type CanvasNodeStatus = "idle" | "success" | "loading" | "error";   // types/canvas.ts:18
// 两个粒度：
//   节点级  metadata.status + metadata.errorDetails
//   子资产级 CanvasNodeImage.status / CanvasNodeText.status（各带 errorDetails）——批量生成的每张图、多文本的每条独立成态
```

渲染分发（`canvas-node.tsx:451-455`）：`status==="loading"` → `LoadingContent`；`"error"` → `ErrorContent`；文本节点有部分内容时**内容优先于错误态**（`status!=="error" || texts.some(content)` 才渲染文本）。

### 1.2 LoadingContent 规格（`canvas-node.tsx:493-501`）

```
内容区垂直居中：40px 双色转环（border-2，底色 node.stroke、顶色 activeStroke，animate-spin）
+ 10px 字号、0.2em 字距的「生成中」caption（theme.node.activeStroke 色）
无进度百分比——纯不确定态。
```

### 1.3 ErrorContent 规格（`canvas-node.tsx:503-523`）

```
max-w-260px 居中列：errorDetails 红字（text-xs leading-5 text-red-300，缺省文案 canvas.node.failed）
+ 重试 pill：h-8 rounded-full border px-3 + RefreshCw(14px) 图标，hover:scale-[1.02]
  click 与 mousedown 双 stopPropagation——重试点击不得触发节点拖拽/选中
```

批量子图失败：每张失败子图独立挂 `BatchImageFailureActions`（重试 + 删除两个动作，placement left/right；`canvas-node.tsx:779,862-880`）。

### 1.4 中断恢复（`lib/canvas/canvas-generation-helpers.ts:117-130`）★

项目加载时跑 `resetInterruptedGeneration`：把所有卡在 `loading` 的节点/子图/子文本统一翻成 `error`，errorDetails = `canvas.generation.interrupted`（"已中断"）。**上个会话崩掉/关页的生成，重新打开后不会永远转圈，而是带原因进入可重试态。**取消与失败分离：`isGenerationCanceled`（AbortError/请求已取消）不算失败。

## 2. 框选 / 多选

### 2.1 工具模型（`infinite-canvas.tsx:108-133,207-208`）

```
tool = "select" | "pan"；Ctrl 或 空格 按住 = 临时互换（temporaryTool）
平移触发：中键永远平移；或左键 + tool=pan + 落点在背景
框选触发：左键 + tool=select + 落点在背景（!closest("[data-node-id],[data-connection-id]")）
  → pointerdown 即起框，无拖拽阈值；退化成空点按即清选
[data-canvas-no-zoom] / [data-connection-create-menu] 内的点按不进入画布手势
```

### 2.2 选区渲染（`project.tsx:3039-3052`）

```
SVG rect，世界坐标（left/top = min(start,cur)，wh = |cur-start|）
fill = theme.canvas.selectionFill；stroke = selectionStroke，strokeOpacity .55
strokeWidth = 1/viewport.k；dasharray = (6/k, 4/k)   ← 缩放补偿：任何缩放下都是 1px 描边 6:4 虚线
pointer-events-none，z-100
```

### 2.3 命中与生命周期（`project.tsx:1044-1066, 1222-1256, 1258-1265`）

- **命中 = AABB 相交**（碰到即选，不要求完全包含）：`rect.x < node.right && rect.right > node.x && rect.y < node.bottom && rect.bottom > node.y`
- **修饰键**：Shift = 加选（起点即继承当前选择集）；无 Shift = 起框瞬间清空选择
- 拖动过程中**实时刷新**选择集（每次 pointermove 重算全节点相交）
- 安全阀：pointermove 发现 `buttons===0`（拖拽中鼠标在窗外释放）→ 立即清框
- 单击选择：Shift/Meta/Ctrl = 切换（toggle），普通 = 单选替换
- 悬浮工具条**只跟单选**（marquee/多选/拖拽中隐藏，`project.tsx:593-594`）

## 3. 打组

### 3.1 模型

```
CanvasNodeType.Group = "group"        // 组是一等节点，从创建菜单建空组（builtin-nodes.tsx:28，minimapColor #94a3b8）
成员关系 = 子节点 metadata.groupId     // 没有树形结构——平面引用
```

**没有「多选→成组」动作**：组是先建空容器，再把节点**拖进去**。

### 3.2 成员判定与吸附入组（`canvas-node-geometry.ts:15-56`）

- 拖动预览中：任一被拖节点的**中心点**落入某 Group 的 AABB → 该组高亮为 drop target（`[...nodes].reverse()` 取 z 序最上的组）
- 松手提交（`project.tsx:1150-1165`）：
  - 有 drop target → `snapNodesIntoGroup`：组内 **24px 内边距**包络钳制（移动节点组整体 bounds 超出则平移收回），并写入 `metadata.groupId`
  - 无 target → 按中心点 `findContainingGroupId` 重算归属（拖出组外即自动移出，groupId=undefined）
- 组自身不可被吸附进组；`movedIds` 含 Group 时跳过 target 搜索
- **选中展开**：激活组时其全部成员一并进选择集（`project.tsx:623-626`）→ 因此拖组=拖组+成员（拖拽作用于选择集）
- 点击组成员仍可独立选中/开面板（点组空白处只选组；`project.tsx:1170-1176` 组不接收下方面板）

### 3.3 视觉（`canvas-node.tsx:298,361-364`）

```
z 序：组 z-[5]，常节点 z-10、选中 z-50 —— 组永远垫底
背景 transparent；borderStyle dashed（普通节点 solid）
border：常态 node.stroke；drop-target 或激活 = selectionBlue
drop-target 高亮：外圈 0 0 0 2px selectionBlue@40% + 内衬 inset 0 0 0 999px selectionBlue@6%（双环+淡填充）
组不渲染 ConnectionHandleDot、不渲染下方面板、不渲染底部渐变遮罩
```

## 4. 值得直接搬进智影的四个机制（映射备忘）

1. **中断恢复**：项目 rehydrate 时把遗留 loading 翻 error+原因——智影画布的协作/生成恢复路径目前没有这一层。
2. **批量子资产粒度状态**：一次生成 N 张图，每张独立 loading/error/retry/delete，节点级只做汇总。
3. **框选无阈值 + buttons===0 安全阀**：down 即起框语义最简；窗外释鼠标不残留选框。
4. **组 = 平面 groupId 引用 + 中心点判定 + 24px 吸附钳制**：无树形结构的组，撤销/协作序列化都简单（对比 React Flow 的 parentId 方案）。

## 5. 未覆盖

- 框选与组批处理（marquee 圈中一组成员后有无批量操作工具条）——代码里有 `hasMultipleSelectedNodes`（`project.tsx:607`）但多选工具行为未追。
- 生成 loading 期间 Composer 的禁用/可编辑策略、取消生成的入口（`isGenerationCanceled` 存在，取消按钮位未定位）。
