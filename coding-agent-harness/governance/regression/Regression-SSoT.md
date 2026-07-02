# 回归 SSoT - 知影

> 回归覆盖面、固定 gate、证据深度和未关闭风险的单一事实源。新增 gate、改变触发规则或调整证据深度时必须更新。

## 活跃回归 Gate

| Gate ID | 覆盖面 | 主入口 | 触发场景 | 证据深度 | 上次验证 | 当前结果 | 负责人 | 残余路由 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| RG-001 | Web build | `npm run build --prefix web` | `web/` 代码、依赖、Next 配置、全局样式变化 | L1-tests | 2026-07-02 | pass | project | `none` |
| RG-002 | Harness structure | `harness check --profile target-project .` | `AGENTS.md`、`coding-agent-harness/`、任务生命周期文件变化 | L1-tests | 2026-07-02 | pass-with-residual | project | `R-001` |

## 未关闭回归残余

| 残余 ID | Gate ID | 问题 | 严重级别 | 负责人 | 创建日期 | 路由 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R-001 | RG-002 | 仓库初始文件和 harness scaffold 大多仍未提交，`harness status` 会提示 dirty-state；首个基线提交后关闭。 | low | project | 2026-07-02 | initial-baseline-commit | open |

## 证据深度说明

| 等级 | 名称 | 说明 |
| --- | --- | --- |
| L1-tests | 自动化测试或静态检查通过，但没有运行时验证。 |
| L2-local-smoke | 本地环境完成关键路径冒烟。 |
| L3-live | 真实或准真实环境完成端到端验证。 |
| L4-browser-human-proxy | 浏览器或 UI 自动化覆盖接近真人操作的关键流程。 |
| L5-hard-gate | 结构化判定、可重复运行，并以非零退出或明确 verdict 阻断发布。 |

## 归档索引

| 归档文件 | 覆盖范围 | 移入日期 | 说明 |
| --- | --- | --- | --- |

## 路由规则

1. Cadence Ledger 决定“什么时候触发哪些 gate”；本文件记录 gate 本身和当前事实。
2. 任何 `fail` 或 `inconclusive` 都必须写入未关闭回归残余，除非立即修复并有新证据。
3. 发布阻塞级问题必须同步到 Harness Ledger 和对应任务计划。
4. 接受风险必须有负责人、原因、期限或复查条件。
5. 提升或降低证据深度时，必须记录原因和最近一次验证证据。
