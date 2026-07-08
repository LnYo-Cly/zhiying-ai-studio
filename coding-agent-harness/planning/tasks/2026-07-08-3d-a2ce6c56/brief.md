# 3D导演台数据接入体验

## Task ID

`2026-07-08-3d-a2ce6c56`

## 创建日期

2026-07-08

## 一句话结果

`/create` 的 3D导演台从“能打开”升级为“能吃上游资产、能回填输出”的工作流节点。

## 完成后能得到什么

用户进入 3D导演台时，画布会把上游角色/场景输入和场景图同步给 iframe；导演台回传截图后，当前 3D 节点会更新参考帧数量、预览图、输出目标和文件名。Inspector 里新增“导演台接入”卡片，能看到输入资产、场景图是否可同步、输出到哪个分镜，并能直接进入导演台。

## 交付物

- 可见产物：3D导演台节点 Inspector 接入卡、Host 顶栏输入/场景/输出状态、截图回填。
- 修改位置：`web/components/create/xyq-create-flow.tsx`
- 验证证据：`npm run build --prefix web` 通过；Chrome smoke 通过。

## 第一眼应该看什么

`web/components/create/xyq-create-flow.tsx` 中的 `buildDirectorDeskContext`、`DirectorNodeHandoff`、`sendDirectorDeskContext`、`DirectorDeskHost`。

## 边界

- 范围内：前端本地 workflow 数据接入和体验提示。
- 范围外：后端持久化、真实视频生成、重写 3D 子应用、Flowgram runtime。
- 停止条件：需要改变 `storyai-3d-director-desk` 源码或引入后端时另开任务。

## 完成判断

- 3D 节点能收集上游角色/场景输入。
- 打开导演台时 Host 显示输入数、场景图同步状态和输出目标。
- 场景图通过既有 `storyai:director-desk-panorama` 传给 iframe。
- 截图回传后写入节点 preview/config。
- build 与 Chrome smoke 通过。

## 执行合同

- Owner：coordinator
- 生命周期状态：已完成
- 必需文件：`INDEX.md`、`task_plan.md`、`visual_map.md`、`progress.md`、`walkthrough.md`
- 完成条件：验证证据记录到 `progress.md`

## 当前下一步

后续再做“导演台工程 JSON/参考帧持久化到后端”。
