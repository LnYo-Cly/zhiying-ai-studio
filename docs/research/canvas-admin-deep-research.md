# 画布内容对齐 + Admin 管理台重构 — 深度调研基线

> 2026-08-13。5 路并行子智能体（~50 万 token / 184 工具调用）+ chrome-devtools 实勘 liblib.tv 画布 + 现有 HA 计划与契约通读。本文是两条工作线的**执行基线**，冷启动 agent 读此即可对齐。

## 方法

- 方法论：`/clone-website`（像素级克隆管线）+ `/oil-frontend`（防模板化、业务对象优先）。
- 5 agent：画布前端 / 画布数据&Agent / 后端 Admin&RBAC / Admin 前端 / 契约&领域。
- 浏览器实勘：liblib.tv 画布用 **React Flow + Mantine**；视频节点工具栏实测 = `剪辑/重拍/裁剪/高清/逐帧拉片/智能续写/智能去字幕/音频分离/画面`（印证设计规范 Module B2）。**知影刻意不用 React Flow**（自研绝对定位 transform + SVG 贝塞尔边 + 端口 hit-area）。

## 画布现状：成熟，基本对齐 LibTV §11

已实现并对真实 API：三栏壳、缩放、选中、连线、节点详情抽屉、故事板泳道、世界书视图、Agent 操作预览协议（applyAgentPreview/undoAgentOperation、确认门）、本地+远端自动保存（localStorage 180ms + `PUT /api/v1/projects/:id/workspace` 450ms、单调 revision 乐观锁、409 冲突解决、2MiB 上限）。

### 缺口

1. **(blocker) 左栏「资产」tab 写死 fixture**：`web/components/create/hooks/use-canvas-workspace-runtime.ts:20` `useState<AssetLibrary>(m1SeedAssetLibrary)` 无 setter；只渲染 `referenceImages`（`workflow-sidebar.tsx:30`），没用模型已有的 `characters`/`scenes`/`storyboardShots`。后端 `library_asset` + 7 CRUD + HMAC 投递早已就绪；卡前端 ID 迁移 `character_xxx`↔`ast_<uuid>`。【用户决定本轮接通】
2. **(high) 三种节点是桩**：`shot`/`smart-clip`/`frame-analysis` → `node-placeholder-panel.tsx` disabled「即将就绪」，等 M1/G2 生成后端。
3. **(medium) shadcn/ui 零复用**：装了 9 个组件（badge/button/card/dialog/input/scroll-area/separator/skeleton/tabs），全仓仅 2 文件用到；画布全手搓 tabs/scroll/input/drawer。
4. **(medium) `canvas-workspace-view.tsx` 293 行** `Record<string,any>` 透传 ~70 字段，逼近 300 上限，类型安全洞。
5. **(low)** `character`/`scene` 节点有完整面板但不在 add-menu（刻意：作为资产）。

### 后端契约（冻结）

- workspace-document.v1：workflow+worldbook 单 JSONB 原样存，后端不分解节点。
- **禁**：加后端节点/角色/场景列；引 reactflow/xyflow/flowgram/d3；擅改 `WORKFLOW_SCHEMA_VERSION`。
- 领域类型：`web/lib/zhiying/workflow-types.ts`（WorkflowNode 13 kinds、NodeContent union）、`asset-model.ts`、`worldbook-model.ts`。

## Admin 现状：比空模板成熟，缺口明确

- **外壳合格**：`web/app/admin/layout.tsx`（持久侧栏 + 移动导航 + admin/staff 角色门）。4 页：概览/用户/提供商/套餐。
- providers 全 CRUD；plans 仅 list/create/edit（无 delete、后端无 DELETE）；users 仅按**精确 userId** 查详情 + 授 credits + 分配套餐（**无列表/搜索**）。
- **后端 `AdminController` `/api/v1/admin/*` 已建**：providers GET/POST/DELETE；models + routes + capabilities；plans；users/{id}/credits+grant；users/{id}/subscription；skills CRUD。
- Provider schema（V17，比 m1 契约扁平 `ai_provider` 更丰富）：`ai_platform → ai_provider_instance → ai_provider_credential(purpose text/image/video/audio/general, secret_ciphertext) → ai_model_route → ai_model_capability → ai_model_pricing`。V10 加 credit_cost/min_model_tier，4 套餐。

### RBAC（刻意做薄 → 用户决定升级为细粒度）

- 现状：`identity_user.role varchar(32)` 单列三值 `user/staff/admin`；Sa-Token `StpInterfaceImpl.getRoleList` 每请求实时读 DB；**无角色/权限表**。
- 授 admin（薄模型下）：`UPDATE identity_user SET role='admin' WHERE email='2879564575@qq.com'`（先验存在）。
- 升级细粒度需新建：`role` / `permission` / `role_permission` / `user_role`（或多角色）；Sa-Token 改为 `@SaCheckPermission` 权限校验；Admin 角色/权限管理页。

### 缺口（vs 用户要求：用户/权限/公告/可用模型/模型提供商）

- 用户列表/搜索页（FE；可能需 BE list endpoint）。
- 权限管理页（FE + 新 BE）。
- 公告管理（FE + BE；后端是否存在待查 V23 `portal_content_and_publications`）。
- 可用模型管理页（FE；endpoint 已在）。

## ⚠️ 契约风险：provider 解耦（必须先知晓）

- `VideoGenerationAdapter` / `ImageGenerationAdapter` **绕过 DB provider 注册表**，直接 `@Value` 读 YAML/env（`ZY_GEN_CHATFIRE_*`/`ZY_GEN_IMAGE_*`），从不调 `ProviderService`/`ProviderResolver`。→ **Admin 改 provider 不影响实际生成**，直到适配器接到 `ProviderResolver`（Composer 文本 `SpecAiTextGenerationAdapter` 已有此模式可复用）。m1-interface-contract §Provider Mapping 明定 DB-first。
- `ImageGenerationAdapter` 用裸 `java.net.http.HttpClient` 而非 ai4j（违反集成文档 + composer §6「不得实现第二个裸 HTTP 客户端」先例）。
- **Kling 适配器零实现**；仅 Seedance 经 chatfire 可用。v1 中立性目标 Seedance+Kling，但仅 Seedance 可练。

## 其它约束

- 架构文档「V1–V12 冻结」过期（现 **V25**）；`contracts/README.md` 只索引 3/7 契约（缺 composer/agent/portal/skill）。
- 不建 `production` 域（timeline/mix/edit/export）代码/表——架构 §6 明列非目标；worldbook RAG、一致性评分、auto re-roll 同为非目标。
- 前端硬规则：组件/Hook 300 行、页面/lib 500 行、测试 800 行；无 `xyq` 前缀、无 `home/Home` 前缀（用 portal/admin/workspace 领域名）；lint + `check-source-size.mjs` 硬门；停止点 = `npm run check:ci` 全绿（派生自 `tools/gate-manifest.json`）。

## 执行计划（双线并行，HA 管理）

### 画布线（纯前端，契约冻结）
1. 收口 DOM/CSS 实勘证据（任务 `01KYXVWX7GFNMHXZMNMJDPXH8Q`）：五档缩放 + 节点/Composer 测量 → `harness/context/research/libtv-canvas-ui-analysis.md`。
2. **资产库接通真实 API**（本轮新增；解 blocker + `character_xxx`↔`ast_<uuid>` 迁移）。
3. 执行规范子任务链 `C0`(in_review) → `T1` 节点卡片 → `T2` Composer 框架 → `T3/T4/T5` 并行(图/音/视) → `T6` 视频工具栏 → `T7` 端口⊕ → `T8` 菜单+撤销重做。
4. 顺手：画布 shadcn 复用 + `canvas-workspace-view` 类型化拆分。

### Admin 线（前端为主 + 新后端）
1. 授 admin 给 `2879564575@qq.com`（快、可先做）。
2. **细粒度 RBAC 后端**：role/permission 表（Flyway）+ Sa-Token 改造 + Admin endpoint。
3. Admin FE：用户列表/搜索、权限管理、公告管理、可用模型管理；按 oil-frontend 重构现有页。
4. provider 适配器解耦（后端，单列；让 Admin provider 编辑真正生效）。
5. 文档：`contracts/README` 补全 7 契约；架构 §1.1/§5 冻结边界更新到 V25。

## 关键文件

| 关注点 | 路径 |
| --- | --- |
| 画布运行时 | `web/components/create/hooks/{use-canvas-workspace-runtime,use-workspace-persistence,use-agent-preview}.ts` |
| 画布视图 | `web/components/create/canvas/{canvas-workspace-view,workflow-sidebar,canvas-header,storyboard-view,workflow-node-menu}.tsx` |
| 节点面板 | `web/components/canvas/panels/*`、`web/components/canvas/node-detail-drawer.tsx` |
| 领域类型 | `web/lib/zhiying/{workflow-types,asset-model,worldbook-model,project-workspace-api}.ts` |
| Admin FE | `web/app/admin/**`、`web/lib/zhiying/admin/**` |
| 后端 Admin | `backend/zhiying-backend-trigger/.../http/billing/AdminController.java` |
| 后端生成 | `backend/zhiying-backend-infrastructure/.../generation/gateway/{VideoGenerationAdapter,ImageGenerationAdapter}.java` |
| 契约 | `harness/standards/contracts/{g0-backend-foundation,m1-data,m1-interface,composer-generation-v1,studio-agent-api-v1,agent-skill-catalog-v1,home-experience-v1}.md` |
| Flyway | `backend/zhiying-backend-app/src/main/resources/db/migration/V1..V25` |
