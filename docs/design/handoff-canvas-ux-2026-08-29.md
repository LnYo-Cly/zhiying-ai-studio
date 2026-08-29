# 交接文档：画布企业级改造收尾 + 未完成事项

> 2026-08-29 生成。交接人：Claude Code（本会话）。接收人：下一个 agent。
> 会话已完成 51 个 commit（协作系统 P0/P1/P2 全量 + 产品 backlog 六件 + 画布 UX 五波）。
> 本文档只列**未完成**事项及精确上下文。

## 一、画布 UX 审计 Top15 完成度（13/15）

审计报告：`docs/research/canvas-ux-local-canvas-audit.md`（含每项 file:line 与估行数）。
四路调研报告：`docs/research/canvas-ux-{competitor-canvas, comfyui-canvas, canvas-lib-best, local-canvas-audit}.md`。

### ✅ 已完成（勿重做）
| # | 项 | commit |
|---|---|---|
| 1/2/5/7 | Shift/Ctrl 多选、Ctrl+A、方向键微移、剪贴板 C/V/D、Shift+1 fit | `24319cb` 第一波 |
| 6/8/12/15 | 拖拽 elevation、统一白 ring 选中、边箭头+语义色、端口常显 | `96388e0` 第二波 |
| 9/10 | 常驻缩放控件（-fit+）、小地图默认开+11色着色 | `5bf0d0e` 第三波 |
| 4 | 边 hover 加粗 + 中点 × 删除钮 | `bf0fc1d` 第四波 |
| 11/14/13 | 右键菜单扩容（定位/整理/缩放适配）、undo banner 重做钮、空态模板卡 | `7cf5422`/`3461d4c`/本会话最后 commit |

### ⏳ 未完成 2 件

**#3 边重连把手（打通 replaceEdgeId 死代码）** —— 唯一剩余的功能性缺口
- 现状：`web/components/create/hooks/use-canvas-connections.ts:51` 已有完整重连逻辑
  （`draft.replaceEdgeId ? removeWorkflowEdge(...) : ...`），但**全库没有任何入口把
  replaceEdgeId 初始化为真实 edge id**——即已有连线无法拖拽改接，只能删了重连。
- 实现方案（约 60 行）：
  1. `web/components/create/canvas/workflow-edge-layer.tsx` 的 `EdgeDeleteButton`
     旁加一个「重连把手」（中点另一个小圆钮，或按住 Alt 点击边）。
  2. 点击把手 → 调用 selection 层的连线起点逻辑：需要新 prop
     `onReconnectEdge(edgeId)`，由 view 转发给
     `use-canvas-connections.ts` 的 `handlePortPointerDown`（或新增入口），
     以 `{ nodeId: edge.target.nodeId, side: "input", replaceEdgeId: edgeId }`
     开启 connectionDraft——用户随后点新端口即完成改接（终点侧重连）。
  3. 若从 source 侧重连：`{ nodeId: edge.source.nodeId, side: "output", replaceEdgeId }`。
  4. 完成后 `connectionDraft` 走既有 completeConnection，重连语义已在
     :51 行实现（删旧边+连新边+快照）。
- 注意：`workflow-edge-layer.tsx` 已有 `hoveredEdge` state 和
  `EdgeDeleteButton`（r=9 暗底 ×钮）——重连把手可做成同点位另一侧小圆钮
  （如右半圆、accent-info 色）避免遮挡。

**#13b 空态模板卡宿主接线**（UI 已提交，回调未接）
- `canvas-workspace-view.tsx` 已渲染 3 张模板卡，点击调
  `onEmptyTemplate?.(flow)`（flow 值：`"opening"` / `"image-assets:product"` / `"clip"`）。
- **宿主未传该 prop**：需在 `web/components/create/canvas/canvas-workspace.tsx`
  （`<CanvasWorkspaceView {...setup} {...runtime} {...commands} .../>` 处）接线：
  - `"opening"` → 触发 opening draft（参考 `use-canvas-workspace-setup.ts`
    的 `openingBundle` 逻辑 / `launch-params.ts` 的 `hasPrompt` 路径，
    最薄做法：`window.location` 加 `?prompt=` 后 reload，或直接调
    `buildOpeningDraft` + `applyWorkspaceOps` 的 replace-workspace 路径——
    参考 `use-workspace-persistence.ts:76-83` 的 shouldApplyOpening 分支）。
  - `"image-assets:product"` → 设置 launch.flow = `image-assets:product`
    重新初始化（参考 `IMAGE_ASSET_PRESETS`，`use-canvas-workspace-setup.ts:16`）。
  - `"clip"` → 直接插入 smart-clip 节点（`insertNode` in
    `use-canvas-node-mutations.ts`，kind `"smart-clip"`）。
- 若觉得三卡语义过度设计，也可直接删掉模板卡区块
  （`data-canvas-empty-templates`），恢复单卡引导——交互论证留给产品。

## 二、明确后置/未做（设计文档已记录，非缺陷）

来自 `docs/design/team-collab-design-2026-08-28.md`：
1. **protected 锁**（owner 才可解）——现在锁是普通锁，任何 editor 可解。
2. **版本历史「一键恢复」**——历史浏览/快照预览已做（`WorkspaceHistoryCase`
   + `workspace-history-dialog.tsx`），恢复语义 = 以快照为基线发新 op，
   未实现按钮。
3. **生成事件回写的 text/image 路径**——gen-done 事件只挂了 video
   Finalizer；text/image 走 worker tick 轮询（可用，未挂钩）。
4. **分享链接有效期/权限收紧**——当前 token 永久有效直到关闭。
5. **Agent 生成进度回写画布节点徽标**（感知链第 2 步）。
6. **评论实时推送**——目前窗口聚焦刷新。

来自产品 backlog（`docs/research/platform-optimization-backlog-2026-08-28.md`）：
- 时间线↔画布往返（clip 送回生成原地替换）
- 模板体系（风格预设可保存/分享）
- 剪映工程格式导出
- 多视角已做（三视图），但「多机位组图」未做

## 三、工程债（lint 门禁例外，到期自动失败）

`web/source-size-exceptions.json` 中两个本会话注 raises 的例外，**都应在
专门重构轮次拆分消除**（到期 2026-10-31）：
1. `components/create/canvas/canvas-workspace-view.tsx`（threshold 330）
   —— 视图装配层被协作+UX 多轮注入。拆分方向：协作注入
   （presence/follow/comments/history/bring）抽成独立 wrapper 组件
   `<CanvasCollabLayer>`；模板卡抽 `<CanvasEmptyTemplates>`。
2. `components/create/canvas/workflow-node-card.tsx`（threshold 306）
   —— 节点卡视觉核心。拆分方向：卡内区块（标题/媒体预览/动作行/状态）
   组件化。

另：`canvas-stage.tsx` 曾被压到 301/302 行边缘——下次改动它大概率
超限，需同步拆分（候选：PreviewLine/ComposerAnchor 已是独立函数，
可移出文件）。

## 四、环境/验证基线

- 后端：`mvn -pl zhiying-backend-app spring-boot:run`（237 测试全绿，
  V41-V49 已迁移）。**注意**：会话结束时后端/前端进程均已停止（000），
  重启后 health 200 才可验收。
- 前端：`npm run dev --prefix web`（305+ 测试）。
- smoke 账号：A `agent-smoke@zhiying.local / SmokeTest123!`、
  B `collab-smoke@zhiying.local / CollabTest123!`（DB 手动激活过的）、
  C `share-viewer@zhiying.local / ShareTest123!`。
- 千节点压测项目：`prj_964a2e9b-5c67-4b40-bac1-1d693ab7a99a`（perf-1000，
  564 条 op_log，可用于版本历史/性能验证）。
- 双开验收要点：拖拽 elevation、统一白 ring、边箭头、hover 边中点 ×、
  彩色小地图、Ctrl+C/V/A/D、Shift+1、右键新菜单项、undo 后 banner 重做钮、
  空态模板卡（点击无反应 = #13b 未接线）。

## 五、关键架构不变量（改动前必读）

1. **协作 op 通道**：所有 setWorkflow 直改已收敛到
   `setWorkflowSynced`（diff 桥，`workflow-diff.ts`）——新交互写状态时
   **必须**走它而非裸 setWorkflow，否则队友看不到。
2. **G 类不进通道**：生成轮询（applyComposerSubmission）、媒体 rehydrate、
   box 同步是服务端派生态，故意留本地——别「顺手」接进 diff 桥。
3. **op 应用器双端同构**：改 `CollabOpApplier.java` 的 op 语义必须同步
   `web/lib/zhiying/collab/collab-ops.ts`（反之亦然），测试两边都要补。
4. **node-create 仅限新建**、数字下标禁用、`replace-workspace` 禁入
   协作通道——协议级约束，见
   `backend/.../collab/CollabOpApplier.java` 头注释。
5. **崩溃一致性**：op 先落 op_log 再广播（CollabRoom.handleOps）；
   flush = document_json + last_applied_seq 同行原子更新。
6. **行数门禁**：组件 ≤300 行，例外走 `source-size-exceptions.json`。
   压行到牺牲可读性不如直接注册例外+记录拆分方向（本会话实践）。
