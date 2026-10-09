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
npm run lint --prefix web
npm run typecheck --prefix web
npm run test --prefix web
npm run build --prefix web
mvn -B -ntp test -f backend/pom.xml
pwsh ./scripts/quality-gate.ps1
ha check --json
```

`npm run dev` 与 `npm run build` 共用 `web/.next`：dev server 在跑时执行 build 会把它打断
（表现为页面请求超时/白屏），build 后重启 dev 即可恢复。要并行请先停 dev。

Pull Requests into `master` run the frontend, backend, and governance CI gates. A
tag such as `v0.1.0` publishes the versioned JAR, Next.js standalone bundle, and
release manifest as a GitHub Release; server deployment is intentionally out of
scope for now.
