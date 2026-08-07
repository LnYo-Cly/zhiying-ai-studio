# 知影后端 G0 运维 Runbook

## 灰度 / Kill switch

配置默认值走环境变量；数据库 `operations_feature_flag` 有同名 key 时覆盖配置。

| key | 默认环境变量 | 关闭效果 |
| --- | --- | --- |
| `registration.enabled` | `ZY_REGISTRATION_ENABLED=true` | `POST /api/v1/auth/register` 返回 `423 registration_disabled` |
| `auth.login.enabled` | `ZY_AUTH_LOGIN_ENABLED=true` | `POST /api/v1/auth/login` 返回 `423 auth_login_disabled`；已有 session/refresh 不受影响 |
| `asset.write.enabled` | `ZY_ASSET_WRITE_ENABLED=true` | 资产 create/update/upload/delete 返回 `423 asset_write_disabled`；list/get 不受影响 |
| `generation.api.enabled` | `ZY_GENERATION_API_ENABLED=false` | `POST /api/v1/generation-tasks` 返回 `423 generation_api_disabled` |

DB 覆盖示例：

```sql
insert into operations_feature_flag(key, enabled, scope, updated_by, created_at, updated_at)
values ('asset.write.enabled', false, '{}'::jsonb, 'runbook', now(), now())
on conflict (key) do update
set enabled = excluded.enabled,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at;
```

恢复时把 `enabled` 改回 `true`，或删除该行回到环境变量默认值。

## 监控看什么

- Health：`GET /actuator/health`、`/actuator/health/readiness`、`/actuator/health/liveness`。
- Storage：health 中 `storage` 组件应为 UP；DOWN 时写入会失败或返回 `storage_unavailable`。
- Metrics：`GET /actuator/metrics`，重点看 `zhiying.audit.events`、HTTP server request 指标、JDBC/Hikari、Redis。
- Logs：每个 HTTP 响应和错误包络都有 `X-Request-Id` / `requestId`；日志 level pattern 包含 `requestId`。
- Audit：查 `operations_audit_log`，重点 action：`auth.register`、`auth.login`、`auth.refresh`、`auth.logout`、`asset.create`、`asset.update`、`asset.upload`、`asset.delete`、`generation.create`。

不要在日志、审计 metadata 或 HA progress 中记录 password、access token、refresh token、SMTP/API key、私有素材正文。

## 应急步骤

### 关闭注册

设置 `registration.enabled=false`，防止新账号进入；已有用户登录不受影响。

### 登录冻结

设置 `auth.login.enabled=false`，阻断密码登录；已有 access/refresh session 保持可用，除非执行 token 处置。

### 资产只读

设置 `asset.write.enabled=false`。用户仍可读取项目和资产，写入、上传、删除返回稳定错误。

若 `ZY_STORAGE_TYPE=s3` 的 RustFS 不可用，先执行资产只读；读路径仍保留 PostgreSQL metadata 和既有 `storage://` 引用。恢复顺序：RustFS health 恢复 -> 后端 `/actuator/health` 的 `storage` 组件 UP -> 打开 `asset.write.enabled`。

### 生成 API 关闭

保持或设置 `generation.api.enabled=false`。G0 默认关闭，等 M1 provider 链路验收后再打开。

### 回滚代码

未 push 前优先：

```powershell
git revert <bad_commit>
mvn -B test -f backend/pom.xml
```

### 数据库修复

Flyway 只做 forward repair migration；不要写破坏性 down migration。涉及删表/改写用户或资产数据前必须先走 HA decision。

### RustFS / S3 存储处置

- API 健康：`https://oss.trovebox.online/health`。
- Console 健康：`https://oss-console.trovebox.online/rustfs/console/health`。
- 宿主机只应暴露 `80/443/22`；RustFS `9000/9001` 只绑定 `127.0.0.1` 并由 Nginx 反代。
- Nginx 反代必须保留 `proxy_cache_convert_head off` 和 `proxy_set_header Host $http_host`；否则 Console 进入 bucket 时的 `HEAD Bucket` 可能 403，UI 会误报无权限。
- 单 VPS/单物理盘使用单数据目录 `/srv/rustfs/data`。若误把同一块盘拆成多个 erasure 目录，RustFS 会拒绝启动；不要在正式环境使用 `RUSTFS_UNSAFE_BYPASS_DISK_CHECK=true` 绕过。
- 回切本地存储：设置 `ZY_STORAGE_TYPE=local` 并重启后端；旧 S3 对象引用不迁移、不删除。

### Token / Secret 处置

- 单用户 access token：`StpUtil.logout(loginId)` 或 kickout。
- refresh token：`SaTempUtil.deleteToken(refreshToken)`。
- 大面积异常：先关注册/登录/资产写入，再评估 Redis namespace purge；purge 属于 break-glass。
- SMTP/API key 泄露：立即在提供方控制台撤销并换新，只把新 secret 写入本机 `.env` / 环境变量。
