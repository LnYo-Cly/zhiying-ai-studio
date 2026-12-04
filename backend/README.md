# 知影后端

这是知影后端，目标是给 `/canvas` 的工作流提供稳定的账号、项目、资产、生成任务、Agent 和运营管理边界。当前已完成契约、校验、错误包络、Flyway/PostgreSQL 迁移、Sa-Token 登录态、项目与资产持久化、JDBC 生成任务和 Agent 会话、Provider/套餐/积分/支付表、Admin API，以及 local/S3 对象存储适配。真实 Provider 调用仍取决于隔离环境中已配置的 Provider endpoint 与凭据；默认配置不会填充这些凭据。

## 模块化单体目录

正式入口采用 `xfg-ddd-skills` 的七层 Maven 模块；业务上下文不拆成独立 Maven 工程，而是在各层按同名包组织：

```text
backend/
├── zhiying-backend-types
├── zhiying-backend-domain
├── zhiying-backend-infrastructure
├── zhiying-backend-api
├── zhiying-backend-case
├── zhiying-backend-trigger
└── zhiying-backend-app
```

依赖方向固定为 `Trigger → API → Case → Domain ← Infrastructure`，`App` 只负责启动、配置、装配和 Flyway。业务上下文为 `identity`、`studio`、`library`、`story`、`generation`、`agent`、`billing`、`operations`；`production` 在出现真实能力前不创建空代码。

新增或修改后端代码前，先读取 `~/.codex/skills/xfg-ddd-skills/SKILL.md` 和 `backend/AGENTS.md`。Domain 不得依赖框架，Case/Trigger 不得直接访问 DAO/PO，禁止新增 `persistent`、`platform`、`common` 包。Java 文件超过 500 行要登记原因，超过 600 行由架构门禁失败。

## 技术选型

| 层 | 版本/选型 | 决策依据 |
| --- | --- | --- |
| Java | 25 LTS (Temurin) | 升级至 JDK 25 LTS 并默认开启虚拟线程（`spring.threads.virtual.enabled=true`）；容器镜像采用 `eclipse-temurin:25-jre-noble`。 |
| 构建 | Maven 3.9.x | D-014 已锁定；本机实测 Maven 3.9.5，和 ai4j 的 Maven 发布方式一致。 |
| Web | Spring Boot 3.5.16 | 保持 Spring Boot 3.5.x LTS 边界（支持 JDK 25 与虚拟线程），暂不引入 Boot 4 迁移面；不把 starter 的旧构建基线误当成消费方限制。 |
| 数据库 | PostgreSQL | 角色/场景/分镜/任务有强关系，同时需要 JSONB、事务、幂等约束和后续 pgvector；不引入 MySQL 双主库。 |
| 迁移 | Flyway（由 Boot BOM 管理） | SQL 迁移进入 Git，冷启动和环境升级可重复；PostgreSQL 适配使用 `flyway-database-postgresql`。 |
| 数据访问 | MyBatis-Plus 3.5.17 | 它是 MyBatis 增强层，不隐藏 SQL；适合任务状态锁、幂等 UPSERT、PostgreSQL JSONB 和后续复杂查询。版本取当前 Maven Central 可解析的 3.5.x 发布线。 |
| 登录态 | Sa-Token 1.44.0 + Redis | 轻量登录态；`sa-token-redis-template` 传递引入 Spring Data Redis，后续业务仍可正常注入 `StringRedisTemplate` / `RedisTemplate`。 |
| 密码哈希 | Spring Security Crypto BCrypt | 只用 crypto 包，不引入完整 Spring Security / OAuth2 / JWT。 |
| 邮件 | Spring Boot Mail + QQ SMTP | 注册邮箱验证使用 HTML 邮件；SMTP 授权码只放本地 `.env` / 环境变量。 |
| AI SDK | `io.github.lnyo-cly:ai4j-spring-boot-starter` | 用户自有并持续维护的 first-party SDK；Chat/Image/RAG/Agent/Video 都经 ai4j，不在知影业务层直连 provider。 |
| HTTP/Provider | ai4j 内部实现 | 知影不再用业务层 `WebClient` 直调 Chatfire/官方模型；adapter 只翻译规范包并调用 ai4j VideoService。 |
| 观测 | Spring Boot Actuator | 提供最小健康检查和后续部署探针，不提前引入完整观测平台。 |

## starter 的 Boot 2/3 兼容事实

ai4j starter 的 POM 构建依赖仍显示 Spring Boot 2.3.12，但这只是 starter 自身的构建基线。当前本地源码同时提供：

- `src/main/resources/META-INF/spring.factories`：Boot 2 自动配置入口。
- `src/main/resources/META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`：Boot 3 自动配置入口。

因此知影后端继续采用 Spring Boot 3。最终接入时只需用用户最后本地安装的 ai4j 版本验证一次真实启动和 starter 自动配置。

## 运行

先准备 PostgreSQL（默认 `localhost:5432/zhiying`，本地默认账号密码 `postgres/postgres`）和 Redis（默认 `localhost:6379`），或复制 `.env.example` 为 `.env` 并改成本机配置。资产上传默认 `ZY_STORAGE_TYPE=local` 写入 `ZY_STORAGE_ROOT=storage`，该目录只用于本地开发运行，不提交 Git：

```powershell
cd backend
mvn -B -ntp -DskipTests install
mvn -pl zhiying-backend-app spring-boot:run
```

> 首次构建或修改 `domain / infrastructure / case / trigger` 等子模块后，先运行一次 `mvn -B -ntp -DskipTests install` 刷新本地仓库包，避免 `spring-boot:run` 加载到旧版子模块 JAR。

媒体能力（转写/音轨提取/成片合成）依赖 FFmpeg：`zhiying.film.ffmpeg-path` 默认取 PATH 里的 `ffmpeg`，缺失时相关端点回 503。Windows 本机没有 system ffmpeg 时，启动前把安装目录加进本次 PATH，例如 `$env:Path = "<ffmpeg-install-dir>\bin;$env:Path"`（以本机实际路径为准）。

健康检查：

```text
GET http://localhost:8080/actuator/health
GET http://localhost:8080/actuator/health/readiness
GET http://localhost:8080/actuator/metrics
```

G0 运维开关默认由环境变量提供，并可由 `operations_feature_flag` 表覆盖：`registration.enabled` / `auth.login.enabled` / `asset.write.enabled` / `generation.api.enabled`。应急步骤见 `backend/RUNBOOK.md`。

启用最终本地 ai4j 版本：

```powershell
mvn -Pai4j-local -Dai4j.version=<用户最终版本> test
```

CI 与正式 tag 构建会从 `LnYo-Cly/ai4j` 的 `main` 分支安装当前
`2.4.3-SNAPSHOT` 的 `ai4j` 与 `ai4j-agent` 模块；本机测试也必须先安装同一版本，不能依赖个人 Maven 缓存。

## 当前 API

- `POST /api/v1/auth/register`：创建待验证账号并发送 HTML 验证邮件。
- `POST /api/v1/auth/verify-email`：验证邮箱 token，激活账号并返回 Sa-Token access token + SaTempUtil refresh token。
- `POST /api/v1/auth/login`：邮箱密码登录。
- `POST /api/v1/auth/refresh`：用 refresh token 签发新的 access token。
- `POST /api/v1/auth/logout`：需要 `Authorization: Bearer <accessToken>`；若提交 refresh token，同时删除 refresh token。
- `GET /api/v1/auth/me`：读取当前用户。
- `GET /api/v1/projects`：列出当前用户未删除项目。
- `POST /api/v1/projects`：创建当前用户项目，后端从 Sa-Token 当前用户解析 owner，不接受客户端提交 `ownerUserId`。
- `GET /api/v1/projects/{projectId}`：读取自己的项目；非 owner 或已删除项目返回 `404 project_not_found`。
- `PATCH /api/v1/projects/{projectId}`：更新 `title` / `description` / `status`（`active` 或 `archived`）。
- `DELETE /api/v1/projects/{projectId}`：软删除项目。
- `GET /api/v1/projects/{projectId}/assets`：列出当前用户项目内未删除资产；可选 `type` / `status` 过滤。
- `POST /api/v1/projects/{projectId}/assets`：创建资产 envelope，允许类型为 `character` / `scene` / `reference_image` / `prop` / `costume` / `voice` / `audio` / `video` / `other`。
- `GET /api/v1/projects/{projectId}/assets/{assetId}`：读取自己的资产；非 owner、项目不存在或已删除资产返回 not found 风格错误。
- `PATCH /api/v1/projects/{projectId}/assets/{assetId}`：更新 `name` / `tags` / `status` / `metadata`。
- `POST /api/v1/projects/{projectId}/assets/{assetId}/files`：上传单个 multipart 文件，`kind` 支持 `original` / `preview` / `other`；文件路径由后端分配，返回 `storage://projects/{projectId}/assets/{assetId}/{kind}/{uuid.ext}`。
- `DELETE /api/v1/projects/{projectId}/assets/{assetId}`：软删除资产。
- `POST /api/v1/generation-tasks`：受 `generation.api.enabled` 控制；启用后校验 `generation-request.v1`，创建并持久化 `queued` 任务，返回 `202`。
- `GET /api/v1/generation-tasks/{taskId}`：读取 `generation-task.v1`。
- `Idempotency-Key` 若提供，必须和请求体中的 `idempotencyKey` 一致；相同项目和 key 的等价请求复用任务，不同请求返回 `409`。
- `GET /api/v1/studio/models`：读取可用模型目录。
- `/api/v1/studio/agent/sessions`：创建、列出、读取和归档当前用户的 Agent 会话；消息、ask-user 回答、运行事件和生成意图确认均在该资源下提供，Agent 会话与运行记录持久化到 PostgreSQL。
- `/api/v1/billing`：当前用户的余额、账本、套餐、下单和订单查询。
- `/api/v1/admin`：Provider、套餐、用户积分和订阅管理；服务端只允许 `admin` / `staff` 角色访问。

资产 metadata 保持 JSONB envelope，用于承载 `web/lib/zhiying/asset-model.ts` 兼容 payload；后端只校验它是 JSON object，不在表结构中复制角色卡/场景卡细字段。若 `ZY_STORAGE_ROOT` 不可写，上传返回稳定错误码 `storage_unavailable`。

## RustFS / S3 对象存储

可把资产文件切到 RustFS，但浏览器仍只请求后端，不直传 RustFS，也不接触长期 AK/SK。设置 `ZY_STORAGE_TYPE=s3` 后，后端以 path-style S3Client 连接 RustFS，并在启动时拒绝缺少 endpoint、bucket 或凭据的配置；未设置时保留 local 开发存储。启用方式：

```properties
ZY_STORAGE_TYPE=s3
ZY_STORAGE_S3_ENDPOINT=https://oss.trovebox.online
ZY_STORAGE_S3_BUCKET=zhiying-assets-dev
ZY_STORAGE_S3_REGION=us-east-1
ZY_STORAGE_S3_ACCESS_KEY=<app access key>
ZY_STORAGE_S3_SECRET_KEY=<app secret key>
ZY_STORAGE_S3_PATH_STYLE_ACCESS=true
```

后端继续返回 `storage://projects/{projectId}/assets/{assetId}/{kind}/{uuid.ext}`。RustFS 部署样例见 `deploy/rustfs/`：S3 API 域名 `oss.trovebox.online` 反代到 `127.0.0.1:9000`，Console 域名 `oss-console.trovebox.online` 反代到 `127.0.0.1:9001`；宿主机不要直接开放 `9000/9001`。单 VPS/单物理盘使用单数据目录 `/srv/rustfs/data`，不要用同一块盘伪造多个 erasure 目录。

生成任务、Agent 会话、Provider、套餐、积分、支付订单和身份/项目/资产均已使用 PostgreSQL/Flyway 持久化。Provider 配置优先从数据库解析，缺失时才回退到 YAML；实时模型调用仍必须在有隔离 Provider 凭据的环境中验证。
