# 知影（zhiying）

中立 AI 影视 / 短剧 / 漫剧创作工作台。知影是资产驱动的编排层，不自研生成模型。

## 权威入口

- Agent 入口：AGENTS.md
- 生命周期 / 任务 / 里程碑 / 证据 / 决策：harness/
- 产品与架构上下文：harness/context/
- API / 数据 / 适配器契约：harness/standards/contracts/
- 旧 docs/project-context：已退役，只保留 tombstone README。

## 目录

```text
web/                  Next.js 前端
backend/              Spring Boot 后端骨架
harness/              HA 生命周期、上下文、标准、任务、证据
docs/project-context/ 退役指针，不再承载计划
```

## 本地命令

```powershell
npm run dev --prefix web
npm run build --prefix web
mvn test -f backend/pom.xml
ha check --json
```
