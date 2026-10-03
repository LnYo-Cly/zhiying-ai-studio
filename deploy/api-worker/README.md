# 知影后端生产拓扑：API + 后台 worker

`docker-compose.yml` 用同一个 JVM 镜像起两个角色进程：

| service | 角色 | Web 端口 | 后台作业 |
| --- | --- | --- | --- |
| `api` | servlet，对外 HTTP/SSE | 发布 `${ZY_API_PORT:-8080}:8080` | generation + composer 均关闭 |
| `worker` | `spring.main.web-application-type=none` | **不发布任何端口** | generation + composer 均开启 |

外部共享依赖（本文件不启动它们）：PostgreSQL、Redis（Sa-Token 会话 + 生成队列 + 进度 pub/sub）、
RustFS/S3 对象存储。开发基础设施见 `backend/docker-compose.yml` 与 `deploy/rustfs/`。

## 前置

1. 外部 PostgreSQL / Redis / 对象存储可达，并已按 `backend/.env.example` 填好连接信息。
2. 构建 jar（镜像 `ADD target/zhiying-backend-app.jar`，必须先出包）：
   `mvn -B -ntp package -DskipTests -f backend/pom.xml -pl zhiying-backend-app -am`
3. 导出必填环境变量（见下表），凭据不要写进仓库。

## 必填环境变量

| 变量 | 说明 |
| --- | --- |
| `SPRING_DATASOURCE_URL` / `_USERNAME` / `_PASSWORD` | 外部 PostgreSQL |
| `SPRING_DATA_REDIS_HOST` | 外部 Redis 主机（**不是** localhost；容器内 localhost 指容器自身） |
| `SPRING_DATA_REDIS_PORT` / `_DATABASE` / `_PASSWORD` | 默认 `6379` / `0` / 空 |
| `ZY_PROVIDER_MASTER_KEY` | 解密 `ai_provider` / BYOK 凭据；缺失即启动失败 |
| `ZY_STORAGE_S3_ENDPOINT` / `_BUCKET` / `_ACCESS_KEY` / `_SECRET_KEY` | 对象存储；`endpoint` 必须是容器可达 URL（如 `https://oss.trovebox.online`） |
| `ZY_STORAGE_S3_REGION` / `_PATH_STYLE_ACCESS` | 默认 `us-east-1` / `true` |
| `ZY_ASSET_DELIVERY_SIGNING_KEY` | 资产投递 HMAC 密钥，两进程必须一致 |

可选：`ZY_BACKEND_IMAGE`（默认 `zhiying-backend:local`）、`ZY_API_PORT`、`SPRING_DATA_REDIS_TIMEOUT`
（默认 `6s`，须覆盖 worker 阻塞 BRPOP 窗口）。`ZY_GEN_WORKER_*` 调优只应加在 `worker` 服务上。

## 启动 / 停机

```bash
cd deploy/api-worker
docker compose build          # 只需一次，api 的 build 段落生成镜像，worker 复用同一 tag
docker compose up -d
docker compose ps
docker compose logs -f worker
docker compose down           # 停机（不删外部数据）
```

## 校验与排障

- worker 不应有端口：`docker compose config --services`，再看 `worker` 无 `ports`；
  起机后确认 worker 容器无监听、日志出现 generation worker 启动行。
- 角色开关不会被误翻：`ZY_GEN_WORKER_ENABLED` / `ZHIYING_COMPOSER_WORKER_ENABLED` /
  `SPRING_MAIN_WEB_APPLICATION_TYPE` 只写在各自 service 的 `environment` 里（字面量），
  不在共享锚点中；Compose 的 service.environment 覆盖 env_file，Spring 的 OS 环境变量
  优先于配置文件，所以共享 env 不会把 API 打开作业。
- API 健康检查：`curl -fsS http://127.0.0.1:${ZY_API_PORT:-8080}/actuator/health`。
  未配 SMTP 时整体状态可能是 `DOWN`（仅 mail 探针），不代表数据库/Redis 不可用。
- 存储一致性：API 与 worker 读同一 `ZY_STORAGE_S3_*`；worker 产出的资产 API 直接可见。
  若改用 `local` 存储，两进程需另挂同一共享卷，本文件不为此加卷（生产走 RustFS）。

## 依赖

- W4a `commit 1b221d0a`（PR 142，未合入）引入 `zhiying.generation.worker.enabled` /
  `ZY_GEN_WORKER_ENABLED`、Redis 队列与 worker。未合入前 generation 拆分不生效。
- Composer 拆分（`ZHIYING_COMPOSER_WORKER_ENABLED`）依赖现有 `zhiying.composer.worker.enabled`，无需 W4a。

## 未验证

容器运行、资源限额与多副本行为尚未实测（本机无 Docker）；资源限额待实测后再定，不预设 4G/2G。