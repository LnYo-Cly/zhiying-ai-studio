# 中文项目入口（Claude Code）

本项目以 `AGENTS.md` 作为 coding agent 指令的唯一权威入口。

Claude Code 开始任何任务前应当：

1. 先读取 `AGENTS.md`。
2. 按 `AGENTS.md` 的任务阅读矩阵选择当前任务需要的文件。
3. 若当前任务包提供 `harness/tasks/<task-id>/read_set.md`，按它和引用文档加载上下文；否则按 `AGENTS.md` 的阅读矩阵取最小上下文。
4. 把本文件视为 Claude Code 兼容入口，而不是第二份项目规范。

不要在这里复制项目规则。长期有效的项目指令应维护在 `AGENTS.md` 及其引用文档中，避免两套规则逐渐漂移。
