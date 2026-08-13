# 交接文档：画布内容对齐 + Admin 管理台

> 交接日期：2026-08-13。分支 `feature/2026-08-12-libtv-deep-alignment`。
> 接手者无需前序对话上下文；本文 + `docs/research/canvas-admin-deep-research.md` + `harness/context/research/libtv-canvas-ui-analysis.md` 三份够用。

# 交接文档：画布内容对齐 + Admin 管理台

> 交接日期：2026-08-13。分支 `feature/2026-08-12-libtv-deep-alignment`。
> 接手者无需前序对话上下文；本文 + `docs/research/canvas-admin-deep-research.md` + `harness/context/research/libtv-canvas-ui-analysis.md` 三份够用。

## 一句话

在本分支完成了「知影 Admin 管理台」（用户/权限/模型/公告/Provider/套餐 6 个管理面，前后端 + 细粒度 RBAC）+ 画布资产库接通真实 API + 后端配置收口；**已构建/编译 + 浏览器运行时验收通过**。**新增 8 个提交（master/ccfb75a 之后）**，其中包含交接文档自身提交 + admin 布局改动（已提交）。

## Git 状态

- **分支**：`feature/2026-08-12-libtv-deep-alignment`（master 之后）
- **新增提交（8 个）**：
  1. `55fb706 docs: 画布+Admin 交接文档`
  2. `9326499 feat(admin-ui): 管理台侧边菜单+顶栏布局（shadcn）`
  3. `521e3c1 fix(backend): 补提 V26 RBAC 权限迁移脚本`
  4. `c0501af docs(research): 画布内容对齐 + Admin 重构双线调研基线`
  5. `3be88f3 feat(web): Admin 管理台前端 + 画布资产库接通真实 API`
  6. `281ef3f fix(auth): 登录响应返回真实角色（修 admin 台不可达）`
  7. `beb6bac feat(backend): Admin 管理台后端——RBAC + 用户列表 + 公告 CRUD + provider 解耦`
  8. `1561e5f chore(backend): 配置收口`
- **工作树状态**：干净（`docs/design-references/` 下的参考截图未跟踪，可选提交）。
- `harness/` 是独立 HA 仓库（主仓 .gitignore 第 64 行 `harness/`），其内的契约/研究/任务进度**不在本仓 git 里**，走 harness 自己的版本管理。

提交命令示例（若需重置）：
```bash
git reset --hard master/ccfb75a && git pull && git switch feature/2026-08-12-libtv-deep-alignment
```

## 已完成（全部 build / mvn 编译 + 浏览器运行时验收）

### Admin 管理台（本轮重点）
6 个管理面 `/admin/{users,permissions,models,announcements,providers,plans}`：
- **users**：列表 + 搜索 → 点行充值积分 / 分配套餐（`GET /admin/users?q=`）
- **permissions**：按 staff/user 角色勾选权限码（admin 通配 `*` 只读）
- **models**：列表 + 每行启停 toggle
- **announcements**：CRUD（标题/正文/动作跳转/失效时间/启停）
- providers / plans：原有

**后端**：
- **RBAC**：`V26__rbac_permissions.sql`（`sys_permission` + `sys_role_permission`，种子 admin→`*`、staff→2 read）+ `RolePermissionController`（`GET /admin/permissions`、`GET/PUT /admin/roles/{role}/permissions`）+ `StpInterfaceImpl.getPermissionList`（按角色实时读 DB）+ `RbacCaseImpl`（`*` 仅限 admin 校验）。
- **用户列表**：`UserRepository.findAll` + `IdentityAdminCase` + `GET /admin/users?q=`（内存过滤，>10k 行改 SQL ILIKE+LIMIT）。
- **公告**：`AnnouncementAdminController`（`GET/POST/DELETE /admin/announcements`，upsert，action 对约束校验）。
- **provider 解耦**：`VideoGenerationAdapter`/`ImageGenerationAdapter` 接 `ProviderResolver.resolve(providerId)`，**DB-first + env-fallback（零回归）**；仅切 baseUrl/apiKey（model 仍走 env）。
- **关键 bug 修复**：`AuthCaseImpl.toUser` 原硬编码 `List.of("USER")`、忽略 `identity_user.role` → 前端 admin 门（`Set(["admin","staff"])`）**从不放行、admin 台从未能进入**。改为返回真实 role。

**布局**：sidebar（单一导航源）+ topbar（页标题 + 用户下拉：avatar/email/role badge/返回前台/登出）+ content；移动端 shadcn `Sheet` 左抽屉。用 shadcn 组件，没手搓菜单。已作为 `9326499 feat(admin-ui)` 提交。

### 画布
- **资产库接通真实 API**：`web/lib/zhiying/library-asset-api.ts` 调 `/api/v1/projects/{id}/assets`，typed-ID 约定 `character_/scene_/ref_/frame_` + `ast_<uuid>`；runtime hook 异步拉取（空库兜底）；删了 `asset-fixtures.ts`。
- **liblib 视频节点实勘**写入 `harness/context/research/libtv-canvas-ui-analysis.md §11.21`（节点宽 **350**，修正 spec 的 240；浮动顶部工具栏 9 按钮）。
- **画布 FE 已成熟**：节点卡（外置标题/⊕端口/状态badge）、全模态 Composer（文/图/视/听）、端口、自动保存、Agent 操作预览协议都已实现（前序 session 做的）。"补全画布内容"主要是打磨 + 后端依赖，不是缺骨架。

### 配置
删 `application-dev/prod/test.yml`（从不加载的 MySQL 脚手架）；`backend/.env.example` 补全所有 key；`docker-compose.yml` 对齐（postgres/postgres + redis）；`application.yml` 加真相源注释。

## 运行环境

### 后端（:8080，当前正在运行）
- 依赖：PostgreSQL（本地服务 postgres/postgres，库名 `zhiying`）、Redis（localhost:6379）。`docker-compose.yml` 已对齐；**注意**本机若已有系统级 PG 占 5432 会端口冲突，二选一。
- 配置：`backend/.env`（**gitignored，含 RustFS/generation/邮件/支付密钥，勿提交勿外传**）。`application.yml`=默认值，`.env`=运行时覆盖。存储用 **RustFS（S3 兼容）**。
- 起：`cd backend && mvn -DskipTests install && mvn -pl zhiying-backend-app spring-boot:run`。Flyway 启动自动跑迁移（**V26 已应用到本地 DB**）。
- 健康：`GET http://localhost:8080/actuator/health/readiness` → `UP` 即可用（`/health` 整体可能 DOWN，是某非探针指标，不阻塞）。

### 前端（:3000）
- `npm run dev --prefix web`。admin 页在 `/admin`（需 admin/staff 登录）。
- **回归门**：`npm run build --prefix web`（= tsc + ESLint + `check-source-size.mjs`，硬门）。

### 登录验收（admin 页需 admin 角色）
- 注册走 SMTP 验证邮件（`.env` 已配 QQ 邮箱），交互式。
- **快速验收绕过**：重置一个 smoke 账号——选 `identity_user`（如 `smoke-xxx@example.test`）→ python bcrypt 生成 `$2a$10$` 哈希写 `identity_user_credential.password_hash` + `identity_user.role='admin'` → 前端登录 → **验收完还原**（随机密码 + role='user'）。psql 在 `D:/Develop/DevelopEnv/PostgreSQL/15/bin/psql.exe`，postgres/postgres。
- 用户真实 admin 账号：`2879564575@qq.com`（已授 admin）。
- 注意：bcrypt 哈希含 `$`，别用 shell 直拼 SQL；用 python 写 `.sql` 文件再 `psql -f`（参考本仓验收实践）。

## 关键约束（勿违）

1. **模型中立**：核心流程不绑单一 provider；v1 仅 Seedance(chatfire)+Kling 两适配器为验证目标（**当前 Kling 零实现**，仅 Seedance 经 chatfire 可用）。
2. **workflow JSON 契约冻结**：workflow+worldbook 单 JSONB 原样存；**禁**加后端节点列、禁引 reactflow/xyflow/flowgram/d3、禁擅改 `WORKFLOW_SCHEMA_VERSION`。
3. **不建 production 域**（timeline/mix/edit/export）——架构 §6 明列非目标。
4. **前端硬规则**：组件/Hook ≤300 行、页面/lib ≤500、测试 ≤800；无 `xyq` 前缀、无 `home/Home` 前缀（用 portal/admin/workspace 领域名）。
5. **harness/ 是独立 HA 仓库**（gitignored）——契约/研究/任务进度走 harness/，不在主仓 git。
6. **shadcn 是 Base UI 变体**（非 Radix）——用 `render={<Element/>}` 而非 `asChild`（见 `web/components/ui/sheet.tsx:65`）。
7. **资产库 typed-ID 约定**：前端 `character_/scene_/ref_/frame_` + 后端 `ast_<uuid>`；映射在 `library-asset-api.ts`。
8. **provider 解耦语义**：admin **改** provider 立即生效（实时读 DB）；admin **禁用** provider → 回退 env（**不是真关停**，因 env 还在）。要"禁用=关停"需 resolver 区分「无行」与「有行但禁用」。

## 代码地图

| 关注 | 路径 |
|---|---|
| Admin 前端 | `web/app/admin/{layout,users,permissions,models,announcements,providers,plans}/` |
| Admin API client | `web/lib/zhiying/admin/client.ts` |
| Admin 后端 controller | `backend/.../trigger/http/{billing/AdminController, identity/RolePermissionController, portal/AnnouncementAdminController}.java` |
| RBAC / 用户用例 | `backend/.../cases/identity/{IRbacCase,RbacCaseImpl,IIdentityAdminCase,IdentityAdminCaseImpl}.java` |
| 画布运行时 | `web/components/create/hooks/use-canvas-workspace-runtime.ts` |
| 画布资产 API | `web/lib/zhiying/library-asset-api.ts` |
| 画布节点规范 | `harness/tasks/task_01KYW2ES3JB7NNRGSYYBQMBY1G-ui-libtv/task_plan.md`（A–J 模块 + C0→T8）|
| liblib 实勘 | `harness/context/research/libtv-canvas-ui-analysis.md`（§1–§11.21）|
| 调研基线 | `docs/research/canvas-admin-deep-research.md` |
| 契约 | `harness/standards/contracts/`（7 个，README 已补全）|
| Flyway | `backend/.../db/migration/V1..V26` |

## HA 任务结构

- 里程碑 `task_01KZWGKBEB65RNN7E9C83Y2TN9`（画布内容对齐 + Admin 重构）
- 子任务：RBAC `task_01KZWGRXV8MBFB1ER047QQ1CBG`、资产库接通 `task_01KZWH3ZF6GKE2T36D6T8V2Q9D`
- canvas 设计规范 `task_01KYW2ES3JB7NNRGSYYBQMBY1G`（已落定 A–J 模块 + C0→T8 子任务链）
- DOM/CSS 实勘任务 `task_01KYXVWX7GFNMHXZMNMJDPXH8Q`
- 操作：`ha task list --json` 看全貌；`ha task progress append <id> --text "..."` 记进度（Windows 先设 `HARNESS_ACTOR=agent:codex`、`HARNESS_GIT_AUTHOR_NAME=LnYo-Cly`、`HARNESS_GIT_AUTHOR_EMAIL=lnyocly@gmail.com`）。

## 后续工作（next steps）

### Admin
1. provider 解耦两处可选优化：①模型也走 DB（`ResolvedProvider` 加 model 字段）；②禁用=真关停（见约束 8）。
2. 移动端 Sheet 抽屉已接好（汉堡按钮实测存在），桌面端深度验收过；可切手机宽度再开一次抽屉确认。
3. 用户列表搜索可扩 display_name（当前只搜 email/id）。

### 画布
1. **资产库已接真实 API 但当前为空**（无真实资产）——下一步需要资产创建/上传流（前端 + 已就绪的后端 `library_asset` CRUD）。左栏资产 tab 目前只渲染 referenceImages；`createNodeFromAsset`（`use-workspace-actions.ts:113`）只处理 referenceImages，characters/scenes 的渲染 + 创建路径是待办。
2. **节点 UI 打磨**：按设计规范（`task_01KYW2ES…`）执行 `C0`(in_review)→`T1`→…→`T8`。**注意节点宽取 350**（liblib 实测），非 spec 写的 240。
3. `shot`/`smart-clip`/`frame-analysis` 三种节点是桩（disabled「即将就绪」），等 M1/G2 生成后端。

### 文档
- `contracts/README.md` 已补全 7 契约；架构文档「V1–V12 冻结」表述过期（实际 V26），可顺手更新 `harness/context/architecture/zhiying-architecture.md §1.1/§5`。

## 验证命令速查

```bash
npm run build --prefix web                          # 前端门（tsc+lint+source-size）
mvn -DskipTests -q install -f backend/pom.xml       # 后端编译+装
mvn -pl zhiying-backend-trigger -am -DskipTests -q compile   # 仅编译验证
mvn test -f backend/pom.xml                          # 后端测试（部分需 DB）
ha check --json && ha task list --json              # HA 检查 + 任务
```

## 接手 3 步快速上手
1. `git pull` + 确认在 `feature/2026-08-12-libtv-deep-alignment`（工作树已干净）。
2. 起后端（`cd backend && mvn -DskipTests install && mvn -pl zhiying-backend-app spring-boot:run`）+ 前端（`npm run dev --prefix web`）。
3. 浏览器开 `http://localhost:3000/admin`，重置一个 smoke 账号为 admin 登录（见「登录验收」），逐页点一遍确认。
