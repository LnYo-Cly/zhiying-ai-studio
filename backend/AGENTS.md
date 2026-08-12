# 知影后端 DDD 规范入口

后端已经采用 `xfg-ddd-skills` 作为长期 DDD 与六边形架构规范。任何后端新增、修改、重构、接口接入或数据库适配前，必须先读取：

```text
C:\Users\1\.codex\skills\xfg-ddd-skills\SKILL.md
```

再按任务范围读取对应参考：

- `references/architecture.md`
- `references/project-structure.md`
- `references/naming.md`
- `references/domain-design-guide.md`
- `references/domain-patterns.md`
- `references/case-layer.md`
- `references/infrastructure-layer.md`
- `references/infrastructure-patterns.md`

## 固定规则

1. 依赖方向固定为 `Trigger → API → Case → Domain ← Infrastructure`。
2. Domain 不依赖 Spring、MyBatis、JPA、Redis、HTTP、ai4j。
3. Repository/Port 接口定义在 Domain，实现位于 Infrastructure 的 `adapter/`。
4. DAO 只能位于 `infrastructure/dao/`，PO 只能位于 `infrastructure/dao/po/`。
5. 严禁创建 `persistent/`、`platform/`、跨层 Mapper/PO 依赖。
6. API DTO 使用 `RequestDTO` / `ResponseDTO` 后缀；Case 使用 `I{Xxx}Case` / `{Xxx}CaseImpl`。
7. Java 文件 500 行以内为目标；501–600 行必须登记原因；超过 600 行禁止合并。
8. 跨上下文只能通过公开 API、Case、Domain Port 或领域事件通信，不得直接访问其他上下文的 Mapper、PO 或 Infrastructure 实现。
9. 数据库表名使用单数 `snake_case` 的 `{bounded_context}_{entity}`，例如 `ai_provider`、`billing_credit_account`；禁止使用 `zy_` 等产品缩写前缀，也禁止使用无法表达所属领域的通用名。

## 最小验证

```powershell
mvn test -f backend\pom.xml
mvn verify -f backend\pom.xml
ha check --json
```
