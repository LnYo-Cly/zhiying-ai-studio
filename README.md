# 知影（Zhiying）

开源、模型中立的 AI 影视 / 短剧 / 漫剧创作工作台 —— 基于 **Java / Spring Boot（JDK 25 + 虚拟线程）+ [`ai4j`](https://github.com/LnYo-Cly/ai4j) + Next.js** 构建。

> **Open-Source, Model-Neutral AI Film & Short-Drama Creative Workbench** — Asset-driven orchestration on an infinite node canvas. Built with Java 25 (Virtual Threads), Spring Boot, `ai4j`, PostgreSQL, Redis, and Next.js.

知影定位于**资产驱动的编排层与创作工作台**，不自研生成模型，不将核心创作流程绑定到任何单一模型厂商。

---

## 界面预览

| 工作台门户与项目货架 | 3 步新画布冷启动引导 |
| :---: | :---: |
| ![工作台门户与项目货架](./docs/screenshots/portal-workbench.png) | ![3 步新画布冷启动引导](./docs/screenshots/canvas-quickstart.png) |
| **低废片工作流：草稿试拍 + 视觉参考锚点 + 参考图排序** | **漫剧/短剧工坊：CSV / JSON / Markdown 保真导入分镜** |
| ![低废片视频试拍与参考锁定](./docs/screenshots/canvas-low-waste.png) | ![保真导入分镜实时预览](./docs/screenshots/drama-storyboard-import.png) |

---

## 核心特性

- **无限节点画布与一键起手模板（Infinite Node Canvas & Templates）**：支持角色卡、场景卡、分镜剧本板、文本/图片/视频/音频与格式转换节点，内置 3 步冷启动引导、行业预设模板（漫剧角色一致双镜试拍 / 对话双人镜头 / 商业广告节奏）与 **`.zhiying.json` 工作流便携包导入/导出**（含可选世界书），支持语义连线、多选对齐排布与专注模式。
- **低废片生成闭环（Low-Waste Generation Loop）**：视频生成内置**草稿试拍**（480P 低耗预览 → 支持跨场次**批量图生视频**草稿试拍及画布多选一键非破坏性**升正片**）、**视觉参考锚点锁定**（首帧/尾帧/角色/风格可视开关）、**参考图拖拽排序**（`#1 首参考` 权重置顶）与任意节点**新节点重拍**对比。
- **短剧 / 漫剧全链路工坊与世界书（Drama Studio & Worldbook）**：支持 **CSV / TSV / JSON / Markdown 表格双向保真导入与对称导出分镜**（含一键复制 Markdown 表格）、镜头删清 10 秒安全撤销、角色批量声线绑定，以及可编辑项目级硬规则与标签的世界书一致性注入。
- **多轨时间线剪辑与字幕 I/O（Timeline & SRT I/O）**：支持视频/音频/字幕多轨编辑、一键适配全片缩放（`F`）、字幕轨 **`.srt` 批量导入/导出**（单步可撤销）、BGM 配乐、语音转写与 FFmpeg 成片合成。
- **模型中立多模态路由（Model-Neutral Multimodal Routing）**：依托 [`ai4j`](https://github.com/LnYo-Cly/ai4j) 统一封装文本、图像、视频、音频、TTS 与 ASR 能力；核心资产模型与底层 Provider 协议解耦，可在后台动态管理模型目录与路由。
- **BYOK 自有密钥与积分计费对账（BYOK & Credit Ledger）**：用户可在 `/settings` 配置自有 API Key（经 AES-GCM 主密钥静态加密存储，支持一键测试连接）；平台侧内置预留冻结、终态结算、失败退款（`freeze / settle / refund`）账本与自动对账兜底。
- **Agent 批量审批、跨会话记忆与技能包（Studio Agent）**：内置创作 Agent，支持跨会话记忆、可复用技能包（Skills）、批量生成单次审批及审批时切换模型与规格、制作进度看板和长上下文压缩。
- **3D 导演台与团队协作 / OIDC / 管理后台（3D Director, Collaboration & Admin）**：内置 Three.js 3D 机位与构图导演台；支持项目级成员协作（`owner / editor / viewer`）、故事板镜头认领、画布实时协同、标准 OIDC（Authorization Code + PKCE）企业单点登录与 RBAC `/admin` 管理后台。

---

## 5 分钟快速上手（Docker Compose）

### 环境要求

- Docker 与 Docker Compose v2
- 本地源码构建后端时：JDK 25 与 Maven 3.9+（若直接使用预构建镜像，可跳过 Maven 打包步骤）

### 启动步骤

1. **复制环境变量模板**：

```bash
cp .env.example .env
```

> `.env.example` 内带 `dev-only` 标记的密钥仅限本机试用；任何公网或团队部署请务必替换 `POSTGRES_PASSWORD`、`ZY_PROVIDER_MASTER_KEY`、`ZY_ASSET_DELIVERY_SIGNING_KEY` 等全部密钥。

2. **打包后端可执行 JAR**（`backend/zhiying-backend-app/Dockerfile` 读取 `target/zhiying-backend-app.jar`）：

```bash
mvn -B -ntp -DskipTests package -f backend/pom.xml
```

> 若已构建或拉取了预发布后端镜像，可在 `.env` 中指定 `ZY_BACKEND_IMAGE` 并跳过本步。

3. **一键构建并启动全栈服务**（PostgreSQL 17 + Redis 7 + Backend + Web）：

```bash
docker compose up -d --build
```

如需同时启用本地 S3 兼容对象存储（RustFS，端口 `9000` / 控制台 `9001`），可使用可选 `s3` profile 并在 `.env` 中将 `ZY_STORAGE_TYPE` 切换为 `s3`：

```bash
docker compose --profile s3 up -d --build
```

4. **打开工作台并配置 BYOK 密钥**：

- 浏览器访问 **`http://localhost:3000`**（后端 API 默认暴露在 `http://localhost:8080`，健康探针位于 `/actuator/health/readiness`）。
- 注册并登录后，前往 **`http://localhost:3000/settings`** 配置你的自有模型 API Key（BYOK），即可在 `/canvas` 中开始文本、图像、视频与 Agent 创作；管理员也可在 `/admin/providers` 配置平台级模型路由。

---

## 本地开发

### 仓库目录

```text
web/                  Next.js 16 前端（App Router、无限画布、3D 导演台、管理后台）
backend/              Spring Boot 3 模块化单体 DDD 后端（7 模块分层 + Flyway 迁移）
deploy/               部署编排（生产 API/Worker 拆分拓扑、RustFS 对象存储）
docs/                 设计文档、契约与研究记录
scripts/              本地冒烟、治理与质量门禁脚本
```

### 1. 启动基础设施（PostgreSQL + Redis）

```bash
docker compose -f backend/docker-compose.yml up -d
```

### 2. 启动后端（端口 `8080`）

将 `backend/.env.example` 复制为 `backend/.env` 并填入 `ZY_PROVIDER_MASTER_KEY` 等本地配置，先安装多模块子包，再启动应用：

```bash
mvn -B -ntp -DskipTests install -f backend/pom.xml
mvn -pl zhiying-backend-app spring-boot:run -f backend/pom.xml
```

> 首次拉取或修改子模块源码后，请先执行一次 `mvn -B -ntp -DskipTests install -f backend/pom.xml`，避免 `spring-boot:run` 读到旧的本地 Maven 缓存。成片拼接、音轨提取等媒体能力依赖本机 PATH 中的 `ffmpeg`（可通过 `zhiying.film.ffmpeg-path` 指定路径）。

### 3. 启动前端（端口 `3000`）

```bash
npm install --prefix web
npm run dev --prefix web
```

前端默认通过 `web/app/api/backend/[...path]/route.ts` 将 `/api/backend/*` 代理到 `ZHIYING_BACKEND_URL`（默认 `http://127.0.0.1:8080`），协同 WebSocket 指向 `NEXT_PUBLIC_ZHIYING_WS_URL`（默认 `ws://127.0.0.1:8080`）。

> 注意：`npm run dev` 与 `npm run build` 共用 `web/.next` 目录；执行 build 前请先停止运行中的 dev server。

### 常用校验命令

```bash
# 前端检查
npm run lint --prefix web
npm run typecheck --prefix web
npm run test --prefix web
npm run build --prefix web

# 后端测试
mvn -B -ntp test -f backend/pom.xml
```

---

## 生产部署拓扑

根目录的 `docker-compose.yml` 面向本地试用，后端默认以单进程同时运行 API 与后台生成/合成 Worker。

生产环境推荐使用 **API 与 Worker 进程分离拓扑**，同一镜像按角色开关独立伸缩，并接入外部 PostgreSQL、Redis 与 S3/RustFS 对象存储：

- **API + Worker 分离编排**：[`deploy/api-worker/docker-compose.yml`](./deploy/api-worker/docker-compose.yml)（API 设 `ZY_GEN_WORKER_ENABLED=false`，Worker 设 `SPRING_MAIN_WEB_APPLICATION_TYPE=none` 与 `ZY_GEN_WORKER_ENABLED=true`）
- **RustFS 对象存储参考**：[`deploy/rustfs/docker-compose.yml`](./deploy/rustfs/docker-compose.yml)
- **生产安全检查项**：
  - 替换全部开发占位密码与密钥（`ZY_PROVIDER_MASTER_KEY`、`ZY_ASSET_DELIVERY_SIGNING_KEY`、`POSTGRES_PASSWORD`、`REDIS` 鉴权）
  - HTTPS 入口下保持 `ZY_AUTH_COOKIE_SECURE=true` 并正确配置 `ZY_AUTH_OIDC_REDIRECT_BASE_URL`
  - 运维开关与应急流程见 [`backend/RUNBOOK.md`](./backend/RUNBOOK.md)

---

## `ai4j` 生态

知影的多模态模型接入、Agent ReAct 运行时、审批/异步等待控制流与执行追踪能力，均基于配套开源 Java AI SDK —— **[`ai4j`](https://github.com/LnYo-Cly/ai4j)** 构建：

- 仓库地址：https://github.com/LnYo-Cly/ai4j
- 定位：面向 Java / Spring Boot 生态的统一多模态与 Agent SDK，提供模型中立的 Chat、Image、Video、Audio、RAG、MCP 与 Harness 运行时抽象。

---

## 参与贡献与示例工作流

- **10 秒导入示例工作流**：[`docs/examples/`](./docs/examples/README.md) 提供开箱即用的 `.zhiying.json` 短剧/漫剧便携包，可在 `/canvas` 顶部菜单一键导入体验。
- **贡献指南**：环境准备、多模块构建、分支/PR 规范与代码门禁见 [`CONTRIBUTING.md`](./CONTRIBUTING.md)。

---

## 开源协议

本项目基于 **[Apache License 2.0](./LICENSE)** 开源，欢迎自由使用、修改与二次分发。
