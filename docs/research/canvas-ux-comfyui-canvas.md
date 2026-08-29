研究已完成。以下是报告。

---

# ComfyUI / LiteGraph.js 画布交互体系深挖报告

> 事实来源：Comfy-Org/litegraph.js（ComfyUI 官方 fork，TS 重构版）与 Comfy-Org/ComfyUI_frontend 源码逐行核对 + docs.comfy.org 官方文档。所有数值均为源码常量，可直接抄作业。引用文件：`LGraphCanvas.ts` / `LinkConnector.ts` / `NodeSlot.ts` / `DragAndScale.ts` / `CanvasPointer.ts` / `LiteGraphGlobal.ts`（litegraph fork）；`GraphCanvasMenu.vue` / `useMinimapInteraction.ts` / `useAutoPan.ts` / `palettes/dark.json`（frontend）。

## 1. 节点端口（slot）

**视觉尺寸（世界坐标 px，NodeSlot.draw）**
- 圆形端口：常态 r=4，高亮 r=5（放大 25%，不是 scale 动画，是状态切换）
- 空心圆（可选输入）：r=3 / 高亮 r=4，stroke 3px（填充色描边）
- Box（EVENT 类型强制方形）：14×10 矩形；箭头形 ~12×12；数组类型 3×3 宫格（cell 2px、间距 3px）
- **低质量模式**（缩放 < 0.6，可设置）：圆退化为 8×8 方块、隐藏 slot 文字——性能开关是渲染降级不是交互降级
- 端口颜色 = 类型色，从主题 CSS 变量取：`var(--color-datatype-<TYPE>, #AAA)`。官方 dark 调色板（dark.json）：MODEL #B39DDB、CLIP #FFD500、VAE #FF6E6E、CONDITIONING #FFA931、LATENT #FF9CF9、IMAGE #64B5F6、MASK #81C784、CONTROL_NET #6EE7B7……
- slot 出错时画 r=12 红色描边圈（比端口大 3 倍，吸睛）

**悬停反馈**
- 悬停端口：圆放大 + slot 标签文字变高亮色（NODE_TEXT_HIGHLIGHT #EEE→#FFF）
- **拖线经过节点时**（核心体验）：悬停节点的"第一个类型匹配 slot"自动高亮——不只在你正好悬在端口上才反馈。在节点体内任意位置都找 `findInputByType(type)` 并高亮那个端口

**连线时的端口反馈（#renderSnapHighlight）**
- 拖线中，目标候选点画 **#ffcc00 琥珀色实心圆 r=6**（箭头 slot 画箭头形状），两端锚点用 slot 形状描出
- 目标节点画 **半侧渐变描边**：roundRect 边框 + 以高亮点为中心的 radial gradient（#ffcc00aa→透明）+ 连接侧 linear gradient，明确"松手会连到这"
- **磁吸**（`snaps_for_comfy=true` 默认开）：拖线进入有效节点范围后，线的终点直接吸附到 `snapLinksPos`（候选 slot 坐标），不再跟鼠标——松手即中。鼠标只是选择目标，不是精确定位
- 拖线本体颜色：CONNECTING_LINK_COLOR **#AFA（绿）**，EVENT 类型用 #A86

**类型不匹配的拒绝视觉**
- **没有红色/X 提示**——拒绝方式是"正向反馈只给有效目标"：悬停不兼容 slot 时什么都不高亮，节点也不亮。无效 = 静默。类型校验 `isValidConnection`：`""`/`"*"` 视为通配（=0），大小写不敏感，逗号分隔多类型，EVENT↔ACTION 互配
- drop 在不兼容 slot 上：`canConnectToInput` 逐条过滤，失败静默跳过，线直接消失
- 端口命中区：**30×20 矩形**（视觉 8px 的端口给了 ±15/±10 的命中区，约 4 倍余量）

## 2. 连线

**渲染（renderLink）**
- 默认 Spline 模式（LinkRenderType=2，可选 Straight/Linear/Spline/Hidden）。三次贝塞尔，控制点沿端口方向偏移 `distance(a,b)`（两端距离全量——曲线肥厚、方向感强）；Linear 模式偏移 15/10
- 线宽 3px（connections_width），**外描边**：先画 3+4=7px 深色底线再画彩线——低对比背景下连线的可读性全靠这个，低质量模式下跳过
- 线色优先级：highlighted（悬停高亮=纯白）> link.color（单条连线可存自定义色）> link_type_colors[类型] > 默认 #9A9
- **中点标记**（linkMarkerShape，默认 Circle）：贝塞尔 t=0.5 处求点存 `_pos`（findPointOnCurve），画 r=3 黑点或沿切线角度的箭头（t=0.51 求角度）
- 命中判定：整条曲线 `ctx.isPointInStroke(path)`，线宽设为 **connections_width+7 = 10px 走廊**（设备像素 × dpi）；中点标记额外 ±4px 方块
- Reroute（改线器）：**Alt+点击连线**在该点插入 Reroute 并直接进入拖拽；Reroute spline offset 默认 20（两侧曲线平滑度）；中键点击（设置开）也可建 Reroute

**删除连线的方式（三选一全都有）**
1. **拖离**：从 input 端口抓住已连线（moveInputLink），拖到空白处松手 → `dropOnNothing → disconnectLinks`——"拔线"隐喻
2. **点击中点**：点中点标记 → showLinkMenu 菜单（Add Node / Add Reroute / Delete）；社区习惯也支持 Ctrl+Alt+点击端口直接断线（`ctrl_alt_click_do_break_link`）
3. 从中点拖动 = 平移画布（防误删：中点是"点"不是"拖"的目标）

**拖线中的高级手势**
- Shift+点击连线本体 → 从这条线的源输出**分叉出新线**（dragFromLinkSegment）
- Shift+点击 output 端口 → 抓走该端口的**全部连线**批量重连（multi link drag）
- 拖线时鼠标出画布边缘 → **AutoPan**：边缘 50px 内线性加速平移（0→maxPanSpeed，÷scale 保持世界速度恒定，RAF 驱动）
- **Link Release 行为**（设置，官方默认值）：松手在空白处且线仍有效 → 弹"兼容节点推荐"上下文菜单（默认）或搜索框（Shift 松手默认）——拖线直接变成"加节点"入口
- 松手在 widget 上 → widget 自动转 input 端口（getSlotFromWidget）；从转化出的端口拖出可还原

## 3. 多选与批量

- **框选**：空处按下拖出矩形，屏幕坐标系 strokeRect（1px 描边、无填充——克制）；松手 `#handleMultiSelect` 矩形归一化后与节点 bounds 求交。legacy 模式 Ctrl+拖=框选；standard 模式（新前端默认）空处直接拖=框选、中键/空格=平移
- **Ctrl/Cmd+点选**：toggle 增删；**Shift+点选**：加选（ComfyUI 语义，非区间）
- **群组移动**：选中集合统一进入 `startDraggingItems`，按各节点相对位移移动；**Shift+拖**= 移动全部已选（官方快捷键表如此列出，防拖丢部分选择）
- **Ctrl+A** 全选（processKey 内建，keyCode 65）；Delete/Backspace 删选中（空选则提示"no items selected"）
- 框选/多选后弹出 **Selection Toolbox 浮动工具条**（默认开）：Bypass、颜色、Pin、删除、局部执行、Frame 成组、转 Subgraph、Info、节点选项——批量操作不必记快捷键
- 删除节点时 **自动接驳**（Keep all links when deleting，默认开）：删中间节点时尝试把上游输出接到下游输入
- 粘贴本身就是批量：一次粘贴多节点+组+reroute+内部连线，并自动选中新集合

## 4. 快捷键体系（官方默认，全部可自定义）

| 键 | 命令 |
|---|---|
| Ctrl+Enter / Ctrl+Shift+Enter / Ctrl+Alt+Enter | 执行 / 插队执行 / 中断 |
| Ctrl+Z / Ctrl+Y | 撤销/重做 |
| Ctrl+S / Ctrl+O | 保存/加载工作流 |
| Ctrl+A | 全选 |
| Alt+C | 折叠/展开选中节点 |
| Ctrl+M / Ctrl+B | 静音/旁路选中节点 |
| Delete / Backspace | 删除选中 |
| Space（按住） | 临时平移画布 |
| Ctrl/Shift+Click | 加选节点 |
| Ctrl+C / Ctrl+V | 复制/粘贴（粘贴落在鼠标处，整体按最左上角对齐） |
| Ctrl+C / Ctrl+Shift+V | 粘贴且保留与未选中节点输出的连线 |
| Shift+Drag | 整体移动多选 |
| Ctrl+G | 给选中节点加 Frame（组） |
| Ctrl+, | 设置面板 |
| Alt+= / Alt+- | 画布放大/缩小 |
| **.** | **视图适配到选中节点** |
| P | Pin/取消 Pin |
| Q/W/N/M | 侧栏：队列/工作流/节点库/模型库 |
| F | 专注模式（全屏） |
| R | 刷新节点定义 |
| 双击左键 | 节点搜索（加节点） |
| Esc | 取消拖线/关闭菜单 |
| Alt+拖节点 | 拖出克隆（+5,+5 偏移） |
| Ctrl+Shift+拖 | 快速缩放（drag-zoom） |

无对齐分布类快捷键（对齐靠 Shift 吸附网格与 arrange 自动布局，位于右键菜单 Clean/Arrange）。

## 5. 节点交互细节

- **拖动区域**：默认整个节点体可拖（litegraph `allow_dragnodes`），不限于标题栏——点击优先级链：折叠按钮 > 端口 > widget > resize 手柄 > 体拖动。节点 z 序：**点击即置顶**，但 `flags.pinned` 节点永不置顶（钉住=锁定层级，不漂移）
- **折叠**：点标题栏 collapse 圆点或 Alt+C；折叠后变 80px 宽标题条（NODE_COLLAPSED_WIDTH=80），端口全部叠到标题右侧中线（drawCollapsed，r=4）
- **复制偏移**：Alt+拖克隆偏移 (+5,+5)；Ctrl+C/V 粘贴无固定偏移——落点 = 当前鼠标位置，多节点按集合最左上角对齐保持内部相对布局
- **新节点放置**：双击空白 → 搜索框 → 节点出现在双击点；"Always shrink new nodes"（默认开）= 新节点按最小尺寸出现。新前端有 **ghost 放置模式**：节点半透明（alpha 0.3）跟手预览，左键落位、右键取消——先看后放，杜绝"加完再找"
- **Pin（P）**：钉住节点；pinned 节点不参与网格吸附、不置顶
- **Bypass/Mute 视觉**：bypass 节点 bg 换成专用色（NODE_BYPASS_BGCOLOR）且整体 **alpha 0.2**；mute（NEVER）**alpha 0.4**——用透明度表达"图仍在但被跳过"，不删不藏
- **双击标题** = 改名（inline TitleEditor）；双击组标题 = 改组名；节点 hover 出现 tooltip（延迟 500ms 可调）；节点右上角 badge：ID、lifecycle、来源（狐狸=内置）
- **Resize**：右下角为默认（4 向手柄 NE/SE/SW/NW），拖动中实时 min-size 钳制（computeSize），光标随方向变化；resize 同样吃网格吸附

## 6. 画布手感

- **缩放中心 = 指针位置**（changeScale(value, [clientX, clientY])；键盘/按钮缩放才用视口中心）。缩放步进 zoom_speed=1.1/格（可调 1.01–2.5）；触控板 ctrl+滚轮走连续缩放 `1+deltaY*(1-1.1)*0.18`；Mac 双指捏合（metaKey）原生支持
- **缩放范围 0.1–10**；**|scale−1|<0.01 时吸到 1.0**（回到 100% 永远干净）——小细节大手感
- **平移惯性：没有**。拖拽即 1:1 跟手，无动量/回弹。ComfyUI 的手感来自即时响应（60fps 双 canvas 分层 + 脏矩形）而非物理模拟
- **网格吸附**：默认**关**；按住 Shift 临时开（或设置 always on）；吸附粒度 = 10px（CANVAS_GRID_SIZE，1–500 可调）；吸附可视化 = 拖动中在"将要落位的位置"画 **ghost 影子矩形**（0.5px 白 66% 描边 + 白 22% 填充），本体照常跟鼠标——预览与实体分离，松手前就知道会吸到哪
- **对齐参考线：没有**（不做 Figma 式 smart guides；整齐 = 吸附网格 + 自动 Arrange）
- **空格临时平移**：按住 space → `read_only=true`，任何拖动都变平移，光标变手型；松开恢复。中键拖 = 平移
- **Fit view（`.`）**：`fitToBounds` 目标缩放 = min(0.75·cw/w, 0.75·ch/h)（留 25% 呼吸边），min bounds 300px 防过度放大；**带 350ms ease-in-out-quad 动画**（animateToBounds，RAF）——适配是镜头运动不是跳切
- 双 canvas 分层（背景 links/grid + 前景 nodes/overlay），视口裁剪（visible_nodes + margin 20px）；低缩放（<0.6）自动降级渲染

## 7. 小地图/导航

- **位置**：右下角，与画布工具条（GraphCanvasMenu）成组。工具条按钮：模式选择（pan/标准）| 适配视图 | 缩放百分比（点开 ZoomControlsModal）| 小地图开关 | 连线显隐（route-off 图标）
- **尺寸** 253×200px，8px 圆角、1px 描边；`Comfy.Minimap.Visible` 设置持久化，`Comfy.Canvas.ToggleMinimap` 命令可绑快捷键
- **交互**（useMinimapInteraction）：
  - **点一下或按住拖** → 主画布居中到该世界坐标（pointer capture，拖动连续跟随——小地图就是触摸式导航板）
  - **滚轮** → 主画布缩放（步进 0.9/1.1，clamp 0.1–10），以小地图内光标处为中心
  - 渲染内容可配：节点 / 连线（ShowLinks）/ 组（ShowGroups）/ bypass 状态变暗 / error 状态标红 / 自定义节点色，主题感知（明暗两套）
- 数据源抽象（LayoutStoreDataSource / LiteGraphDataSource）——小地图只读布局快照，不触碰主渲染循环；性能 Issue 显示他们连"单次重绘只建一份数据源"都在意（#15216）

---

## 节点工作流画布的交互基线清单（ComfyUI 做对了什么）

**端口与连线（最高优先级）**
1. 端口命中区 ≥ 视觉尺寸 3–4 倍（8px 的圆给 30×20 命中区）；悬停放大 +1px 并高亮标签，无动画直接切
2. 拖线时：兼容的 slot 高亮琥珀色 r=6 圆 + 目标节点半侧渐变发光 + **线的终点磁吸到候选 slot**——松手即中，不需要瞄准
3. 类型不匹配 = 静默不给正向反馈（只给有效目标画高亮），绝不弹错误对话框打断拖拽
4. 连线 3px + 深色 7px 底描边（暗色主题可读性）；类型色映射到主题 CSS 变量；拖线中的线固定绿色 #AFA
5. 删线三通道：拖离端口松手在空白 / 点中点标记弹菜单 / Ctrl+Alt+点端口
6. Shift+点连线 = 从源头分叉新线；Shift+点输出端口 = 批量搬家全部线；Alt+点连线 = 插入 Reroute
7. 连线松手在空白 = "兼容节点推荐菜单"（默认）——拖线直接变成加节点的入口
8. 拖线/拖节点出画布边缘 50px 自动平移，速度线性渐入 ÷scale

**多选与批量**
9. 屏幕坐标 1px 无填充框选矩形；Ctrl 点选 toggle、Shift 加选、Ctrl+A、Shift+拖整组移动
10. 选中集合弹浮动工具条（bypass/pin/颜色/删除/成组/局部执行）——批量操作零记忆负担
11. 删节点自动接驳上下游连线；粘贴保留集合相对布局、落在鼠标处、自动选中新集合

**画布手感**
12. 缩放以指针为中心；clamp 0.1–10；|scale−1|<0.01 吸附回 100%
13. 无平移惯性、无对齐参考线——手感 = 1:1 跟手 + 60fps + 双 canvas 分层 + 视口裁剪；缩放低于 0.6 自动降级渲染而不是掉帧
14. 网格吸附默认关、Shift 临时开；吸附时画"落位 ghost 影子"（预览与实体分离）
15. Fit view 有 350ms ease 动画且只缩到 75%（留边）；空格/中键临时平移
16. Esc 永远取消当前拖拽（线/框/菜单）

**节点状态语法**
17. bypass = 换 bg 色 + alpha 0.2；mute = alpha 0.4——用透明度层级表达"存在但跳过"
18. Pin = 锁 z 序（不置顶）+ 免吸附 + 免 fit；点击默认置顶
19. 错误节点：r=12 红圈包端口、NODE_ERROR_COLOUR 描边——错误状态要放大 3 倍可见
20. 新节点：ghost 半透明跟手预览，左键放右键撤；搜索框从双击点出现

**导航**
21. 右下角工具条组（模式/fit/缩放%/小地图/连线显隐）；小地图 = 点击/拖拽即居中 + 滚轮缩放，只读布局快照不碰渲染循环

**一句话基线**：ComfyUI 的交互质感不来自动效，来自——命中判定宽裕、反馈只给有效目标、吸附让用户不用瞄准、删除永远有拖离通道、一切批量操作有图形化兜底（工具条/菜单）、性能靠降级而不是卡顿。

**参考来源**：[ComfyUI 官方快捷键文档](https://docs.comfy.org/interface/shortcuts)、[LiteGraph 画布设置文档（含全部默认值）](https://docs.comfy.org/interface/settings/lite-graph)、[ComfyUI 链接文档](https://docs.comfy.org/basic-concepts/links)、[Comfy-Org/litegraph.js 源码](https://github.com/Comfy-Org/litegraph.js)、[Comfy-Org/ComfyUI_frontend 源码](https://github.com/Comfy-Org/ComfyUI_frontend)、[社区快捷键速查](https://comfyuiweb.com/posts/comfy-ui-keyboard-shortcuts)、[ComfyUI-Wiki 快捷键](https://comfyui-wiki.com/en/interface/settings/shortcuts)。