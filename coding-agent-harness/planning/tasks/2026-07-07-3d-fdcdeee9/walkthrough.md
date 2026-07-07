# 收口记录：3D导演台完整宿主接入

## 摘要

已把 `LnYo-Cly/storyai-3d-director-desk` 作为完整 3D 导演台子应用接入知影 `/create` 画布。主应用新增 `3D导演台` 工作流节点和全屏宿主，通过 iframe 隔离 3D 技术栈，并通过同源 `postMessage` 接收 ready、close 和 captures 回传事件。

## 范围

| 范围 | 详情 |
| --- | --- |
| 变更模块 | `/create` 画布、工作流模型、public 静态 3D 子应用、决策日志 |
| 新增文件 | `web/public/director-desk/index.html`、`assets/index-CiRTRDDn.css`、`assets/index-YrM81Dxu.js`、`models/ue-mannequin-retopology.glb`、license |
| 删除文件 | 无 |
| 不在范围内 | 后端持久化、真实视频生成、Flowgram runtime、用户/支付系统、无关首页/Studio 旧改动 |

## 验证

| 检查 | 命令或过程 | 结果 | 证据 |
| --- | --- | --- | --- |
| Next build | `npm run build --prefix web` | pass | `progress.md` final-gates |
| Harness gate | `harness check --profile target-project .` | pass | `progress.md` final-gates |
| Bridge string check | Node 读取 `web/public/director-desk/assets/index-YrM81Dxu.js` 并计数 `storyai:*` 字符串 | pass | ready/close/captures 各存在 1 次 |
| Chrome 插件调试 | Codex Chrome plugin diagnostics | not gate | native host registry key missing |

## 审查结论

| 来源 | 重要发现 | 处理 | 证据 |
| --- | --- | --- | --- |
| self | 主应用不能直接吸收 Three/R3F/Vite 依赖，否则会污染 Next16/React19 主包 | 采用 iframe 独立子应用 | D-016 |
| self | 需要保留后续参考帧/工程 JSON 回写能力 | 已实现 captures postMessage 通道 | `DirectorDeskHost` |
| self | Chrome 插件本机 native host 缺失 | 记录 residual，不阻塞代码 gate | `progress.md` |

## 残余风险

| 风险 | Owner | 是否接受 | 跟进 |
| --- | --- | --- | --- |
| 3D 静态 JS bundle 约 1.36MB | coordinator | 接受 | 完整子应用隔离，未进入主 Next bundle |
| Chrome 插件 native host 注册表项缺失 | user | 接受 | 后续从 Codex 插件 UI 修复/重装 Chrome 插件 |
| 参考帧只回写到前端节点状态，未持久化 | coordinator | 接受 | 后续开“导演台工程 JSON/参考帧持久化契约”任务 |

## 经验沉淀反思

| 问题 | 答案 |
| --- | --- |
| 是否完成经验候选检查？ | 已检查，无需提升为共享 lesson |
| 经验候选详情文件 | 不创建；本任务是一次性产品接入，通用经验已体现在 D-016 |

## 收口链接

| 产物 | 链接 |
| --- | --- |
| 任务计划 | `task_plan.md` |
| 进度记录 | `progress.md` |
| 决策记录 | `docs/project-context/30-roadmap/decision-log.md` |
| 主实现 | `web/components/create/xyq-create-flow.tsx` |

Closeout Status: closed
