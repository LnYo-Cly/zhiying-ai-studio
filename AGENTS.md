# 知影 Agent 入口

本文件是本仓 coding agent 的唯一入口；详细业务事实在 `docs/project-context/`，任务、决策、事实和运行证据由 `harness/` 管理。

## 项目概况

- **项目名**：知影（zhiying）
- **定位**：中立 AI 影视 / 短剧 / 漫剧创作工作台；资产驱动生成，不自研生成模型。
- **仓库形态**：单仓早期项目；当前有 `web/` 和后端骨架 `backend/`。
- **默认分支**：`master`
- **当前里程碑**：`m1-consistency-slice`，跑通角色卡/场景卡注入、Seedance + Kling 适配、首尾帧链接、快选 UX。
- **交付模型**：`solo-orchestrator`，暂不启用 module-parallel / subagent-worker。

## 不可违反的规则

1. 先读 `docs/project-context/README.md`，再按任务读取对应层级；不要凭对话记忆改业务边界。
2. `docs/project-context/` 是产品/架构 SSoT；`harness/` 是 agent 执行/证据 SSoT，两者不要互相复制成两套事实。
3. 模型中立是底线：不要把核心流程写死到单一模型；v1 只允许为了验证接 Seedance + Kling 两个适配器。
4. 不提交 `.env`、API Key、Token、私有素材、生成产物或客户数据。
5. 前端改动必须先读 `web/AGENTS.md`；Next.js 版本较新，必要时查 `web/node_modules/next/dist/docs/`。
6. 非平凡任务使用 `ha task create` 创建/推进任务；简单修文档可直接改，但最终要留下命令或文件证据。最新 HA 默认走 local daemon，已初始化项目不要重复 `ha init`，日常不要设置 `HARNESS_DAEMON_MODE=direct`；多仓/切仓先用 `ha daemon repo register --repo-id <id> --root <path>` 明确路由。
7. 改 API / 外部模型接入时，同步更新 `docs/project-context/90-evidence/integrations.md`；若后续重建 `harness/context/integrations/`，再维护对应执行契约摘要。
8. 声称完成前至少跑一个相关检查；现在最小 gate 是 `npm run build --prefix web`。
9. 分支名使用 `<type>/YYYY-MM-DD-明确目的`，例如 `feature/2026-07-12-canvas-alignment`、`fix/2026-07-12-mobile-menu-overlap`；目的使用简短 ASCII kebab-case。

## 任务阅读矩阵

| 任务类型 | 先读文件 |
| --- | --- |
| 产品边界 / 该不该做 | `docs/project-context/00-goal-boundary.md` |
| 领域模型 / 角色卡 / 场景卡 / 分镜 | `docs/project-context/10-foundation/domain-model.md` |
| 架构 / 管线 / 适配器 | `docs/project-context/10-foundation/architecture.md` |
| 当前里程碑 | `docs/project-context/30-roadmap/milestones/m1-consistency-slice/00-overview.md` |
| 决策追溯 | `docs/project-context/30-roadmap/decision-log.md` |
| 竞品 / 模型能力 / 生产耗时证据 | `docs/project-context/90-evidence/` |
| 前端实现 | `web/AGENTS.md`、`web/app/`、`web/components/`、`web/lib/` |
| 本地启动 / 构建 | `README.md`、`web/AGENTS.md`、`backend/README.md` |
| Chatfire / Seedance / Kling 接入 | `docs/project-context/90-evidence/integrations.md`、`docs/project-context/20-contracts/interface-contract.md` |
| 当前 Harness 任务 | `harness/tasks/<task-id>/` |

## 标准执行流程

1. 确认任务是否属于当前 m1；非 m1 请求先标记为 backlog，不顺手实现。
2. 读上表最少文件；不要全量加载 `docs/` 和 `node_modules/`。
3. 找已有组件/工具，优先复用；不要新增依赖，除非现有依赖做不到。
4. 实现时保持适配器边界：核心资产模型不认识某家 API 的私有字段。
5. 用 daemon-backed `ha task progress append` 写入关键进展和验证证据。Windows 本地 CLI 写入前设置 `HARNESS_ACTOR=agent:codex`、`HARNESS_GIT_AUTHOR_NAME=LnYo-Cly`、`HARNESS_GIT_AUTHOR_EMAIL=lnyocly@gmail.com`。`ha task claim --execution --json` 返回的 lease token 只用于本次 release/transition 命令，禁止写进仓库、文档或日志摘要。若出现 `credential_unknown` / `journal_unavailable`，先查 `ha daemon status --json`、`harness/people.yaml` 和 repo registry；只有恢复场景才临时使用 `HARNESS_DAEMON_MODE=direct` + `HARNESS_DIRECT_WRITE_REASON=recovery`。
6. 收口时说明：改了哪些文件、验证命令、残余风险。

## 本地命令

| 用途 | 命令 |
| --- | --- |
| 前端开发 | `npm run dev --prefix web` |
| 前端构建 / 当前最小回归 | `npm run build --prefix web` |
| Harness 环境检查 | `ha doctor --json` |
| Harness daemon 状态 | `ha daemon status --json` |
| Harness 检查 | `ha check --json` |
| Harness 状态 | `ha status --json` |
| 新建任务 | `ha task create --title "<title>" --vertical software/coding --preset <id>` |

## 外部依赖

| 依赖 | 用途 | 契约文档 |
| --- | --- | --- |
| Chatfire API | OpenAI 兼容中转；M1 用于 Seedance + Kling 视频生成/查询验证 | `docs/project-context/90-evidence/integrations.md` |
| ai4j | 用户自有并持续维护的 Java AI SDK；后端优先通过它接入 Chat/Image/RAG/Agent 能力，VideoService 等新能力以该 SDK 最新实现为准 | `docs/project-context/90-evidence/integrations.md` |
| 易支付 / Trovebox Pay | 后续微信/支付宝收款、会员和 credits 充值；密钥只进 `.env` | `harness/legacy/docs/.harness-private/coding-agent-harness/context/integrations/epay-payment-api.md` |

## 当前残余

- CI / PR template / branch protection 尚未配置：单人早期项目暂不加，首个可合并业务切片前再补。
- 后端 `backend/` 已有服务骨架：当前是 API、迁移和适配器边界，真实 PostgreSQL 持久化和 ai4j provider 调度仍由后续 G1/G2 任务接入。
