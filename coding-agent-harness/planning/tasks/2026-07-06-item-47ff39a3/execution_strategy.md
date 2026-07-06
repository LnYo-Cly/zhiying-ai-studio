# Execution Strategy

## 模式

simple / solo-orchestrator。

## Owner

agent。

## 冲突控制

只修改 `/create` 相关前端组件和 workflow seed；不扩大到 `/`、`/studio`、backend。

## 证据策略

- Chrome 真实竞品取证。
- `npm run build --prefix web`。
- 生产态截图 `.codex-artifacts/create-xyq-aligned.png`。
