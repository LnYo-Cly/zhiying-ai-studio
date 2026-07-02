# 代码地图 / Codebase Map

Context Doc Type: codebase-map
Owner: project coordinator
Last Verified: 2026-07-02
Confidence: high

## Entry Points

| Area | Path | Responsibility | Read When | Source Evidence | Last Verified | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| Root README | `README.md` | 项目简介、栈、快速启动 | 新人/agent 冷启动 | `README.md` | 2026-07-02 | high |
| Project context | `docs/project-context/README.md` | 产品/架构 SSoT 目录 | 判断需求边界、当前里程碑 | `docs/project-context/README.md` | 2026-07-02 | high |
| Web app route | `web/app/page.tsx` | 当前首页/工作台展示入口 | 改 UI 文案或布局 | `web/app/page.tsx` | 2026-07-02 | high |
| Web layout | `web/app/layout.tsx` | metadata/root layout | 改页面标题、SEO、全局布局 | `web/app/layout.tsx` | 2026-07-02 | high |
| UI components | `web/components/ui/` | shadcn/base-ui 组件 | 复用按钮、卡片、输入、弹窗等 | `web/components/ui/*.tsx` | 2026-07-02 | high |
| Utilities | `web/lib/utils.ts` | className merge helper | 组件样式合并 | `web/lib/utils.ts` | 2026-07-02 | high |
