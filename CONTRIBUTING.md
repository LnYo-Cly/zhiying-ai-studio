# 参与贡献（Contributing to Zhiying）

感谢你关注并参与 **知影（Zhiying）** —— 开源、模型中立的 AI 影视 / 短剧 / 漫剧创作工作台！

Thank you for your interest in contributing to **Zhiying**!

---

## 核心原则

1. **模型中立是底线**：核心资产模型（角色卡、场景卡、分镜、世界书、工作流图）不得绑定单一模型厂商的私有字段；模型/供应商差异应封装在后端适配器或 [`ai4j`](https://github.com/LnYo-Cly/ai4j) 层内。
2. **禁止提交敏感信息**：永不提交 `.env`、API Key、Token、私有素材或生产数据。
3. **小步、单一职责的 PR**：功能（`feat`）、修复（`fix`）、文档（`docs`）与重构（`chore`）分开提 PR，尽量保持最小可控 diff。

---

## 本地开发环境

### 环境要求

- **JDK 25 LTS** 与 **Maven 3.9+**（后端基于 Spring Boot 3.5 + JDK 25 虚拟线程）
- **Node.js 20+** 与 **npm**（前端基于 Next.js 16 + React 19 + Tailwind CSS 4）
- **Docker & Docker Compose v2**（用于启动本地 PostgreSQL 17 与 Redis 7）
- 可选：**FFmpeg**（用于音轨提取、字幕转写与成片合成）

### 启动步骤

```bash
# 1. 启动 PostgreSQL 与 Redis
docker compose -f backend/docker-compose.yml up -d

# 2. 复制后端环境变量模板并填写本地密钥
cp backend/.env.example backend/.env

# 3. 安装多模块子包并启动后端（端口 8080）
mvn -B -ntp -DskipTests install -f backend/pom.xml
mvn -pl zhiying-backend-app spring-boot:run -f backend/pom.xml

# 4. 安装前端依赖并启动开发服务器（端口 3000）
npm install --prefix web
npm run dev --prefix web
```

> 修改 `backend/` 下任意子模块（如 `domain` / `infrastructure` / `case` / `trigger`）后，请重新执行一次 `mvn -B -ntp -DskipTests install -f backend/pom.xml` 再重启应用，避免加载旧的本地 Maven 缓存。

---

## 分支与提交规范

- **主分支 `master` 只读**：请从最新 `master` 拉取工作分支，通过 Pull Request 合入。
- **分支命名**：`feature/YYYY-MM-DD-short-purpose` 或 `hotfix/YYYY-MM-DD-short-purpose`（ASCII kebab-case），例如：
  - `feature/2026-12-05-srt-import`
  - `hotfix/2026-12-05-canvas-zoom-clamp`
- **PR 标题**：符合 Conventional Commits 且长度 ≤ 72 字符，例如：
  - `feat(web): add portable workflow import and export`
  - `fix(backend): guard null duration in film compile`
  - `docs: update quickstart instructions`

---

## 代码规范与提 PR 前检查

### 前端（`web/`）

- **组件库优先**：优先复用 `web/components/ui/`（shadcn/ui）与仓内已有组件，其次考虑 AI Elements / prompt-kit，避免重复造轮子。
- **源码规模门禁**：组件与 Hook 有效行数 ≤ 300 行，页面与业务库 ≤ 500 行，测试 ≤ 800 行（由 `npm run lint --prefix web` 自动校验）。
- 提 PR 前请确保以下命令全部通过（执行 `build` 前请先停止运行中的 `npm run dev`）：

```bash
npm run lint --prefix web
npm run typecheck --prefix web
npm run test --prefix web
npm run build --prefix web
```

### 后端（`backend/`）

- 严格遵守 7 模块 DDD 依赖方向：`trigger → api → case → domain ← infrastructure`，`domain` 不依赖 Spring / MyBatis 框架。
- 提 PR 前请运行后端测试：

```bash
mvn -B -ntp test -f backend/pom.xml
```

### 仓库治理检查

```bash
node scripts/validate-governance.mjs
git diff --check
```

---

## 示例工作流与反馈渠道

- 可直接导入体验的 `.zhiying.json` 示例包见 [`docs/examples/`](./docs/examples/README.md)。
- 遇到缺陷或有新特性/新模型适配器建议，欢迎通过 [GitHub Issues](https://github.com/LnYo-Cly/zhiying-ai-studio/issues/new/choose) 提交。
