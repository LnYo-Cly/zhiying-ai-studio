# 资产库（角色/场景）后端就绪度 — 调研结论

> 调研时间：2026-08-12。触发：liblib.tv 深度对齐工作中评估"把 character/scene 从画布节点拆成独立后端资产实体"的代价。
> **结论：不需要做后端拆分——G0 已经做完了。**

## 一句话

后端 `library_asset` 已是独立资产实体（type 含 `character`/`scene`），CRUD/文件版本/HMAC 投递/审计/特性开关全套就绪；**缺的只是前端接通**。G0 契约明文禁止再做 typed character/scene 表。

## 后端现状（已就绪，勿重复建设）

| 能力 | 位置 |
| --- | --- |
| 资产表（type 含 character/scene/reference_image/prop/costume/voice/audio/video/other，软删除，metadata+tags JSONB） | `backend/.../db/migration/V5__create_assets.sql:1-20` |
| 不可变文件版本表（kind/checksum/size） | `V5__create_assets.sql:30-44` |
| 7 个 REST endpoint（list 可按 type 过滤 / create / get / patch / upload files / signed content / delete） | `backend/.../trigger/http/library/AssetController.java:24-102` |
| HMAC 短时签名投递（TTL 300s） | `backend/.../cases/library/AssetCaseImpl.java:281-290`、`:40` |
| 写入门禁（特性开关 `asset_write_enabled`）+ 审计 | `AssetCaseImpl.java:234-239` |
| 契约定义 | `harness/standards/contracts/g0-backend-foundation-contract.md:179-220` |

## 工作流持久化（相关背景）

- `studio_project_workspace`：**整文档 JSONB 一列** + 单行 `revision` 乐观锁，不拆 nodes/edges 表。
  `backend/.../db/migration/V12__create_project_workspaces.sql:1-7`
- envelope = `{schemaVersion, workflow, worldbook}`，上限 2 MiB（超限 `413 workspace_too_large`），冲突 `409 workspace_conflict`。
  `backend/.../cases/studio/ProjectWorkspaceCaseImpl.java:23-24, :79-82, :99-129`
- 端点仅 GET / PUT：`/api/v1/projects/{projectId}/workspace`
- **含义**：character/scene 作为 workflow 节点内容是**原样存在 JSON 里、后端不解构**。所以"故事板视图""角色库面板"这类前端投影**天然不需要后端改动**。

## 硬约束（stop condition，勿违）

> `harness/standards/contracts/g0-backend-foundation-contract.md:32-33`、`:355`
> 后端只持久化 envelope，**不复制 canonical TS 模型的角色卡/场景卡细字段**；
> "Asset schema begins duplicating the canonical frontend model" 是明确的 stop condition。

任何"给 character/scene 建 typed 表/typed 列"的方案 = 违约 + 反方向过度设计。

## 真正剩余的活（建议推迟到 M2/M3）

前端把 `AssetLibrary` 从 fixture 切到已存在的资产 API：
1. 删 fixture：`web/components/create/hooks/use-canvas-workspace-runtime.ts:20`（`useState(m1SeedAssetLibrary)`）、`web/lib/zhiying/asset-fixtures.ts`
2. 新增 `web/lib/zhiying/project-asset-api.ts`（仿 `project-workspace-api.ts:27-56`）
3. **最大工作量 = ID 体系迁移**：前端 `character_${string}` / `scene_${string}`（`web/lib/zhiying/asset-model.ts:4`）↔ 后端 `ast_<uuid>`（`AssetCaseImpl.java:98`）。牵连 workflow 节点引用、`StoryboardShot.characterIds/sceneId`（`asset-model.ts:95-96`）。
4. 资产行**无乐观锁**（只有 workspace 有 revision）——并发编辑同一 character 需补，或只在 workspace 内做引用快照。

**数据迁移风险：零**（G0 无生产数据，当前是 fixture）。这是可以安全推迟的理由。

## 本地起后端（做全栈验收时）

1. `cd backend && docker compose up -d postgres`（PostgreSQL 17，`zhiying/zhiying/zhiying_dev`:5432）
2. **Redis 需自备**——`backend/docker-compose.yml` 未包含，但 Sa-Token 会话依赖它
3. `.env.example` → `.env`，填 `SPRING_MAIL_USERNAME/PASSWORD`（QQ 邮箱授权码）
4. `mvn -pl zhiying-backend-app spring-boot:run`
5. `GET http://localhost:8080/actuator/health`

**阻塞**：
- 注册要发验证邮件 → **没 SMTP 就拿不到账号**；无 seed/smoke SQL，无 dev 跳过后门（`AuthCaseImpl` 全路径确认）。需手工插 `identity_user` + credential（BCrypt）。
- `application-dev.yml` 是脚手架残留 MySQL 配置，**勿用**；真配置在 `application.yml`。
- AI provider key 在 G0 不需要（`generation.api.enabled=false`）。

**画布纯视觉验收不需要后端**（资产走 fixture，持久化有本地兜底），但仍需登录态。
