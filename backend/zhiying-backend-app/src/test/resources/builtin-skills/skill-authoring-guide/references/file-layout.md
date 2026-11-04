# 目录与路径规则

一个技能包放在 `builtin-skills/<runtime-name>/`，目录名必须与 manifest 的 `runtimeName` 一致。

```text
builtin-skills/skill-authoring-guide/
  manifest.json
  SKILL.md
  references/file-layout.md
  references/writing-checklist.md
```

## 文件职责

- `manifest.json`：runtime name、显示名、描述、分类、整数 version。安装器只认这五个字段。
- `SKILL.md`：入口正文，写入 `agent_skill.content`；模型自动看到的就是它。
- 其余文件：虚拟子文件，写入 `agent_skill_file`，由 `skill_read_file` 按需读取。

## 路径规则

- 相对路径，使用 `/` 分隔。
- 不以 `/` 开头，不包含 `..`，不包含反斜杠。
- 同一技能内唯一；安装时按包内容整体同步，包里删掉的文件会从表中消失。
