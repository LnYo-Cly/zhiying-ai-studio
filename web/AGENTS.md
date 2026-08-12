<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## 源码结构与规模

- 组件与 Hook 保持单一职责，文件有效代码行数上限为 300 行；页面/领域模型/普通业务库上限为 500 行；测试上限为 800 行。
- 大型文件按视口、选择、连线、持久化、节点 UI 等职责拆分；Hook 通过明确输入/输出共享状态，不复制同一份工作流状态。
- `web/components/create/create-flow.tsx` 与 `web/lib/zhiying/workflow-model.ts` 是兼容入口/barrel 时，也只能保留装配和 re-export，不继续堆积业务实现。
- `npm run lint --prefix web` 同时执行 ESLint 和 `scripts/check-source-size.mjs`；规模超限直接失败。
- 例外必须写入 `web/source-size-exceptions.json`，包含 `file`、放宽后的 `threshold`、`reason`、`owner`、`expires`，到期自动失败。
- 新增模块前先检查现有 util、类型和组件；不得为了满足行数检查引入一次性抽象或复制状态。
- 新增源码文件、组件、Hook 和目录不得使用 `xyq` 前缀或旧产品缩写；使用当前领域名称。历史迁移记录可以保留旧路径作为证据，但新代码和新文档不得继续复制该命名。
- 页面位置不是业务领域：不要使用 `home`/`Home` 作为新组件、类型、Hook、API client 或目录前缀；按实际职责使用 `portal`、`showcase`、`workspace`、`studio` 等领域名称。`/` 路由和首页用户文案不受此限制。
