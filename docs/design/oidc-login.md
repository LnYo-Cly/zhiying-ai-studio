# 标准 OIDC 登录设计

> 状态：设计已裁决（2026-11-16，owner 采纳 §9 全部推荐项）。
> 读者：负责拆实现 PR 的工程师，以及逐条裁决 §9 未决点的 owner。
> 范围：路线 Y6（矩阵 G12）——以标准 OIDC（Authorization Code + PKCE）接入企业身份提供方，作为密码登录之外的第二条登录入口。
> 不在本文：SAML、SCIM 目录同步、社交登录（GitHub/Google 等公开 IdP 的个人账号场景）、用户侧 MCP 凭据（Y5）、团队/租户实体本身（另立任务）。
> 硬约束：模型中立、厂商中立（不写死任何 IdP，不自造协议方言）；仓库将来公开，不出现私有主机、密钥或真实 client_id；面向企业团队，多租户与角色边界必须显式；认证面需人类评审，本文不含实现代码。

本文的仓库引用都在写作时用 `grep -n` / `Select-String` 对照工作树核对过；核对输出和路径存在性检查见 `closeout.md`。上游影策只读副本的引用另标「上游」，未能读取的对象在 §2.1 明说。

---

## 0. 结论速览

| 主题 | 结论 | 落地包 |
|---|---|---|
| 协议 | Authorization Code + PKCE（S256，无条件启用）；`state`/`nonce` 一次性；回调由后端处理，成功直接 302 回站内 `returnTo`，不在 URL 里放任何 token | PR1 |
| 会话 | **不把 IdP 的 token 当知影会话**：验完 ID Token 后立刻签发与密码登录完全相同的一套 Sa-Token 会话（同一个 `zhiying_rt` / `zhiying_u` cookie，同一套 TTL） | PR1 |
| 身份键 | 外部身份以 `(issuer, sub)` 唯一；`issuer` 只来自本库配置，绝不来自请求 | PR1 |
| 首次登录 | 默认**只允许关联已有账号**；自动建号是提供方级开关，默认关 | PR2 |
| 邮箱合并 | 默认不合并；提供方显式设 `email_link_mode=auto` 且 `email_verified=true` 才按已注册邮箱合并，且目标账号不得已有别家 issuer 的外部身份 | PR2 |
| 无密码用户 | 不需要改表：无 `identity_user_credential` 行即"没有密码"，现有登录已在 `credential == null` 时拒绝；但找回密码必须从 update 改为 upsert | PR2 |
| 提供方配置 | 新表 `identity_oidc_provider`；`client_secret` 复用现有 `ProviderSecretCipher`（AES/GCM + 同一个 master key），不引第二套加密、不加第二个密钥 | PR1 |
| 强制 SSO | 按邮箱域禁用密码登录，不做全局开关；保存前必须通过"不会把管理员锁死"的检查 | PR2（随 PR1 的表一起做） |
| 验签 | discovery 取 `jwks_uri`，JWKS 进程内缓存 10 分钟；只接受非对称算法；时钟偏差 120 秒 | PR1 |
| 出站安全 | discovery / JWKS / token / userinfo 每次 fetch 前都过一遍 `SafeUrlDownloader.isBlockedAddress`，且不跟随重定向 | PR1 |
| 登出 | v1 只做本地登出（清 cookie + 撤销 rt + `StpUtil.logout`）；RP-initiated logout 不做 | PR1 |
| 日志 | token 永不落日志；回调的 `code`/`state` 必须从请求日志脱敏里补上（现有脱敏正则不含这两个键） | PR1 |

一句话：**OIDC 只是"另一种证明你是谁的入口"，证明完立刻换成知影自己的会话；账号关联默认最保守，放宽必须由知影管理员显式打开。**

---

## 1. 现状核对（代码证据）

### 1.1 认证端点与流程

`AuthController`（`backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/http/identity/AuthController.java`）挂在 `/api/v1/auth` 下（`:23-25`），端点与语义：

| 端点 | 位置 | 行为 |
|---|---|---|
| `POST /register` | `:52-56` | 202；`AuthCaseImpl.register` 写入 `identity_user`（status=`pending_email`）与 `identity_user_credential`，再落一条邮箱验证 token 并发信（`AuthCaseImpl.java:135-176`，用户行 `:148-156`，凭证行 `:159`，验证行 `:161-170`）。重复邮箱返回 409 `auth_email_taken`（`:143-145`、`:172-174`）。注册受 `registration.enabled` 开关控制（`:136-139`）。 |
| `POST /verify-email` | `:71-77` | 校验一次性 token、把 `status` 置 `active`、**顺手建立登录态**（返回完整会话并下发 cookie），见 `AuthCaseImpl.java:179-200`（`:189-192` 置 active，`:195-197` 顺带开通信贷账户 `creditService.onboardNewUser`，`:199` 返回会话）。 |
| `POST /login` | `:79-85` | 邮箱+密码；`AuthCaseImpl.java:202-223`：`auth.login.enabled` 关闭时 423（`:203-206`）；`credential == null` 或密码不匹配统一 401 `auth_invalid_credentials`（`:207-212`）；`pending_email` 403（`:213-216`）；非 `active` 403（`:217-220`）。 |
| `POST /refresh` | `:87-108` | 只认 cookie（body 兼容），先 `checkOrigin`（`:93`、实现 `:147-154`）；失败时清两个 cookie（`:103-107`）。 |
| `POST /logout` | `:110-124` | 204 幂等；`finally` 里无条件清 cookie（`:119-123`）。 |
| `GET /me` | `:126-129` | 当前用户；只返回 `userId/email/displayName/roles`（`AuthCaseImpl.java:276-280`）。 |
| `POST /forgot-password` | `:58-63` | 202 恒定形状，命中才发信（`AuthCaseImpl.java:94-114`）。 |
| `POST /reset-password` | `:65-69` | token 一次性；**只做 `updatePasswordHash`，行不存在直接 404**（`AuthCaseImpl.java:125-128`）。 |

鉴权拦截由 `SaTokenSecurityConfig` 统一装配：`/api/v1/**` 全量 `StpUtil.checkLogin()`（`SaTokenSecurityConfig.java:15-26`），`/api/v1/admin/**` 额外要求 `admin`/`staff` 角色（`:24`），匿名白名单里已经包含 `register`/`verify-email`/`login`/`forgot-password`/`reset-password`/`refresh`/`logout`（`:27-35`）。**新增的 OIDC 匿名端点必须并进这份白名单**，否则会被 `checkLogin` 拦掉——这是本设计最容易漏的一处接线（§8 PR1 验收里点名）。

### 1.2 token 的形态与存放

- **access token**：Sa-Token 的不透明随机串，`token-style: random-64`（`backend/zhiying-backend-app/src/main/resources/application.yml:71`），不是 JWT，没有内嵌 claim。由 `SessionTokenPortAdapter.create` 里 `StpUtil.login(userId)` 生成并返回（`SessionTokenPortAdapter.java:16-20`）。
- **refresh token**：`SaTempUtil.createToken(userId, refreshTimeoutSeconds)`（同文件 `:18`），同样是随机不透明串；`refresh` 时**先消费旧串再签发新会话**（`:21-30`），旧串重放会拿不到 userId 直接 401。
- **传输方式**：`Authorization: Bearer <access>`（`application.yml:65-66`）。前端把 access token **只放模块内存**，刷新页面即丢（`web/lib/auth/auth-client.ts:54-55`），用户档案放 `sessionStorage`（键 `zhiying.user.v1`，`:46`、`:307-313`）。
- **cookie**：两个，都由 `AuthController` 下发。
  - `zhiying_rt`（`AuthController.java:27`）：存 refresh token，`HttpOnly` + `SameSite=Lax` + `Path=/` + `Secure=${zhiying.auth.cookie.secure}`，`Max-Age = refreshExpiresInSeconds`（构建器 `:207-213`，写入 `:173-175`）。注释说明了 `Path` 必须是 `/`，因为浏览器请求走 `/api/backend` 代理前缀（`:31-33`）。
  - `zhiying_u`（`:30`）：用户快照 JSON（`userId/email/displayName/roles`，URL 编码），同样 `HttpOnly`+`Lax`+`Path=/`+`Max-Age=refresh`（`:181-195`），**仅用于 Next 服务端组件 SSR 首帧**，前端不读它。
- **会话恢复**：页面加载时前端用 `zhiying_rt` 静默 `POST /auth/refresh`（`auth-client.ts:90-108`），access 只活在内存。所以"是否需要登录"在服务端只看 `zhiying_rt` 是否存在（`web/app/canvas/page.tsx:27-33`、`web/app/settings/page.tsx:9-12`、`web/app/admin/layout.tsx:12`）。
- **代理与 cookie 转发**：浏览器侧所有请求走 `/api/backend/*`（`auth-client.ts:219`、`:297`），由 `web/app/api/backend/[...path]/route.ts` 转发；它显式补 `x-forwarded-host`/`x-forwarded-proto`（`:33-40`），并**逐个转发 `Set-Cookie`**（`:51-56`、`:74-75`）——这两点对 OIDC 回调同样必要。

### 1.3 会话有效期

| 项 | 值 | 位置 |
|---|---|---|
| access token 有效期 | 900 秒（`ZY_AUTH_ACCESS_TIMEOUT_SECONDS`） | `application.yml:67` |
| access 活动超时 | `-1`（不因闲置提前失效） | `application.yml:68` |
| 多端/多会话 | `is-concurrent: true`、`is-share: false`（每次登录一个新 token） | `application.yml:69-70` |
| refresh 有效期 | 604800 秒 = 7 天（`ZY_AUTH_REFRESH_TIMEOUT_SECONDS`） | `application.yml:76`；`SessionTokenPortAdapter.java:13`（默认值同） |
| `zhiying_rt`/`zhiying_u` cookie | `Max-Age` = refresh 有效期 = 7 天 | `AuthController.java:174`、`:190` |
| 邮箱验证链接 | 1800 秒 | `application.yml:82` |
| 密码重置链接 | 1800 秒 | `application.yml:84` |
| Sa-Token 日志 | `is-log: false` | `application.yml:72` |

注意这是**滑动**的：每次 refresh 都会新签一个 7 天的 rt（`SessionTokenPortAdapter.java:29` 回到 `create`），所以只要 7 天内有活动，会话就能一直延续。

### 1.4 `identity_user` 与密码字段

`identity_user` 由 V2 建（`V2__create_identity.sql:1-10`，原名 `zy_users`，V16 rename，`V16__rename_tables_by_domain.sql:4`）：

| 列 | 类型/约束 | 位置 |
|---|---|---|
| `id` | `varchar(40) primary key`，形如 `usr_<uuid>` | `V2:2`；`AuthCaseImpl.java:149` |
| `email` | `varchar(320) not null`（保留用户输入的原始大小写） | `V2:3` |
| `email_normalized` | `varchar(320) not null unique` | `V2:4` |
| `display_name` | `varchar(80) not null` | `V2:5` |
| `status` | 默认 `active`，check 允许 `pending_email`/`active`/`disabled` | `V2:6`、`V2:9`，V3 扩枚举 `V3__add_email_verification.sql:1-5` |
| `role` | `varchar(32) not null default 'user'`，check 允许 `user`/`staff`/`admin` | V10 追加，`V10__provider_credits_admin.sql:7-8` |
| `created_at`/`updated_at` | `timestamptz not null` | `V2:7-8` |

`email_normalized` 的唯一约束是账号唯一性的唯一权威；归一化只有"trim + 转小写"（`AuthCaseImpl.java:282-284`）。**没有邮箱大小写保留语义、没有软删除、没有 `email_verified` 列**——"已验证"用 `status` 状态机表达。

密码在单独一张表：`identity_user_credential(user_id primary key references identity_user(id) on delete cascade, password_hash varchar(255) not null, password_updated_at timestamptz not null)`（`V2:12-16`）。哈希是 BCrypt（`PasswordConfig.java:12-13`，经 `PasswordHasherAdapter.java:16-23` 适配）。

**密码字段可否为空**：单行内不可为空（`V2:14` 的 `not null`），但**"用户有没有密码"取决于有没有这一行**——`UserCredentialRepository` 的 `findByUserId` 返回可空（`UserCredentialRepository.java:6`），`AuthCaseImpl.login` 已经把 `credential == null` 当成"凭证不匹配"处理（`:208-212`）。也就是说"无密码用户"今天在数据模型上已经成立，只是没有任何路径能造出来。这一点决定了 §4.4 的方案：**OIDC 用户不写 credential 行即可，不需要给表加可空列。**

### 1.5 RBAC 与成员关系

- 角色真源是 `identity_user.role`（三档 `user`/`staff`/`admin`，`V10:7-8`）；Sa-Token 的角色/权限提供者 `StpInterfaceImpl` 直接查这一列（`StpInterfaceImpl.java:27-40`）。
- 细粒度权限是 V26 加的：`sys_permission`（权限码目录，`V26__rbac_permissions.sql:5-11`）+ `sys_role_permission`（角色→权限，主键 `(role, permission_code)`，`:13-20`）；种子给 `admin` 通配 `*`、`staff` 两条只读（`:22-35`）。V26 注释明确"复用 `identity_user.role` 作为角色键，权限层是增量、不改角色语义"（`:1-3`）。
- 后台只有两个入口在用角色：拦截器对 `/api/v1/admin/**` 要求 `admin`/`staff`（`SaTokenSecurityConfig.java:24`），以及 `RolePermissionController` 的读/换权限（`RolePermissionController.java:32-54`，写操作带审计 `:46-52`）。
- **团队/项目成员关系**：仓库里**没有团队/组织/租户表**（对全部 `db/migration/*.sql` 检索 `create table ... team|organi|tenant` 无命中）。现有的只有项目级成员：`studio_project_member(project_id, user_id, role ∈ editor|viewer, invited_by)` + 视图 `v_project_access` 把 owner 从 `studio_project.owner_user_id` union 出来（`V41__project_members.sql:4-28`）。团队协作设计也明确"不做 team/org 实体（YAGNI）"（`docs/design/team-collab-design-2026-08-28.md:81`）。**这条直接决定了 §5.4：OIDC 提供方在 v1 只能是实例级全局配置，做不到每租户一套。**

### 1.6 前端认证面

| 入口 | 文件:行 | 说明 |
|---|---|---|
| 登录页 | `web/app/login/page.tsx:10-13` | 读 `?returnTo`，交给 `AuthPage mode="login"` |
| 注册页 | `web/app/register/page.tsx:10-13` | 同上，`mode="register"` |
| 忘记密码页 | `web/app/forgot-password/page.tsx:10-13` | `mode="forgot"` |
| 邮箱验证页 | `web/app/auth/verify-email/page.tsx:10-19` | 读 `?token`，`returnTo` 经 `sanitizeReturnTo`（`:21-26`）后才用 |
| 登录/注册主组件 | `web/components/auth/auth-page.tsx` | 调 `loginWithEmail` / `registerWithEmail` / `forgotPassword` / `resetPassword`（`:8`、`:115-139`）；首帧用 `getStoredUser()` 播种再 `fetchCurrentUser()` 校准（`:72-75`）；成功后 `router.replace(safeReturnTo)`（`:78-83`）；**已登录时显示 `AlreadySignedInPanel`**（`:215-217`） |
| 前端接口层 | `web/lib/auth/auth-client.ts` | `register`/`login`/`forgot`/`reset`/`verify-email`/`refresh`/`logout`/`me`（`:64-123`） |
| 游客引导登录（页面级） | `web/app/canvas/page.tsx:27-33` | 无 `zhiying_rt` → `/login?returnTo=<当前画布查询串>` |
| 游客引导登录（后台） | `web/app/admin/layout.tsx:12`、`web/app/admin/_components/admin-shell.tsx:245,257` | 无 cookie → `/login?returnTo=%2Fadmin`；401 → 同上 |
| 游客引导登录（设置） | `web/app/settings/page.tsx:9-12` | 无 cookie → `/login?returnTo=%2Fsettings` |
| 游客引导登录（门户弹窗） | `web/components/portal/portal-page.tsx:61-76`、`:174` | `gate()` 记录待执行动作后开 `LoginGateDialog`；弹窗本体在 `web/components/portal/portal-dialogs.tsx:54`，未登录点上传/发布时回调 `onRequireLogin`（`:155`、`:195`） |
| 退出 | `web/components/create/canvas/canvas-header.tsx:176` | 退出后 `window.location.assign("/login?returnTo=%2Fcanvas")` |

即：**站内共有两套登录外观**——独立页 `/login`（`AuthPage`）和门户内弹窗（`LoginGateDialog`，自己实现了一份表单，不复用 `AuthPage`）。OIDC 入口若只加在 `/login`，从门户弹窗进来的用户看不到 SSO（§7 要求两边都给入口）。

开放重定向的现有护栏是 `sanitizeReturnTo`：必须以 `/` 开头、不能以 `//` 开头、不含 `\`、不含控制字符，否则回落 `/`（`web/components/auth/auth-page.tsx:318-329` 与 `web/app/auth/verify-email/page.tsx:21-26` 各一份）。**同一规则现在有两份 TS 拷贝**，后端 OIDC 还需要第三份（服务端校验），这是 closeout 「Same Mechanism Elsewhere」里要记的一条。

### 1.7 依赖盘点（`backend/pom.xml`）

- Sa-Token 版本 **1.44.0**（`backend/pom.xml:30` 的 `sa-token.version`），实际引入 `sa-token-spring-boot3-starter` 与 `sa-token-redis-template`（`pom.xml:51-52`；模块侧 `zhiying-backend-app/pom.xml:19-20`、`zhiying-backend-infrastructure/pom.xml:15-16`）。
- Spring Boot 3.5.3 parent（`pom.xml:5-10`）、Java 17（`:27`）。
- 安全相关的现有依赖只有 `spring-security-crypto`（`zhiying-backend-app/pom.xml:22`、`zhiying-backend-infrastructure/pom.xml:14`、`zhiying-backend-case/pom.xml:12`），用来提供 BCrypt，**不是完整的 Spring Security**。
- Redis 客户端已在（`zhiying-backend-infrastructure/pom.xml:13` `spring-boot-starter-data-redis`），JSON 用 Jackson（`spring-boot-starter-web` 自带，`AuthController.java:38` 直接注入 `ObjectMapper`）。
- **没有任何 OAuth2 / OIDC / JWT 客户端或验签库**：对 backend 下全部模块的 `pom.xml`（8 份）检索 `oauth|nimbus|jose|jwt|security`，只命中上表的 `spring-security-crypto` 与 sa-token 条目。→ **需要新增一个 JWT/JWK 验签依赖**，见 §9 第 1 条。

候选与评估（许可证与体积为公开事实，**传递依赖未在本机核实**，实现 PR 必须用 `mvn dependency:tree` 复核）：

| 方案 | 许可证 | 体积/传递依赖 | 评价 |
|---|---|---|---|
| A `com.nimbusds:nimbus-jose-jwt` | Apache-2.0 | 单 jar 量级数百 KB；JWK/JWS 解析可能带 `json-smart` 可选依赖 | 只做 JOSE，边界干净，最贴近"只验 ID Token"这一件事 |
| B `org.springframework.security:spring-security-oauth2-jose`（+ `-core`） | Apache-2.0 | 会拖进 `spring-security-core`/`web`，整条过滤器链生态 | 为一次验签引入半个 Spring Security，本仓当前刻意只用 crypto |
| C 手写 `java.security`（RS256/ES256 + JWK→PublicKey） | 无新依赖 | 0 | 少一个依赖，但要自己解析 JWK、挑算法、防算法混淆，属于"自己造加密"，与仓库"不要自造密码学"的取向冲突 |

推荐 **A**（§9 第 1 条）。

### 1.8 与 OIDC 直接冲突的四处现状

这四条不是"顺手提一下"，是实现 PR 必须先接住的既有行为：

1. **无密码用户没有"设置密码"路径**：`resetPassword` 只 `updatePasswordHash`，行不存在返回 404（`AuthCaseImpl.java:125-128`）。OIDC 用户点"忘记密码"会稳定 404。
2. **请求日志会记下控制器参数**：`RequestLogAspect` 把 `joinPoint.getArgs()` 序列化进 `args`（`:121`），脱敏正则只覆盖 `apiKey|apiKeyConfigured|password|secret|token|authorization|credential` 这些 JSON 键（`:47-50`）。回调控制器的 `code`/`state` 参数不在其中；而"失败/慢"的 GET 也会被记录（`:94-98`）。路径本身只用 `getRequestURI()`、不含查询串（`:69`），这点是好的。
3. **管理员配置的外部 URL 现状只有最弱的 scheme 检查，且不一致**：
   - 管理端 AI provider 的 `baseUrl` 连 scheme 都不校验，直接落库（`ProviderCaseImpl.java:72-99`）；
   - 用户自带（BYOK）凭据的 `baseUrl` 只校验"以 `http://` 或 `https://` 开头"，不看主机、不拦截内网（`UserProviderCredentialCaseImpl.java:161-169`）；
   - 真正带内网拦截的只有资产下载那条路：`SafeUrlDownloader`（`SafeUrlDownloader.java:105-129`），而它的 `requireSafeUri` 是 `private`（`:76-103`），业务侧复用不到。

   OIDC 的 `issuer`/`jwks_uri` 属同类输入，不能沿用"不校验"。§6.6 的复用方案就是把 `isBlockedAddress` 这个已有的公开静态判据接出来用。
4. **匿名端点白名单是硬编码列表**：OIDC 的 start/callback 不并进 `SaTokenSecurityConfig.java:27-49` 就会被拦（§1.1 已述）。

---

## 2. 上游对照（只读影策副本 `4045f1986`）

### 2.1 证据边界

只读副本：`G:\My_Project\python\gitlab\products\zhiying\.harness\tmp\yingce-canvas-0b1d5073`（在仓库外，未纳入本仓）。读取时设置 `GIT_NO_LAZY_FETCH=1`，**未执行任何上游脚本**，未复制任何代码或文案。

**读到的**（提交对象与树对象可读）：

- 提交 `4045f1986a3a01cfa956e5143d4e39203b59ad33`，作者 `seth-shi`，2026-11-09，主题 `feat(auth): 登录 - 支持标准 OIDC 提供方 (#999)`。
- 该提交改动的文件清单（`git diff-tree --name-status`，只到路径级）。**下面所有路径都在上游仓库，本仓不存在同名文件**，本文不为它们做本仓的 `test -f` 校验：
  - 后端新增 `backend/internal/auth/oidc.go`、`backend/internal/handler/auth_oidc.go`；
  - 后端修改 `backend/internal/auth/auth.go`、`internal/auth/linuxdo.go`、`internal/handler/auth.go`、`internal/app/auth_bridge.go`、`internal/app/admin_login_logs.go`、`internal/handler/openapi.yaml`，依赖清单 `backend/go.mod`/`go.sum`；
  - 前端修改 `web/src/components/auth/auth-login-form.tsx`、`web/src/services/api/auth.ts`、`web/src/pages/admin/login-logs/login-log-display.ts`、`web/src/services/api/login-logs.ts`，以及 6 种语言的 i18n 文案表；
  - 部署/文档：`.env.example`、`docker-compose.deploy.yml`、`docs/content/docs/backend/http-api.mdx`、`docs/content/docs/progress/pending-test.mdx`；
  - 测试：`web/test/auth-registration-agreement.test.ts`。

**未能读取的**（`GIT_NO_LAZY_FETCH=1` 下 promisor 对象缺失，`git cat-file` 报 `could not get object info`）：

- `backend/internal/auth/oidc.go`、`backend/internal/handler/auth_oidc.go`、`.env.example`、`http-api.mdx` 以及本次提交里所有新增/修改 blob 的内容——**一个都没读到**。
- 因此**上游的交互形态细节、配置项名字、验签方式、账号关联策略、错误码，全部未能读取**。本文不替上游补细节，也不把"改了哪些文件"当作"实现了什么"的证据。
- 补充：该只读副本的 HEAD 是 `1dc4f7cd`（2026-10-22），**早于**这个提交（2026-11-09），所以工作树里也没有它的实现可对照。

### 2.2 能说的只有路径级结论

按文件清单能确认的，仅这三条（都属于"改动落在哪些面"，不是"怎么实现"）：

1. 上游把 OIDC 的**协议实现**放在独立的 auth 模块文件里，**HTTP 出入口**放在独立的 handler 文件里，没有塞进已有登录 handler——分层上与本仓 `case`/`trigger` 分工同构。
2. 上游 OIDC 是**配置驱动**的：新配置项进了 `.env.example` 和部署 compose，说明提供方参数走环境变量而非硬编码。
3. 上游把 **OIDC 登录写进了登录日志**：改了 `admin_login_logs.go`、`login-logs.ts`、`login-log-display.ts` 和 i18n 文案——即"用哪种方式登录"在管理端可见。这条对本仓有直接借鉴价值（§4.3 审计要求）。

### 2.3 本文不照搬上游的部分

- 上游是 Go + 自建 auth 模块，本仓是 Java + Sa-Token + DDD 分层，**代码形态不可平移**，本文不引用其实现。
- 上游的配置项名字、scope、账号关联策略、错误码**未能读取**，所以本设计不是"对齐上游"，而是"按 OIDC 标准 + 本仓现状重新设计"；两者一致或不一致都无从判断，评审时不要把本文当作上游等价物。

---

## 3. 协议设计

### 3.1 端点与流程

新增四个端点（沿用 `/api/v1/auth` 前缀）：

| 端点 | 鉴权 | 作用 |
|---|---|---|
| `GET /api/v1/auth/oidc/providers` | 匿名 | 登录页要展示的启用提供方列表，**只返回 `code` + `displayName`**，不返回 issuer/client_id |
| `GET /api/v1/auth/oidc/{code}/authorize` | 匿名 | 生成一次性登录事务，302 到 IdP 的 `authorization_endpoint` |
| `GET /api/v1/auth/oidc/{code}/callback` | 匿名 | 处理 IdP 回调：换 token → 验 ID Token → 关联账号 → 签发知影会话 → 302 回站内 |
| `POST /api/v1/auth/oidc/{code}/link` | 已登录 | 已登录用户发起"绑定外部身份"，返回 authorize URL（由前端 `location.assign` 跳转） |

链接（link）为什么必须是 POST 而不是导航：access token 只活在浏览器内存、不在 cookie 里（§1.2），普通导航带不上 Bearer，所以只能先 `fetch` 拿到 URL 再跳。链接回调复用同一个 `callback`——事务记录里带 `linkUserId`，回调时走"只绑定、不改会话"分支，成功后 302 到 `/settings?linked=<code>`。

完整流程（登录）：

```
浏览器           知影后端                        Redis               IdP
  │ GET .../{code}/authorize?returnTo=/canvas     │                   │
  │───────────────▶│ 校验 provider/returnTo       │                   │
  │                │ 生成 state/nonce/verifier    │                   │
  │                │ SET attempt TTL=600s ───────▶│                   │
  │◀──302 + Set-Cookie zhiying_oidc_state─────────│                   │
  │────────────────────────── 302 到 authorization_endpoint ─────────▶│
  │◀────────────────────────── 302 .../callback?code&state ───────────│
  │ GET .../callback?code&state ───▶│ 比对 state cookie                 │
  │                │ GETDEL attempt ─────────────▶│                   │
  │                │ POST token_endpoint（code + verifier）─────────────▶│
  │                │◀──────────────── id_token / access_token ─────────│
  │                │ 验签 + 校验 claim            │                   │
  │                │ 关联账号 → StpUtil.login     │                   │
  │◀──302 + Set-Cookie zhiying_rt / zhiying_u → 站内 returnTo          │
```

三个硬约束：

1. **IdP 的 token 一律不进会话**。`access_token`/`id_token`/`refresh_token` 拿到后只在本次请求内存里活一次，验完即弃；知影会话由 `SessionTokenPort.create` 重新签发（`SessionTokenPortAdapter.java:16-20`）。理由：本仓的鉴权面全部建立在 Sa-Token 会话之上——拦截器的 `StpUtil.checkLogin()`（`SaTokenSecurityConfig.java:22`）、`CurrentUserPortAdapter`（`:9-12`）、`StpInterfaceImpl` 的角色/权限查询（`:27-40`）——把会话换成 IdP 的 JWT 等于重写整条鉴权链，收益为零。
2. **cookie 写入必须与密码登录完全一致**。现在 `setRefreshCookie`/`setUserCookie` 是 `AuthController` 的私有方法（`:173-195`）；OIDC 控制器是第二个调用方，因此抽到包内共享的 `AuthCookieWriter`（两处真实调用方才抽模块，符合仓库取向）。
3. **匿名白名单**：`/api/v1/auth/oidc/providers`、`/api/v1/auth/oidc/*/authorize`、`/api/v1/auth/oidc/*/callback` 加进 `SaTokenSecurityConfig.java:27-49`；`link` **不加**（它必须已登录）。

### 3.2 state / nonce / PKCE 的生成与校验

- **生成**（都用 `SecureRandom`，与 `AuthCaseImpl.randomToken()` 同法，`AuthCaseImpl.java:293-297`）：
  - `state` = 32 字节 → base64url 无填充（256 bit 熵）；
  - `nonce` = 32 字节 → base64url；
  - `code_verifier` = 32 字节 → base64url（43 字符，符合 RFC 7636 的 43–128）；
  - `code_challenge` = base64url(SHA-256(verifier))，`code_challenge_method=S256`。
- **PKCE 无条件启用**：即使是 confidential client（有 `client_secret`）也带 PKCE。理由不是"防公共客户端"——而是它同时把授权码绑死在这次事务上，成本是一行参数，没有第二种流程要维护。
- **存储**：服务端一次性事务记录，不放 cookie、不签名拼接：

  ```
  key: auth:oidc:attempt:{state}          value: JSON{
      providerCode, issuer, nonce, codeVerifier,
      redirectUri, returnTo, linkUserId?, createdAt
  }  TTL: 600s
  ```

  用 Redis 的理由：它已经是本仓依赖（`backend/zhiying-backend-infrastructure/pom.xml:13` 的 `spring-boot-starter-data-redis`），TTL 天然免清理任务，`GETDEL` 天然一次性。**Redis 不可用时 OIDC 登录直接失败（503 `oidc_unavailable`），不降级到"跳过 state 校验"**。
- **浏览器绑定**：同时在响应上下发 `zhiying_oidc_state` cookie（值=state；`HttpOnly`、`SameSite=Lax`、`Path=/`、`Max-Age=600`、`Secure=cookieSecure`）。回调时必须"query 的 state == cookie 的值"（定长比较），否则 400 `oidc_state_invalid`。
- **一次性**：回调无论成功失败，先 `GETDEL` 事务记录再处理；重放同一个 `state` 拿不到记录 → 400。这同时满足 §6.3 的 nonce 一次性要求（同一事务里 `nonce` 只可能被比对一次）。
- **`SameSite=Lax` 的可行性**：回调是 IdP 发起的**顶层 GET 导航**，Lax cookie 会被带上；不需要 `SameSite=None`。

### 3.3 回调地址与 `returnTo`

- **`redirect_uri`** = `${zhiying.auth.oidc.redirect-base-url}` + `/api/v1/auth/oidc/{code}/callback`，必须在 IdP 侧**逐字**登记；token 请求里再带一次同一个值（OIDC 要求两次一致）。
- **默认 `redirect-base-url` 取"浏览器可见 origin + `/api/backend`"**，因为这是本仓当前唯一被验证可用的入口（`web/app/api/backend/[...path]/route.ts:1`；cookie 转发已在 `:51-56`、`:74-75` 做过）。代价是 IdP 控制台里登记的地址带 `/api/backend` 前缀，不好看但稳定。**直连 `/api/v1/...` 需要在网关补路由，列为未决点（§9 第 12 条）。**
- **`returnTo` 由服务端在 authorize 时就校验并存进事务记录**，回调**不接受**任何客户端提供的跳转目标——开放重定向在结构上被消掉（§6.1）。
- 校验规则与前端 `sanitizeReturnTo` 完全一致：必须以 `/` 开头、不以 `//` 开头、不含 `\`、不含 < 0x20 的控制字符；不合法就回落 `/`。**注意这里不做"只允许白名单路由"的收敛**：站内相对路径都是安全的，白名单只会制造维护负担。

### 3.4 ID Token 验签与 claim 校验

1. **discovery**：`GET {issuer}/.well-known/openid-configuration`（issuer 先做规范化：去首尾空白、去尾部 `/`）。取 `issuer`、`authorization_endpoint`、`token_endpoint`、`jwks_uri`、`id_token_signing_alg_values_supported`、`token_endpoint_auth_methods_supported`。**文档里的 `issuer` 必须与库里存的 issuer 逐字相等**，否则整体判定配置错误（不是"容错继续"）。
2. **JWKS**：`GET {jwks_uri}` → 按 `kid` 取公钥。缓存：进程内 `Map<providerId, Cached>`，TTL 10 分钟；`kid` 未命中时**只重取一次**（用 per-provider 锁做单飞，避免并发打爆 IdP）；重取仍不命中 → 401 `oidc_id_token_invalid`。管理端保存/停用提供方时主动失效该条缓存（照抄 `ProviderCaseImpl.invalidateCache` 的做法，`ProviderCaseImpl.java:114-117`）。多实例各自缓存、各自懒加载，不共享——JWKS 是公开数据，没有一致性要求。
3. **算法**：只接受非对称算法 `RS256`/`PS256`/`ES256`（默认 `RS256`，可在提供方配置里收窄）；**显式拒绝 `none` 与全部 `HS*`**（防"用公钥当 HMAC 密钥"的算法混淆）。
4. **claim 校验**（全部不通过就 401 `oidc_id_token_invalid`，不区分具体原因给前端）：
   - `iss` == 库里的 issuer（逐字）；
   - `aud` 包含 `client_id`（字符串或数组两种形态都要处理）；
   - `azp` 存在时必须等于 `client_id`；
   - `exp` > now - skew；`iat` ≤ now + skew；`nbf` 存在时 ≤ now + skew；
   - `nonce` == 事务记录里的 nonce（定长比较）；
   - `sub` 非空且长度 ≤ 255；
   - 需要邮箱时 `email` 非空（否则按提供方策略拒绝，见 §4.3）。
5. **时钟偏差**：**120 秒**（`exp`/`iat`/`nbf` 同用）。理由：NTP 漂移 + IdP 与知影跨机房是常态，60 秒偏紧、300 秒会让"过期 token 仍被接受"的窗口过大。可配 `zhiying.auth.oidc.clock-skew-seconds`，默认 120。

### 3.5 scope 与 userinfo

- **scope = `openid email profile`**（可配，默认这三个）。`openid` 是 OIDC 必需；`email` 用于账号关联与域名限制；`profile` 只为取 `name` 做首次建号的显示名。
- **不申请 `offline_access`**：知影会话自己维护（§3.1），不需要 IdP 的 refresh token；多拿一个长期凭据只会扩大泄露面。
- **userinfo 默认不调用**。ID Token 里通常已经带 `email`/`email_verified`/`name`；只有当某个 IdP 把 `email` 只放在 userinfo（ID Token 缺 claim）时才需要补一次。做成提供方开关 `fetch_userinfo`，默认关；打开后：用 IdP 的 `access_token` 调 `userinfo_endpoint`，同样过出站校验（§6.6），响应里的 `sub` 必须与 ID Token 的 `sub` 相等（OIDC Core 的强制要求），否则拒绝。

### 3.6 登出

**v1 只做本地登出**，复用现有路径：`POST /auth/logout` 已经幂等、清 `zhiying_rt`/`zhiying_u`，并由 `SessionTokenPort.logout` 撤销 Sa-Token 会话与 rt（`AuthCaseImpl.java:235-250`、`SessionTokenPortAdapter.java:31-34`）。OIDC 登录的用户不需要额外动作。

**不做 RP-initiated logout**，理由是可验证的成本收益：

- 标准做法要带 `id_token_hint`，意味着要把 `id_token` 长期存进服务端会话（或另建表），**违反"token 不落库、不落日志"的取向**；
- 不做 hint 的裸 `end_session_endpoint` 跳转在多 IdP 上行为不一致（有的直接报错），等于把可靠性押在 IdP 实现细节上；
- 企业真正需要的是"从 IdP 侧统一登出"，那本来就该由 IdP 自己发起（IdP 前门单点登出会带走知影会话的下一次 refresh）。

列为未决点（§9 第 5 条），若 owner 裁决要做，最小实现是"只在事务记录里临时留 id_token、随会话存一张 `identity_oidc_session_hint(user_id, provider_id, id_token_cipher)`"。

---

## 4. 账号关联（重点）

### 4.1 外部身份表草案

```sql
-- V76（当前最高是 V75；落地时以实现 PR 的实际 head 为准）
create table identity_oidc_provider (
    id                    varchar(40)  primary key,          -- 'oidp_' + uuid
    code                  varchar(40)  not null unique,     -- URL 片段：corp-keycloak / workday
    display_name          varchar(120) not null,
    issuer                varchar(255) not null,            -- 规范化后的 issuer（无尾斜杠）
    client_id             varchar(255) not null,
    client_secret_cipher  text,                             -- AES/GCM 密文；公共客户端可为 null
    scopes                varchar(255) not null default 'openid email profile',
    signing_algs          varchar(120) not null default 'RS256',
    allowed_email_domains varchar(500),                     -- 逗号分隔；null/空 = 不限制
    enforce_for_domains   varchar(500),                     -- 这些域禁用密码登录
    auto_provision        boolean      not null default false,
    email_link_mode       varchar(16)  not null default 'manual'
                          check (email_link_mode in ('manual','auto')),
    default_role          varchar(32)  not null default 'user'
                          check (default_role in ('user','staff')),
    fetch_userinfo        boolean      not null default false,
    enabled               boolean      not null default false,
    created_at            timestamptz  not null default now(),
    updated_at            timestamptz  not null default now()
);

create table identity_external_account (
    id             varchar(40)  primary key,                -- 'ext_' + uuid
    provider_id    varchar(40)  not null references identity_oidc_provider(id) on delete restrict,
    issuer         varchar(255) not null,                   -- 冗余存储：issuer 是身份键的一半
    subject        varchar(255) not null,                   -- ID Token 的 sub
    user_id        varchar(40)  not null references identity_user(id) on delete cascade,
    email          varchar(320),                            -- 最近一次看到的邮箱，仅供展示/审计
    email_verified boolean      not null default false,
    linked_at      timestamptz  not null default now(),
    last_login_at  timestamptz,
    constraint identity_external_account_issuer_subject_key unique (issuer, subject)
);

create index identity_external_account_user_idx on identity_external_account (user_id);
```

设计要点：

- **主键语义用 `unique (issuer, subject)`**，不是 `(provider_id, subject)`：`sub` 只在同一个 issuer 内唯一；`issuer` 才是身份的真键。`provider_id` 冗余存是为了"停用/删除提供方时能定位行"和后台展示，**不参与唯一性**。
- `on delete restrict`：有外部身份挂着的提供方不能被删（只能停用）。删掉配置却留下登录入口指向不存在的东西，是最坏的组合。
- `subject` 长度按 OIDC 的 255 上限；不截断、不哈希（sub 不是秘密，哈希只会让人无法排查）。
- `email` + `email_verified` 是**观测值**，不是身份键；每次登录更新，用于后台展示和"邮箱变了"的审计线索。

### 4.2 首次登录：自动建号还是只允许关联

**决定：默认只允许关联已有账号（`auto_provision=false`）。自动建号是提供方级开关，由知影管理员显式打开。**

理由：

1. 认证面的默认必须 fail-closed。任何"能用别人 IdP 凭空在知影开号"的路径，都等于把用户表的写入权外包给第三方管理员。
2. 只有管理员知道"这家 IdP 的用户能不能直接进知影"，这个判断不该由代码猜。
3. 关闭状态下报错是**可解释**的：`oidcError=account_not_linked` → 页面提示"该企业身份尚未绑定知影账号，请先用密码登录，在设置里绑定"。

打开 `auto_provision` 后，建号还必须同时满足（全部满足才建，否则拒绝）：

- `issuer` 与 discovery 一致（§3.4）；
- 邮箱存在（`email` claim 非空）；
- `allowed_email_domains` 非空 **或** `email_verified=true` 之一成立——不允许"既没有域名限制、IdP 又不声明确认过邮箱"的组合；
- 该邮箱在 `identity_user` 里不存在（存在则走 §4.3 的合并策略，不重复建号）。

建号动作与现有注册路径**必须对齐**这三件事，少一件就会出现"OIDC 用户没有积分账户"这类断链：

1. `identity_user` 行：`status='active'`（IdP 已确认身份，不再走 `pending_email`）、`role=default_role`、`email_normalized` 走 `AuthCaseImpl.normalizeEmail` 同一套归一化（`AuthCaseImpl.java:282-284`）；
2. **不写** `identity_user_credential` 行（§4.4）；
3. 调用 `creditService.onboardNewUser(userId, subscriptionService)`——与邮箱验证成功时同一处调用（`AuthCaseImpl.java:195-197`）。

显示名取 `name` claim，缺省用邮箱 `@` 前段（同 `AuthCaseImpl.displayName`，`:286-291`）。**已存在用户每次登录不覆盖 `display_name`**：知影侧改过的名字不该被 IdP 静默冲掉。

### 4.3 是否按邮箱自动合并

**决定：默认不合并（`email_link_mode=manual`）。** 只有管理员把某个提供方显式设成 `auto` 才会按邮箱合并，且合并必须同时满足：

1. `email_verified == true`（缺 claim 视为 false）；
2. `identity_user` 里存在该 `email_normalized`，且 `status == 'active'`（`disabled` 绝不合并——否则等于给被停用账号开后门）；
3. 该用户**没有任何其它 issuer 的外部身份**（`identity_external_account` 里 `issuer <> 本 provider 的 issuer` 的行数为 0）。

第 3 条是防"多 IdP 交叉接管"的关键：一旦邮箱已被 issuer A 绑定，issuer B 就不能凭同一个邮箱自动接管；要换 IdP 只能由用户自己先解绑再绑。

**邮箱为什么不能无条件当成身份**：`email_verified` 只代表"这个 IdP 声称它验证过"。IdP 的管理员（或被攻破的 IdP）可以断言任意邮箱；一旦知影无条件信任它做自动合并，任何能控制某个 IdP 的人都能接管知影账号。所以：

- 信任的决定权在**知影管理员**（把 provider 设成 `auto`），不在 IdP；
- 自动合并要留可追溯证据：审计 `auth.oidc.autolink`，`actor_user_id` 为 null，`metadata = {issuer, subject, email}`（`AuditLogCaseImpl.record(actor, action, target, result, metadata)`，`AuditLogCaseImpl.java:41`；审计表结构 `V6__create_ops_flags_and_audit.sql:10-19`）；
- `manual` 模式下，用户登录后主动绑定同样要审计（`auth.oidc.link`），并校验"这个 subject 没被别的账号占用"（`unique (issuer, subject)` 直接给 DB 层结论，不额外查一遍）。

**域名限制**（`allowed_email_domains`）是另一层，独立于合并：它决定"这个提供方的用户能不能进知影"，匹配对象是**已验证的邮箱域名**，比较时取 `@` 后的完整主机名做小写逐字比较——**不做后缀匹配**（否则 `evil-example.com` 会匹配 `example.com`）。空值 = 不限制（内部部署常见）。

### 4.4 没有本地密码的 OIDC 用户

**结论：不需要改表。** 无 `identity_user_credential` 行 = 没有密码；登录路径已经这么处理（§1.4）。需要动的只有三处行为：

1. **找回密码 → 变成"设置密码"**。现状 `resetPassword` 只 `updatePasswordHash`，返回 0 就 404（`AuthCaseImpl.java:125-128`）。改为 upsert：行存在就更新，不存在就插入（`UserCredentialRepository` 只有 `insert`/`updatePasswordHash`，正好够用，`UserCredentialRepository.java:6-8`）。语义上这是"凭邮箱所有权设置第一个密码"，与 OIDC 无关，属于对现有 404 的修正。
2. **强制 SSO 的域必须关掉这条路**：域被 `enforce_for_domains` 覆盖时，允许"重置邮件设密码"就等于绕过了"只用 SSO"。所以 `forgot-password`（静默不发信）与 `reset-password`（拒绝）都要受 §5.3 的同一个守卫管辖。守卫有 4 个真实调用点（login / register / forgot / reset），值得抽一个 `SsoEnforcement` 领域服务。
3. **改密码流程本仓现在不存在**（没有 change-password 端点）。OIDC 用户即使将来加这个端点也不在知影改：设置页显示"密码由你的组织身份提供方管理"，不给入口。理由：本地改密码对 SSO 用户没有意义，还会造出"IdP 已改、知影还是旧密码"的分叉。

### 4.5 解除关联与"最后一种登录方式"保护

- `DELETE /api/v1/auth/external-accounts/{id}`：只能删自己名下的行（`user_id = currentUser.userId()`）。
- **保护规则**：解除前统计该用户当前的登录方式数 N = （是否存在 credential 行 ? 1 : 0）+ （外部身份行数）。**解除后必须仍 ≥ 1，即只有 N ≥ 2 才允许解除**，否则 409 `identity_last_login_method`。这条用一个条件判断就能覆盖，不建"登录方式"抽象表。
- 反向也一致：将来若做"删除密码"，同一个计数条件复用。
- 管理员账号的额外保护放在 §5.3 的"保存提供方时检查"里统一做，不在解绑处重复实现（避免两套口径）。

---

## 5. 多提供方与企业

### 5.1 管理员配置提供方

- 后台入口：`/admin/sso`（新页）。**不复用 `/admin/providers`**：那一页管的是 `ai_provider` 模型供应商（`ProviderCaseImpl.java:45-61`），身份提供方是另一个概念，混在一页会让"停用某家模型"和"停用某家 IdP"看起来是同一件事。
- 接口：`GET/POST /api/v1/admin/oidc-providers`、`PUT /api/v1/admin/oidc-providers/{id}`、`DELETE /api/v1/admin/oidc-providers/{id}`（删除受 §4.1 的 `restrict` 保护，实际上只能停用）。全部落在 `/api/v1/admin/**` 下，自动继承"`admin`/`staff`"角色要求（`SaTokenSecurityConfig.java:24`）与审计惯例（照 `RolePermissionController.java:46-52`）。
- **`client_secret` 的加密存储复用现有机制**：`ProviderSecretCipher`（`ProviderSecretCipher.java`，端口在 billing 域的 `adapter/port` 下）+ `ProviderSecretCipherAdapter`（AES/GCM/NoPadding，12 字节随机 IV，master key 取 `zhiying.provider.master-key` / `ZY_PROVIDER_MASTER_KEY`，缺失时**启动即失败**，`ProviderSecretCipherAdapter.java:22-38`、`:40-71`）。
  - 为什么不另起一个身份专用 key：多一套密钥就多一次轮换、多一处配置、多一个"忘了设"的启动失败；现有实现已经把"缺失即拒绝启动"做对了（`:25-30`）。**单一 master key = 单一爆炸半径**，这是要显式接受的取舍（记入未决点第 8 条）。
  - 密钥进库只存密文，接口**永不回显**：响应里只给"是否已配置"的布尔（照 `ProviderResponseDTO` 的做法，`ProviderCaseImpl.java:51-60`）；更新时留空表示"不改密钥"（照 `UserProviderCredentialCaseImpl` 的既有语义，`:75-86`）。
- **启用/停用**：`enabled` 布尔。停用后：`/oidc/providers` 不再列出、authorize 返回 404、已存在的外部身份保留（不自动解绑，避免把用户锁在门外）。
- 保存/停用后主动失效该提供方的 discovery 与 JWKS 缓存（§3.4 第 2 条）。

### 5.2 域名限制与默认角色映射

- 域名限制见 §4.3（完整主机名逐字比较，不做后缀匹配）。
- **默认角色**：`default_role` 只允许 `user` / `staff`，**不允许 `admin`**。理由：`admin` 在 V26 的种子里有通配权限 `*`（`V26__rbac_permissions.sql:22-24`、`:31-35`），把"能不能当管理员"交给 IdP 的一个字符串，等于把后台整体授权外包。
- **groups → 角色映射：v1 不做**（§9 第 11 条）。理由：本仓角色是**全局三档**，权限表也没有租户维度（§1.5）；从 groups 映射会立刻遇到"两个 IdP 给的 group 名冲突""映射表存哪""谁能改映射"三个新问题，而它保护的场景（企业分组授权）在 team 实体落地前根本不存在意图。
- 仍建议在登录审计里记录收到的 `groups` 值（截断到合理长度）**仅作观测**，为将来裁决提供真实数据，不参与授权。

### 5.3 是否允许企业强制只用 SSO（关闭密码登录）

**允许，但按邮箱域、不按全局。**

- 语义：`enforce_for_domains` 命中的邮箱域，**该域用户的密码登录被拒绝**（403 `auth_sso_required`），注册（该域）、找回密码（静默不发信）、重置密码（拒绝）一并关闭。四个点用同一个守卫（§4.4 第 2 条）。
- 为什么不做全局开关：全局关密码登录会连知影自己的 `admin` 一起关掉，而企业只应该管自己的域；同一个实例上可能同时服务多个企业。
- **保存前的锁死检查（必须实现，fail-closed）**：保存/更新提供方时，如果新配置会让"某个 `admin`/`staff` 账号的所有登录方式都落在被强制 SSO 的域里、且该账号没有可用的外部身份"，则拒绝保存并返回 409 `identity_sso_lockout`。
  - 检查对象是"角色为 `admin` 或 `staff` 的全部账号"——不是"当前操作者"，因为把别人锁死同样致命。
  - 这条是**唯一**允许在提供方保存路径里读全量用户的地方；它不是防御性脚手架，而是"这个功能在写错的配置下会永久锁死运维入口"的正面保护。

### 5.4 多租户边界（必须明说）

v1 的 `identity_oidc_provider` 是**实例级全局配置**，不是每租户一套。原因不是偷懒，是现状里**没有租户实体**：全部迁移无 `team`/`organization`/`tenant` 表（§1.5），团队协作设计也裁决了"不做 team/org 实体"（`docs/design/team-collab-design-2026-08-28.md:81`），现有最细粒度是项目成员（`V41__project_members.sql:4-28`）。

因此：

- 同一实例上的多个企业 = 多个 provider 行 + 各自的 `allowed_email_domains` / `enforce_for_domains`；
- "企业 A 的管理员不能动企业 B 的 provider"这个要求在 v1 **无法满足**（管理员是实例级 `admin`）；
- 真正的多租户要等 team 实体落地后，给 provider 加 `tenant_id` 并把 `/admin/sso` 的读权限收到租户管理员。**这是一条已知缺口，必须在对外宣传"企业版"之前补齐**（未决点第 10 条）。

---

## 6. 安全面

### 6.1 开放重定向

三层，互相独立：

1. `returnTo` 在 **authorize 时**校验并按事务记录存储（§3.3），回调**不接受**客户端跳转目标；
2. 错误路径只跳固定枚举：`/login?oidcError=<enum>`，枚举值来自代码常量表，**不拼接 IdP 返回的 `error_description`**（那是不可信输入，会变成反射式文案注入）；
3. 前端渲染错误时也只按枚举查本地文案，未知值走兜底文案，**不渲染 query 原文**（`auth-page.tsx` 现在的 `returnTo` 处理已经这么做了，`:318-329`）。

规则与现有 `sanitizeReturnTo` 完全一致（§3.3），后端一份、前端两份（现状），三份实现是已知重复（closeout 记录）。

### 6.2 CSRF（state 绑定浏览器会话）

只靠 `state` 参数是**不够**的：攻击者可以用自己的 IdP 账号发起一次授权、拿到合法的 `state`+`code`，再诱导受害者访问回调——受害者会以攻击者身份登录（login CSRF）。所以必须绑定浏览器：

- authorize 响应下发 `zhiying_oidc_state`（HttpOnly，§3.2）；
- callback 校验"**query 的 state == cookie 的值**"，且事务记录必须存在；
- 因此一次成功登录需要同时持有：浏览器 cookie、服务端事务记录（含 verifier）、IdP 的授权码。三者缺一不可。

`SameSite=Lax` 是第二层（同站 POST 不带 cookie 的情况本流程不依赖）。

### 6.3 防重放

- **state 一次性**：回调 `GETDEL` 事务记录（§3.2）。
- **nonce 一次性**：nonce 只存在于一次事务记录里，比对后随记录消失；攻击者拿旧 ID Token 重放时，`nonce` 无法与任何现存事务匹配 → 401。
- **授权码**：由 IdP 保证一次性；知影侧不做额外缓存（不做第二套"已用 code 表"）。
- **refresh token 轮换**：现有实现已经是"先消费旧串再签发新串"（`SessionTokenPortAdapter.java:21-30`），OIDC 登录复用它，不引入第二套刷新语义。

### 6.4 issuer 混淆

- **provider 由路径里的 `code` 选定**，`code` 来自本库（`identity_oidc_provider.code`，唯一约束）。请求里出现的任何 issuer 都被忽略。
- **库里存的 `issuer` 必须与 discovery 文档里的 `issuer` 逐字相等**（§3.4 第 1 条）。这条同时挡住"同一个 IdP 用不同 issuer 冒充另一家"。
- 验签只用**该 provider 自己** discovery 出的 `jwks_uri`；不跨 provider 复用密钥集，不做"全量 kid 搜索"。
- 算法白名单（§3.4 第 3 条）挡住 `HS256` 用公钥当密钥的经典混淆。
- token 请求的 `client_id`/`client_secret` 也来自该 provider 行，请求参数里不接受覆盖。

### 6.5 只允许 HTTPS

- `issuer` 必须 `https://`。**唯一例外**：主机是 `localhost`/`127.0.0.1`/`[::1]` 时允许 `http://`，且必须显式打开开发开关 `zhiying.auth.oidc.allow-insecure-issuer=true`（默认 false）。异常只对回环地址生效，不对任意内网主机生效。
- `redirect_uri` 的 scheme 跟随应用对外 origin：生产必须 https。现有 cookie 已经默认 `Secure=true`（`application.yml:77-79`、`AuthController.java:42`），本地纯 HTTP 调试用 `ZY_AUTH_COOKIE_SECURE=false` 关掉——OIDC 的 state cookie 用同一个 `cookieSecure` 值，不另开关。
- discovery 文档里给出的 `authorization_endpoint`/`token_endpoint`/`jwks_uri`/`userinfo_endpoint` **必须 https**（回环例外同上）。

### 6.6 SSRF（discovery / JWKS 由管理员配置）

威胁模型要说清楚：`issuer` 是**管理员**填的，不是匿名输入，风险等级低于"用户提供的 URL"。但仍然是"服务端替别人发请求"，且 discovery 文档本身是**远端可控数据**——管理员填了 `https://idp.example.com`，文档里可以把 `jwks_uri` 指到 `http://169.254.169.254/`。所以校验必须在**每次 fetch 前**做，而不是只在保存时做一次。

复用现有实现（不要新写一份）：`SafeUrlDownloader.isBlockedAddress(InetAddress)` 是 `public static`，已经覆盖回环、`0.0.0.0/8`、私网、链路本地（含云元数据 `169.254/16`）、CGNAT `100.64/10`、组播、IPv6 ULA（`SafeUrlDownloader.java:105-129`），并处理 IPv4-mapped IPv6（`:107-115`）。

新增一个薄封装（4 个调用点：discovery / jwks / token / userinfo）：

- 只允许 `http(s)`，生产只允许 `https`（§6.5）；
- 解析全部 A/AAAA，任一落在 `isBlockedAddress` 就拒绝；
- **不跟随重定向**（照 `SafeUrlDownloader` 的 `Redirect.NEVER`，`:32-35`）；
- 连接 5s / 读取 10s 超时；响应体上限 256 KB（discovery 与 JWKS 都远小于此）。

诚实记录一个已知缺口：这是"先解析校验、再由 HttpClient 自行连接"，存在 DNS 重绑定窗口；`SafeUrlDownloader.java:21-23` 已经把同一问题写在注释里，JDK 17 无法注入解析器固定 IP。OIDC 面沿用同一取舍，不假装已经解决。

**本文不顺手改 AI provider 的 base-url 校验**（§1.8 第 3 条发现的那个更大面）：那是模型调用链路的准入，牵扯 BYOK、路由与计费，属独立任务。本设计只保证 OIDC 这条新链路从第一天就带校验，不把两件事混进一个 PR。

### 6.7 日志里不打印 token

| 面 | 现状 | 要做的事 |
|---|---|---|
| Sa-Token 自身 | `is-log: false`（`application.yml:72`） | 保持 |
| token 端点响应 | 未接入 | 只把 `error` 码与 provider code 写日志；**响应体永不打印**（含 `access_token`/`id_token`/`refresh_token`） |
| IdP 的 `error_description` | 未接入 | 不落日志、不回显给前端（只映射枚举） |
| 请求日志 `args` | 脱敏正则只覆盖 `apiKey|apiKeyConfigured|password|secret|token|authorization|credential`（`RequestLogAspect.java:47-50`） | **补 `code|state|nonce|code_verifier|id_token|refresh_token`**；否则失败/慢的回调会把 `code`/`state` 写进 `/api/v1/admin/requests`（参数序列化在 `:121`） |
| 请求路径 | 只用 `getRequestURI()`，无查询串（`RequestLogAspect.java:69`） | 保持（这是好设计，别改成 `getRequestURL()`） |
| 审计日志 | `operations_audit_log.metadata` 是 jsonb（`V6:10-19`） | 只写 `{issuer, subject, email, linked, created}`，**不写任何 token** |

---

## 7. 前端

| 面 | 改动 | 落点 |
|---|---|---|
| 登录页 SSO 入口 | 密码表单下方加"使用 SSO 登录"，列出 `/auth/oidc/providers` 的 `code+displayName`，点击导航到 `/api/backend/api/v1/auth/oidc/{code}/authorize?returnTo=<当前 safeReturnTo>` | `web/components/auth/auth-page.tsx`（`returnTo` 已有 `safeReturnTo`，`:58`） |
| 门户弹窗 | `LoginGateDialog` 里给同一条入口（至少一个"使用企业 SSO 登录"链接跳到 `/login?returnTo=...`），否则从门户进来的游客看不到 SSO | `web/components/portal/portal-dialogs.tsx:54` |
| 错误态 | `/login?oidcError=<enum>` → 枚举到中文文案的固定映射；未知枚举走兜底 | `web/app/login/page.tsx`（新增 `oidcError` searchParam）+ `auth-page.tsx` 的 `Notice`（`:304-307`） |
| 无独立回调页 | 成功路径由后端 302 直接落到 `returnTo`，**不需要**前端回调路由；前端只需在 `returnTo` 页正常启动（`ensureSession` 会用新 cookie 静默 refresh，`auth-client.ts:90-108`） | — |
| 账号设置 | 新增"登录方式"区块：密码状态、外部身份列表（provider 显示名 + 绑定时间 + 最近登录）、"绑定企业 SSO"按钮、"解除关联"（最后一种方式时按钮禁用并解释） | `web/components/settings/settings-page.tsx`（现有区块：BYOK `:102-148`） |
| 管理后台 | 新页 `/admin/sso`：提供方列表 + 表单（issuer、client_id、client_secret（留空=不改）、scopes、域名限制、强制 SSO 域、默认角色、自动建号、邮箱合并模式、启用开关）；`client_secret` 永不回显，只显示"已配置" | 新增 `web/app/admin/sso/page.tsx`（参照 `web/app/admin/providers/page.tsx` 的结构） |

需要新增的自助接口（`/me` 现在只有 `roles`，`AuthController.java:126-129`，不足以渲染设置页）：

- `GET /api/v1/auth/login-methods` → `{ password: boolean, externalAccounts: [{ id, providerCode, providerName, linkedAt, lastLoginAt }] }`
- `DELETE /api/v1/auth/external-accounts/{id}`（§4.5）

---

## 8. 分期与拆包

### PR1 — 协议骨架 + 提供方配置（后端）

- 迁移 V76：`identity_oidc_provider` + `identity_external_account`（§4.1）。
- 依赖：新增 `nimbus-jose-jwt`（§1.7 方案 A），在 `backend/pom.xml` 的 `dependencyManagement` 里锁版本，模块侧只加 `zhiying-backend-infrastructure`（验签/HTTP 出站属基础设施）。
- 领域/端口：`OidcProviderRepository`、`ExternalAccountRepository`、`OidcLoginAttemptStore`（Redis）、`IdTokenVerifier`（infrastructure 实现）、`OidcDiscoveryClient`（infrastructure 实现，带 SSRF 守卫）。
- 用例：`OidcLoginCaseImpl`（authorize / callback / link），复用 `SessionTokenPort`、`UserRepository`、`CreditCaseImpl`、`AuditLogCaseImpl`。
- 触发器：`OidcAuthController`（三个匿名端点 + link），`AdminOidcProviderController`；`AuthCookieWriter` 从 `AuthController` 抽出（两个调用方）。
- 白名单：`SaTokenSecurityConfig` 加三条匿名路径（§3.1 第 3 条）。
- 日志脱敏：`RequestLogAspect` 的 `SENSITIVE` 正则补键（§6.7）。
- 验收：见下方「测试基座」。

### PR2 — 账号关联策略 + 密码路径收口

- 无密码用户：`resetPassword` 改 upsert（§4.4 第 1 条，`AuthCaseImpl.java:125-128`）。
- JIT 建号（受 `auto_provision` 控制，§4.2 三件事全做，含 `onboardNewUser`）。
- 邮箱合并开关 + 三个前置条件 + `auth.oidc.autolink` 审计（§4.3）。
- `SsoEnforcement` 守卫接入 login/register/forgot/reset 四点 + 保存时的锁死检查（§5.3）。
- `GET /auth/login-methods`、`DELETE /auth/external-accounts/{id}` + 最后一种方式保护（§4.5）。
- 验收：关联/合并/解绑/锁死四组用例（见下）。

### PR3 — 前端

- 登录页与门户弹窗的 SSO 入口、错误枚举文案、设置页"登录方式"、`/admin/sso`。
- 顺手把两份 `sanitizeReturnTo` 收成一份（新增 `web/lib/auth/return-to.ts`），三个调用点共用——这是本设计发现的既有重复，属于同一类改动，不单开 PR。
- 验收：`npm run lint --prefix web`、`npm run build --prefix web`；手动跑一遍 §8 的本地 IdP 清单。

### 依赖关系与顺序

```
PR1 ──▶ PR2 ──▶ PR3
 └──────────────▶ PR3（前端只依赖 PR1 的接口形状，可与 PR2 并行）
```

PR1 是硬前置（表、端点、验签都在里面）。PR2 与 PR3 无相互依赖，可以并行。**PR1 必须先有"能跑通的 happy path"再谈 PR2 的策略开关**，否则策略没有可测的对象。

### 测试基座：本地 IdP，CI 不依赖外网

- **单元/集成（进 CI）**：用 JDK 自带的 `com.sun.net.httpserver.HttpServer` 起一个**进程内 mock issuer**，同一进程里提供 `/.well-known/openid-configuration`、`/jwks`、`/token`（必要时 `/userinfo`）。仓库已有同类先例：`SafeUrlDownloaderTest.java:50` 就是这么起本地 HTTP 服务的。
  - 密钥对在测试里用 `KeyPairGenerator` 现场生成，JWKS 由公钥导出——**不引入测试密钥文件**，也不需要外网。
  - ID Token 用同一把私钥签，测试可以精确构造每种非法形态。
  - 需要"真实数据库"的用例走现有 `*DbTest` 风格：`@SpringBootTest` + Flyway 迁移，`spring.datasource.hikari.initialization-fail-timeout=-1`，`zhiying.provider.master-key=test-only-master-key`（照 `GenerationBatchDbTest.java:29-34`）。
  - 必须覆盖的负向用例（每条一个断言，对应一个具名失败）：
    1. `state` cookie 缺失/不匹配 → 400，且事务记录被消费掉（不可重试）；
    2. 重放同一 `state` → 400；
    3. `nonce` 不匹配 → 401；
    4. `iss` 与库里的 issuer 不等 → 401；
    5. `aud` 不含 client_id / `azp` 不符 → 401；
    6. `exp` 超出 120s 偏差 → 401；刚过期 30s → 通过（偏差生效）；
    7. 算法被换成 `HS256` 或用 `none` → 401；
    8. `jwks_uri` 指向 `169.254.169.254` / `127.0.0.1` → 拒绝（不发出请求）；
    9. `returnTo=//evil.com` / `/a\b` / 含 `\u0001` → 存库时回落 `/`；
    10. `email` 域不在 `allowed_email_domains` → 拒绝；
    11. 强制 SSO 域的用户走密码登录 → 403 `auth_sso_required`；
    12. 解绑最后一种登录方式 → 409。
- **手动验证（不进 CI）**：本机 Keycloak（用新增的一份 `backend/docker-compose.sso-dev.yml` 起，**不并入** `backend/docker-compose.yml` 的 postgres/redis，`:1-21`），realm 里配一个 confidential client，`redirect_uri` 填 §3.3 的地址。仅用于人眼确认浏览器跳转链路与错误页文案；CI 里一条都不想依赖它。

### 各包的验收证据

| 包 | 命令 | 期望 |
|---|---|---|
| PR1 | `mvn test -f backend/pom.xml -Dtest='Oidc*Test'` | 全绿；含上面 1–10 条负向用例 |
| PR1 | `mvn -f backend/pom.xml dependency:tree -Dincludes=com.nimbusds` | 只有预期的那一个 JOSE 依赖（许可证与传递依赖在这里实证） |
| PR2 | `mvn test -f backend/pom.xml -Dtest='Oidc*Test,Auth*Test'` | 全绿；含 11–12 条与找回密码 upsert |
| PR3 | `npm run lint --prefix web` | 通过（含 `check-source-size`） |
| PR3 | `npm run build --prefix web` | 通过 |
| 全部 | `git diff --check` | 无空白错误 |

---

## 9. 未决点清单

> 写法参照 `docs/design/agent-batch-approval.md` §7：每条给选项、推荐和理由。
>
> **裁决（2026-11-16）**：owner 采纳下表全部推荐项（#1–#16）。实现 PR 以「推荐」列为准。

| # | 问题 | 选项 | 推荐 | 理由 |
|---|---|---|---|---|
| 1 | ID Token 验签依赖 | A `nimbus-jose-jwt`；B `spring-security-oauth2-jose`；C 手写 `java.security` | **A** | 只做 JOSE，边界干净；B 会拖进半个 Spring Security 与本仓"只用 crypto"的取向冲突；C 是自造密码学，还要自己防算法混淆 |
| 2 | 首次登录是否自动建号 | A 只允许关联已有账号；B 默认自动建号；C 提供方开关（默认关） | **C** | 认证面默认 fail-closed；但自建部署与企业租户确实需要 JIT，做成显式开关让决定权落在管理员 |
| 3 | 是否按邮箱自动合并 | A 从不；B `email_verified=true` 就合并；C 提供方级开关（默认 manual） | **C** | `email_verified` 只代表 IdP 的说法，信任决定权必须在知影管理员；默认不合并 |
| 4 | 登录事务存储 | A Redis（TTL+GETDEL）；B 数据库表；C 加密 cookie | **A** | Redis 已是依赖，TTL 与一次性都是原生能力，不用写清理任务；C 会把 verifier 放到浏览器侧 |
| 5 | 登出范围 | A 只本地；B 同时 RP-initiated logout | **A（v1）** | B 需要长期保存 `id_token` 才能可靠 hint，与"token 不落库"冲突，且各 IdP 行为不一致 |
| 6 | userinfo | A 不调用；B 总是调用；C 提供方开关 | **C（默认关）** | ID Token 通常已含所需 claim；只有特例才需要补一次，做成开关比"永远多一次网络往返"划算 |
| 7 | 时钟偏差 | A 60s；B 120s；C 300s | **B** | 60s 对跨机房偏紧；300s 让过期 token 的可接受窗口过大 |
| 8 | `client_secret` 加密密钥 | A 复用 `ProviderSecretCipher` 的 master key；B 新增身份专用 key | **A** | 少一套密钥就少一次轮换与一处"忘了配就启动失败"；代价是单 key 爆炸半径变大，显式接受 |
| 9 | 强制 SSO 的作用范围 | A 全局关密码登录；B 按邮箱域（provider 级）；C 两者都给 | **B** | 全局关会连管理员的域一起关掉，且同实例可能服务多个企业 |
| 10 | 多租户隔离时机 | A v1 实例级全局 provider；B 现在就按 team 隔离 | **A**，team 落地后再加 `tenant_id` | 现状没有 team/org 表，团队设计也裁决不做；先做租户隔离只能造空壳实体 |
| 11 | groups → 角色映射 | A v1 不做；B 映射到 `user`/`staff`；C 连 `admin` 一起映射 | **A**（`groups` 只记审计） | 角色是全局三档、权限表无租户维度；映射会立刻产生"谁改映射表"的新授权面 |
| 12 | 回调地址落点 | A 走 `/api/backend/...` 代理；B 直连后端 `/api/v1/...` | **A** | 代理是当前唯一已验证可用的入口（cookie 转发已实现）；B 需要网关补路由，属部署改动 |
| 13 | 强制 SSO 域内是否允许"用邮件重置设密码" | A 允许（凭邮箱所有权）；B 禁止 | **B** | 允许等于绕过"只用 SSO"；B 只是在同一守卫里多加一个拒绝分支 |
| 14 | 外部身份唯一键 | A `(issuer, sub)`；B `(provider_id, sub)` | **A** | `sub` 只在 issuer 内唯一；用 provider_id 做主键会让"同一 IdP 换一条配置"被当成新身份 |
| 15 | 提供方 issuer 变更（IdP 迁移） | A 视为新提供方，用户重新绑定；B 允许原地改 issuer 并批量改写外部身份行 | **A** | B 需要一次跨表批量改写，且会静默改变"谁是谁"；A 是 fail-closed 且可解释 |
| 16 | discovery/JWKS 缓存位置 | A 进程内（TTL 10 分钟）；B Redis 共享 | **A** | JWKS 是公开数据、TTL 短，多实例各自取一次的成本可忽略；共享缓存多一层失效协调 |

---

## 10. 本文的验证边界

本文只交付设计，不写实现代码。写作时实际执行的核对：

- 本仓代码引用：`grep -n` / `Select-String` 对照工作树；逐条输出见 `closeout.md`。
- 文档引用的本仓路径：逐条 `test -f` 检查；输出见 `closeout.md`。
- 上游只读副本：`GIT_NO_LAZY_FETCH=1 git cat-file` / `git diff-tree`；可读与不可读对象见 §2.1。**上游 OIDC 的实现文件一个 blob 都没读到**，因此 §2 只到路径级，不含任何交互细节。
- 未执行：`mvn test`、`npm run build`、`npm run lint`（本任务没有代码改动；实现 PR 各自执行）。
- 未核实：`nimbus-jose-jwt` 的传递依赖与确切体积（本机无法离线复核，实现 PR 用 `dependency:tree` 实证）；本仓部署拓扑里是否存在把 `/api/v1/**` 直连后端的网关路由（§3.3 的 A/B 方案取舍依赖它）；`identity_user` 之外是否还有别处写 `identity_user_credential` 的路径（本设计只核对了 `AuthCaseImpl` 与两个仓储接口）。
