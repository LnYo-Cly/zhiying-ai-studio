# 3D导演台完整宿主接入

## Task ID

`2026-07-07-3d-fdcdeee9`

## 创建日期

2026-07-07

## 一句话结果

`/create` 画布新增可进入完整 3D 导演台的工作流节点，并能把导演台参考帧回写到节点预览。

## 完成后能得到什么

用户在知影 `/create` 画布里可以直接看到 `3D导演台` 节点，点击节点上的 `进入导演台` 后打开完整 `LnYo-Cly/storyai-3d-director-desk` 子应用。导演台以 iframe 独立承载，避免把 Three/R3F/Vite/React18 依赖揉进 Next 16 / React 19 主包；同时通过同源 `postMessage` 保留向主画布回传参考帧的通道。后续可以继续把机位、姿态、工程 JSON 映射到分镜和视频生成请求。

## 交付物

- 可见产物：`/create` 画布中的 `3D导演台` 节点、全屏导演台宿主、静态 3D 导演台页面。
- 修改位置：`web/components/create/xyq-create-flow.tsx`、`web/lib/zhiying/workflow-model.ts`、`web/public/director-desk/`、`docs/project-context/30-roadmap/decision-log.md`。
- 验证证据：`npm run build --prefix web` 通过；`harness check --profile target-project .` 通过；构建产物包含 `storyai:director-desk-ready/close/captures-sent` 桥接事件。

## 第一眼应该看什么

1. `web/components/create/xyq-create-flow.tsx`：主画布上的导演台入口、全屏 iframe 宿主、postMessage 接收逻辑。
2. `web/lib/zhiying/workflow-model.ts`：`director` 节点类型、模板、默认连线。
3. `web/public/director-desk/index.html`：完整 3D 导演台子应用静态入口。
4. `docs/project-context/30-roadmap/decision-log.md`：D-016 独立子应用接入决策。

## 边界

- 范围内：前端 `/create` 画布节点、导演台静态宿主、3D 子应用发布资产、参考帧回写通道、决策记录。
- 范围外：后端持久化、真实视频生成调用、云端素材存储、Flowgram runtime 执行、支付/用户系统。
- 停止条件：若需要改动 fork 源码主干、引入新依赖到知影主包、或需要真实模型 API 调用，另开任务确认。

## 完成判断

- `/create` 默认工作流包含 `3D导演台` 节点，并与角色、场景、分镜节点建立参考关系。
- 点击 `进入导演台` 可加载完整 `/director-desk/index.html` 子应用。
- 子应用通过同源 `postMessage` 与主应用握手，并能发送参考帧 payload。
- 主应用收到参考帧后会更新导演台节点的状态、指标和预览资产。
- 最小回归 gate 通过。

## 执行合同

- Owner：coordinator
- 生命周期状态：已完成
- 必需文件：`INDEX.md`、`task_plan.md`、`visual_map.md`、`progress.md`、`walkthrough.md`
- 完成条件：验证证据已记录到 `progress.md`

## 当前下一步

本任务已完成。下一步如果继续产品化，应补“3D 导演台工程 JSON → 知影分镜/视频参考包”的数据契约任务。
