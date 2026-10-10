# 画布节点对齐影策：本体 / 状态 / hover / 头条·composer / 连线

> 状态：已批准（2026-10-10，四节逐节评审通过）。HA 任务：`task_51bacfd244767edeaee1e6bb0e`。

## 背景

PR #149（`edf32419`）完成了影策对齐的第一步：共享节点契约底座 + 14 个 kind + 视口快捷键，
并把公共交互显式列为范围外。用户确认以下 5 个维度仍未对齐：

1. 节点本体样式；2. 节点各状态样式；3. 点击与 hover 样式；
2. 节点头条工具条与底部 composer AI 对话框的有无、样式与交互；
3. 不同节点连接与连线的样式、交互。

参照源：`https://github.com/ddcat-ai/open-ai-canvas`（MIT）+ 在线版 `yingce.tv`。
对照用 checkout 在 `/tmp/open-ai-canvas`（临时目录，不进仓）。
参照栈：自研画布（无 ReactFlow），React 19 + Vite + Tailwind v4 + Zustand；
我方：自研画布（绝对定位卡片），Next.js 16。两者结构可直接对照。

## 已批准决策

- **深度**：影策同款还原，**分批落地**。
- **第一批**：本体 + 状态（地基先行，返工最少）。
- **验收**：每批并排截图对照（yingce.tv 同场景 vs 本地），由 owner 终审。
- **做法（方案 A， owner 修订）**：对照重实现——对照参照的 token 值、量度与结构，
  自己重写实现；**不逐字搬运代码，不加 attribution 文件，不注来源与 MIT 链接**。

## 批 1：本体 + 状态（本批）

### 视觉层移植

- **Token**：移植参照 `web/src/lib/canvas-theme.ts` 中 `canvasThemes.dark` 的
  `node` / `accent` / `toolbar` 三组（浅色主题不在本轮；参照默认也是 dark）。
  能一一对应的保留我方变量名（如 `--color-surface-node` ← `#181818`），缺的按
  `canvas/node/...` 语义新增。参照 dark 关键值（已核对源码）：
  node fill `#181818`、stroke `rgba(255,255,255,.12)`、
  shadow `0 8px 24px rgba(0,0,0,.34)`、hoverShadow `0 12px 30px rgba(0,0,0,.46)`、
  activeStroke `#f1f1f1`、text `#ededed`、muted `#a3a3a3`；
  accent primary `#f5f5f5`、danger `#fb7185`。
- **本体量度**：外壳圆角取参照 `--node-radius` 定义值（实现时核对），边框 1px、
  阴影/hover 阴影取上；标题**从卡外悬浮（现 `-24px`）搬进卡内标题行**：
  图标 + 名称（`text-xs font-medium`，参照 `canvas-node.tsx:626`）+
  重命名铅笔 + 分辨率 meta。
- **`mediaBare` 保留**（有内容未选中时剥 chrome），贴参照量度。
- **不动**：`workflow-model`、持久化、生成链路、叶子内容区；只换壳不换馅。

### 状态机映射

| 我方信号 | 影策状态 | 视觉 |
|---|---|---|
| `selected` | `selected` | `activeStroke` 边框 + `hoverShadow` |
| 连线起草中的目标节点 | `target` | 同 selected 强调（现有 `connectionDraft` 高亮收敛到此） |
| Agent/composer 当前操作对象 | `focus` | 同 selected 强调（现有 `highlighted` 按语义拆分） |
| 选中节点的上下游关联节点 | `related` | 弱强调（`highlighted` 的另一半语义） |
| 其余 | `idle` | 透明边框 + 基础阴影 |
| hover（未选中） | — | 边框加深 + `hoverShadow`，不改变状态 |

- **徽标**：`generating→loading`（脉冲圆点）、终态成功→`success`、`error→error`；
  仅非 idle 且非 frame 类节点渲染；现有卡面角标 `TriangleAlert` 撤掉，
  错误文案（"生成已中断"等）保留进卡内状态区。

### 验证（批 1）

1. 并排截图：同场景 yingce.tv vs 本地，owner 终审；
2. 状态矩阵故事：同一节点 8 种状态截图对照；
3. 映射表每行一个单测；`lint`（含源码规模）/`typecheck`/`vitest`/`build` 全绿。

## 批 2：连线（计划，不在本批实现）

强调态光晕 blur + 渐变流光 + 彗星动画、线宽/命中区/端点圆点、右键菜单、
hover-only 模式。**开放点**：参照无箭头、无中点删除/重连钮，我方有——
同款还原意味着拿掉，批 2 开工时由 owner 定。

## 批 3：hover/click + 头条/composer（计划）

左右连接导轨（hover 显现）、页面级浮动头条工具栏（跟随节点、hover 保持）、
节点底部 prompt 面板。参照依据：`canvas-node-toolbar.tsx`（页面级挂载）、
`canvas-node-prompt-panel.tsx`、`ConnectionSideRail`。

## 证据索引

- 参照节点壳：`canvas-node.tsx`（782 行；`node-element`、五态 140-143 行、徽标 296 行、
  导轨 416-417 行）；连线：`canvas-connections.tsx`（188 行，全读）。
- 我方节点壳：`web/components/create/canvas/workflow-node-card.tsx`
  （外置标题 168-185 行、外壳 119-128 行）；连线：
  `web/components/create/canvas/workflow-edge-layer.tsx`（173 行，全读）。
- #149 范围：`git show edf32419`（契约底座 + 14 kind + 快捷键，公共交互明确除外）。

## 边界与风险

- 浅色主题不在本轮；不新增依赖；对照重实现同样适用于批 2/批 3。
- 本体改动集中在 `workflow-node-card.*` 与 `globals.css` 的 canvas 段；
  注意 `web` 源码规模门禁（组件 300 行 / 库 500 行），超了就拆。
