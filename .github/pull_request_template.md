## 概要

<!-- 用 1-3 句说明这次 PR 解决什么问题、为什么现在做。 -->

## 改动内容

<!-- 按模块列出关键改动；避免贴大段 diff。 -->

- 

## 任务与范围

| 项 | 内容 |
| --- | --- |
| HA 任务 | <!-- task_... / 无则写 N/A --> |
| 分支 | <!-- feature/YYYY-MM-DD-purpose --> |
| 范围内 | <!-- 这次明确要交付的 --> |
| 范围外 | <!-- 明确不做的，防止 scope creep --> |

## 版本影响

| 面 | 影响 | 说明 |
| --- | --- | --- |
| 前端 `web/` | 无 / 兼容 / 破坏 |  |
| 后端 `backend/` | 无 / 兼容 / 破坏 |  |
| API 契约 | 无 / 兼容 / 破坏 |  |
| 数据 / 迁移 | 无 / 有 |  |
| 配置 / 环境变量 | 无 / 有 |  |
| 文档 / 治理 | 无 / 有 |  |

## 验证

- [ ] PR 标题符合 `feat:` / `fix:` / `docs:` / `chore:`
- [ ] 分支符合 `feature/YYYY-MM-DD-purpose` 或 `hotfix/YYYY-MM-DD-purpose`
- [ ] `npm run lint --prefix web`（若改前端）
- [ ] `npm run typecheck --prefix web`（若改前端）
- [ ] `npm run test --prefix web`（若改前端）
- [ ] `npm run build --prefix web`（若改前端）
- [ ] `mvn -B -ntp test -f backend/pom.xml`（若改后端）
- [ ] `git diff --check`
- [ ] `ha doc status --json`（若改 harness / 治理）
- [ ] 手测路径：
  - [ ] 

## 审查证据

<!-- 贴命令结果摘要、截图、commit、相关日志路径；不要贴密钥。 -->

- commit：
- 构建 / 测试：
- 其他：

## 残余风险

<!-- 没有就写「无」。有则写触发条件与后续任务。 -->

- 

## 关联材料

- Issue / HA task：
- 设计 / 契约 / 决策：
- 相关 PR：

## 合并规则

- `master` 只接受 Pull Request，不直接 push。
- 当前独立开发阶段不要求审批人数；CI 全部通过后使用 Squash Merge。
- 有第二位审查者后，再启用至少一名非提交者批准。
