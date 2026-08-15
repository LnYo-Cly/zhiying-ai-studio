# LibTV 画布对齐 Gap 分析与实施计划（2026-08-15）

> 证据：`harness/context/research/libtv-canvas-ui-analysis.md` §11.22（本轮 live 补测）+ §11.15–11.21。
> 基线：master `355c4f7`（PR #16 浮动岛屿三栏布局）。
> 本文档是本轮改造的范围契约；完成后在 HA task 记录收口。

## 一、Gap 总表

| # | 差距 | 现状（master） | 目标（live） | 量级 |
|---|------|----------------|--------------|------|
| G1 | **公共 Composer 壳** | `node-local-composer.tsx`（canvas/）与 `agent-panel-sections.tsx` 的输入区（agent/）两套输入实现，表面/控件/发送钮样式各自手写 | 同壳不同控件集（§11.22.3）：surface r16/p2 + rounded-xl 输入面 + 32×32 控件钮 + 白底发送钮 + chips | 中 |
| G2 | **媒体 Composer 高度与 pill 集** | 所有类型固定 `h-[149.6px]`；视频 pill=参考/标记/特效/运镜（缺角色库）；图片=参考/风格（缺标记、缺预设钮） | 媒体态 192px；视频 5 pill、图片 3 pill + 预设钮（§11.22.2） | 小 |
| G3 | **高级设置折叠面板** | 无 | Composer 内 grid-rows 折叠：视频 3 开关（联网搜索/自动校验素材/智能引用 AutoLink）、图片 1 开关（§11.22.2） | 小 |
| G4 | **多选操作栏** | 无（`selectedNodeIds` 状态与框选已有，PR #16） | 选区上方居中操作栏：排列/保存到资产/创建副本/批量下载/打组▾/添加到Chat（§11.22.5） | 中 |
| G5 | **选区包络虚线框** | 框选拖影为品牌色 `--brand`/70%；释放后只有每节点选中边框 | 释放后保留包络框 `0.8px dashed #a8a8a8` r8 + 6% 白底（§11.22.5） | 小 |
| G6 | **打组** | `NodeGroup` 类型已有（workflow-types.ts:240），无渲染无入口 | 打组▾ 双项：打组/合并分镜组；组渲染为包络框（§11.22.5） | 中 |
| G7 | **Agent 跟随模式** | 双击媒体节点→`focusAgentOnNode`（开面板+聚焦 token+banner），无 mention 注入 | pill（正在跟随/取消ESC）+ mention 注入并跟踪单选 + 自动 fit 缩放 + ESC 退出（§11.22.4） | 中 |
| G8 | **空画布预设卡** | 空画布无中央预设 | 4 张 240×56 预设卡（故事脚本生成/角色三视图/全能参考生视频/音频生视频）（§11.22.6） | 小（可后置） |

不做（本轮明确排除）：Mantine 迁移（我们用自研抽屉+shadcn）、`预设`按钮的完整预设库（先挂弹层占位由产品定）、`排列`icon 的完整布局算法（先做对齐排列）、Composer 展开态已有实现保持。

## 二、oil-frontend 审查发现（顺带修复）

1. **同一业务两个输入实现**：节点 Composer 与 Agent 面板输入区各自维护 contenteditable/placeholder/提交逻辑——违反「同一能力一个实现」，由 G1 一并解决。
2. **`CanvasAgentPanel(props: Record<string, any>)`**：类型洞，17 个 any 解构；应定义 props 类型（数据流透明）。
3. **banner 噪声**：`clearWorkspaceSelection`/`selectNode` 每次都 setBanner（"已清空选中状态。"“已选中 X”）；高频无信息反馈属伪操作反馈，框选/空白点击应静默。
4. **快捷 pill token 漂移**：`#252629`/11px/#c7cad1 与 live `rgba(255,255,255,.05)`/12px/#919191 不一致，且与 Composer 内其它控件不同源（G2 顺带修）。
5. **`handleDraftKeyDown` 的 Enter 行为**：Agent 输入 Enter 在有建议时选词、无建议时不提交（需 Ctrl+Enter？实际为 onSubmit 仅按钮触发）——与节点 Composer 的 Ctrl+Enter 提交、live 的 Enter 提交不一致，统一为 Enter 提交/建议存在时 Enter 选词（G1 时统一）。

## 三、组件映射（按 AGENTS 选型序：shadcn → AI Elements → prompt-kit → 手写）

| 界面 | 选型 | 依据 |
|------|------|------|
| Composer 壳/输入面/控件钮/发送钮 | **手写共享件** `web/components/canvas/composer-shell.tsx` | 画布反缩放浮层 + 660px 固定几何是项目特有约束；库组件不携带这些几何；「已装组件不合适才手写」成立 |
| 快捷 pill | 复用壳内 `ComposerPill`（Button 变体不如手写 token 精确） | live token 逐值对齐 |
| 高级设置折叠 | CSS `grid-rows-[0fr→1fr]` 手写（live 同款） | 10 行 CSS，不引 Collapsible |
| 高级设置开关 | `npx shadcn add switch` | shadcn 官方 Switch，两行接入 |
| 多选操作栏 | 手写绝对定位工具栏（canvas 锚定）+ shadcn `DropdownMenu`（打组菜单，已装） | 浮层须钉在画布世界坐标上，菜单复用已装 |
| 跟随 pill | 手写 fixed pill | 单一样式件 |
| 打组/合并分镜组 | 复用 `NodeGroup` 模型 + 包络框渲染（与 G5 同一渲染件） | 已有类型 |
| Agent 消息区/输入 chips | 现有 message/bubble/message-scroller + mention-input（保持家族） | 已装面不重复引入 prompt-kit |

## 四、实施拆分（Task #5）

分支 `feature/2026-08-15-canvas-composer-multiselect`（自 master `355c4f7`）。

1. **C1 公共壳** ✅：`web/components/canvas/composer-shell.tsx`（Surface/输入面/IconButton/SelectorButton/SendButton/Pill/Chip）；`node-local-composer(.tsx/-bottom-bar.tsx)` 与 `agent-panel-sections.tsx` 输入区已改为消费壳。
2. **C2 媒体 Composer** ✅：媒体态 192px（引用出现改 min-h）；pill 清单对齐（视频 +角色库、图片 +标记）；pill 换 live token（white/5、12px、#919191）。
3. **C3 多选三件套** ✅：`multi-select-layer.tsx`（虚线包络框 #a8a8a8+6% 白底、居中反缩放操作栏、打组 DropdownMenu）+ `GroupLayer` 分组底板 + `arrangeSelectedNodes/groupSelectedNodes` mutations。
4. **C4 跟随模式** ✅：`follow-pill.tsx` + `followNodeId` 状态机（双击媒体→focusAgentOnNode 绑跟随 + mention 预填；单选切换跟踪换绑；ESC/取消退出）+ `sendSelectionToChat`（添加到Chat 多选注入）。
5. **C5 收尾** ✅：CanvasAgentPanel 类型化、选中/空白点击 banner 静默、marqueeRectFor 迁 viewport-utils。

**本轮明确不做（伪操作/无后端语义，留待产品或后端就绪）**：
- 高级设置折叠面板（联网搜索/自动校验素材/智能引用 AutoLink 开关）——后端无对应语义，做了即假开关。
- 操作栏「保存到资产」「批量下载」——master 的 library-asset-api 仅只读，无上传/下载 client。
- 打组菜单第二项「合并分镜组」——分镜组产品语义未定义。
- 图片 Composer「预设」按钮、空画布 4 预设卡（G8）——预设库内容需产品输入。

## 五、验收

- 单测 ✅：composer-shell（3）、multi-select-layer（4）、agent preset mentions（2）新增；全量 164/164。
- 四道门 ✅：tsc=0、lint=0、vitest 164/164、build 通过。
- 浏览器验收 ✅（2026-08-15，本机 dev server + smoke 账号，chrome-devtools 真实拖拽/键盘）：
  1. 框选两节点 → 虚线包络框 + 操作栏出现，操作栏与选区水平居中误差 0px；
  2. 打组 → 分组底板 + 「分组 1」标题渲染；
  3. 双击视频节点 → 跟随 pill + Agent 输入 chip「@视频生成 · 视频」；
  4. ESC（含 Agent 输入框聚焦时，经 onInputEscape 透传修复）→ pill 消失，chip 保留为草稿；
  5. Ctrl+滚轮缩放至 2.2× → Composer 宽恒 660px（带引用 min-h 自然增高为语义正确行为）；
  6. Agent 发送钮空输入 disabled（新壳生效）。
