# 初始化项目 Harness

## Task ID

`2026-07-02-harness-a0ccc6c4`

## 创建日期

2026-07-02

## 一句话结果

为知影仓库建立 zh-CN / core / solo-orchestrator Harness，并把 Chatfire 视频接口文档沉淀为可执行上下文。

## 完成后能得到什么

下一轮 agent 可以从根级 `AGENTS.md` 冷启动，按项目上下文包与 Harness 阅读矩阵工作；可以用 `harness check --profile target-project .` 验证 harness 结构；实现 Seedance/Kling 适配器前可直接读取 `coding-agent-harness/context/integrations/chatfire-video-api.md` 和 `coding-agent-harness/context/development/external-context/chatfire-api.md`。

## 交付物

- 可见产物：根级 agent 入口、Harness v2 core 结构、Chatfire integration/external-context、Regression SSoT。
- 修改位置：`AGENTS.md`、`CLAUDE.md`、`.coding-agent-harness/`、`coding-agent-harness/`、`.gitignore`。
- 验证证据：`npm run build --prefix web` 通过；`harness check --profile target-project .` 通过。

## 第一眼应该看什么

1. `AGENTS.md`
2. `coding-agent-harness/context/integrations/chatfire-video-api.md`
3. `coding-agent-harness/context/development/local-setup.md`
4. `coding-agent-harness/governance/regression/Regression-SSoT.md`

## 边界

- 范围内：初始化 Harness、配置项目入口、摄取用户提供的 Chatfire docs URL、记录最小回归 gate。
- 范围外：实现 Seedance/Kling 适配器、创建后端工程、提交既有 `README.md` / `docs/` / `web/` 初始业务基线。
- 停止条件：需要真实 API Key、付费生成、或要提交既有业务基线时回到用户确认。

## 完成判断

- 根级 `AGENTS.md` 不再是模板占位。
- `coding-agent-harness/harness.yaml` 为 `locale: zh-CN` 且 capabilities 只有 `core`。
- Chatfire docs 被投影到 integration/external-context，而不是复制大段原文。
- `npm run build --prefix web` 通过。
- `harness check --profile target-project .` 通过。

## 执行合同

- Owner：coordinator
- 生命周期状态：已完成
- 必需文件：`INDEX.md`、`brief.md`、`task_plan.md`、`visual_map.md`、`progress.md`、`walkthrough.md`
- 完成条件：验证证据记录到 `progress.md`

## 当前下一步

如继续开发，先提交或确认既有 `README.md` / `docs/` / `web/` 初始业务基线，然后开 M1 的第一个实现任务。
