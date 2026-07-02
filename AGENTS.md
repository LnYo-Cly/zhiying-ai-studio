# 知影 Agent 入口

本文件是本仓 coding agent 的唯一入口；详细业务事实在 `docs/project-context/`，Harness 运行事实在 `coding-agent-harness/`。

## 项目概况

- **项目名**：知影（zhiying）
- **定位**：中立 AI 影视 / 短剧 / 漫剧创作工作台；资产驱动生成，不自研生成模型。
- **仓库形态**：单仓早期项目；当前有 `web/`，`backend/` 规划中未创建。
- **默认分支**：`master`
- **当前里程碑**：`m1-consistency-slice`，跑通角色卡/场景卡注入、Seedance + Kling 适配、首尾帧链接、快选 UX。
- **交付模型**：`solo-orchestrator`，暂不启用 module-parallel / subagent-worker。

## 不可违反的规则

1. 先读 `docs/project-context/README.md`，再按任务读取对应层级；不要凭对话记忆改业务边界。
2. `docs/project-context/` 是产品/架构 SSoT；`coding-agent-harness/` 是 agent 执行/证据 SSoT，两者不要互相复制成两套事实。
3. 模型中立是底线：不要把核心流程写死到单一模型；v1 只允许为了验证接 Seedance + Kling 两个适配器。
4. 不提交 `.env`、API Key、Token、私有素材、生成产物或客户数据。
5. 前端改动必须先读 `web/AGENTS.md`；Next.js 版本较新，必要时查 `web/node_modules/next/dist/docs/`。
6. 非平凡任务使用 Harness CLI 创建/推进任务；简单修文档可直接改，但最终要留下命令或文件证据。
7. 改 API / 外部模型接入时，同步更新 `coding-agent-harness/context/integrations/` 的契约摘要。
8. 声称完成前至少跑一个相关检查；现在最小 gate 是 `npm run build --prefix web`。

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
| 本地启动 / 构建 | `coding-agent-harness/context/development/local-setup.md` |
| Chatfire / Seedance / Kling 接入 | `coding-agent-harness/context/integrations/chatfire-video-api.md` |
| 回归 gate | `coding-agent-harness/governance/regression/Regression-SSoT.md` |
| 外部资料摄取 | `coding-agent-harness/governance/standards/external-source-intake-standard.md` |
| 当前 Harness 任务 | `coding-agent-harness/planning/tasks/<task-id>/` |

## 标准执行流程

1. 确认任务是否属于当前 m1；非 m1 请求先标记为 backlog，不顺手实现。
2. 读上表最少文件；不要全量加载 `docs/` 和 `node_modules/`。
3. 找已有组件/工具，优先复用；不要新增依赖，除非现有依赖做不到。
4. 实现时保持适配器边界：核心资产模型不认识某家 API 的私有字段。
5. 运行相关检查，把结果写进任务 progress 或最终回复。
6. 收口时说明：改了哪些文件、验证命令、残余风险。

## 本地命令

| 用途 | 命令 |
| --- | --- |
| 前端开发 | `npm run dev --prefix web` |
| 前端构建 / 当前最小回归 | `npm run build --prefix web` |
| Harness 检查 | `harness check --profile target-project .` |
| Harness 状态 | `harness status --json .` |
| 新建轻量任务 | `harness new-task --title "<title>" --budget simple --locale zh-CN .` |

## 外部依赖

| 依赖 | 用途 | 契约文档 |
| --- | --- | --- |
| Chatfire API | OpenAI 兼容中转；M1 用于 Seedance + Kling 视频生成/查询验证 | `coding-agent-harness/context/integrations/chatfire-video-api.md` |
| ai4j | 用户自有并持续维护的 Java AI SDK；后端优先通过它接入 Chat/Image/RAG/Agent 能力，VideoService 等新能力以该 SDK 最新实现为准 | `coding-agent-harness/context/development/external-context/ai4j-sdk.md` |
| 易支付 / Trovebox Pay | 后续微信/支付宝收款、会员和 credits 充值；密钥只进 `.env` | `coding-agent-harness/context/integrations/epay-payment-api.md` |

## 当前残余

- CI / PR template / branch protection 尚未配置：单人早期项目暂不加，首个可合并业务切片前再补。
- 后端 `backend/` 尚未创建：不要预建空 Spring Boot 工程，等 G1/G2 任务需要服务端持久化和代理调用时再建。
