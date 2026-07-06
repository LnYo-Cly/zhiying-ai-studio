# Visual Map / 可视化图谱

Visual Map Contract: v1.0

## 图表索引（Map Index）

| ID | Type | Purpose | Required For Understanding | Source Evidence | Promotion Candidate |
| --- | --- | --- | --- | --- | --- |
| MAP-01 | phase | 展示本轮视觉对齐阶段和 gate | yes | `task_plan.md` | no |

## 阶段关系图（Phase Graph）

```mermaid
flowchart LR
  INIT01["INIT-01 竞品取证\nkind=init"] --> EXEC01["EXEC-01 /create 视觉对齐\nkind=execution"]
  EXEC01 --> GATE01["GATE-01 构建与截图\nkind=gate"]
```

## 阶段表（Phase Table，表头供 checker 解析）

| Phase ID | Kind | Depends On | State | Completion | Output | Required Evidence | Exit Command | Actor | Evidence Status | Blocking Risk | Owner / Handoff |
| --- | --- | --- | --- | ---: | --- | --- | --- | --- | --- | --- | --- |
| INIT-01 | init | none | done | 100 | 小云雀真实画布和 liblib 登录状态已确认 | Chrome screenshot / DOM text | n/a | agent | present | liblib canvas needs login | coordinator |
| EXEC-01 | execution | INIT-01 | done | 100 | `/create` 已对齐浅灰画布、小节点、prompt 抽屉和菜单 | git diff | n/a | agent | present | none | coordinator |
| GATE-01 | gate | EXEC-01 | done | 100 | build 通过并产出截图 | `npm run build --prefix web`; `.codex-artifacts/create-xyq-aligned.png` | n/a | agent | present | none | coordinator |

允许的 `State`：`planned`, `in_progress`, `review`, `blocked`, `done`, `skipped`。

允许的 `Evidence Status`：`missing`, `partial`, `present`, `waived`。

允许的 `Kind`：`init`, `execution`, `gate`。

允许的 `Actor`：`agent`, `human`, `coordinator`。

`Completion` 使用 `0..100` 的整数；`done` 应为 `100`，`planned` 应为 `0`，`skipped` 不计入 dashboard 总完成度。

## 支持性图表（Supporting Maps）

- `/create` 主画布：浅灰背景 + 极淡网格/光晕。
- 顶部左侧：返回、项目名、画布切换、保存态，白色悬浮胶囊。
- 顶部右侧：风格库、比例、credits、会员，白色悬浮胶囊。
- 画布节点：小尺寸白卡、缩略图为主、轻阴影、左右端口。
- 选中状态：节点细边框 + 相关连线紫色虚线高亮。
- 参数区：中部白色大圆角 prompt 抽屉，顶部参考图缩略图、正文、底部模型/比例/时长/参考/运镜/生成按钮。
- 节点菜单：双击空白画布打开白色搜索菜单。
