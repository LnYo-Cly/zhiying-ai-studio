# 导演台参考帧接入视频节点

## Task ID

`2026-07-08-item-5a86e4e4`

## 创建日期

2026-07-08

## 一句话结果

3D 导演台回传截图后，下游视频生成节点会直接拿到这些 3D 参考帧。

## 完成后能得到什么

用户在 3D 导演台拍摄参考帧并发送回画布后，导演台节点会保留截图，且可达的 `video` 节点会更新 preview、metrics 和 config：`directorReferenceCount`、`directorReferenceFrames`、`directorReferenceSource`。

## 交付物

- 修改位置：`web/components/create/xyq-create-flow.tsx`
- 可见效果：视频节点预览改为 3D 参考帧，节点指标显示 `3D参考` 数量。
- 验证：build 通过；Chrome CDP smoke 能在 workflow JSON 看到 video 节点的导演台参考帧字段。

## 边界

- 范围内：前端本地 workflow 状态同步。
- 范围外：后端持久化、真实视频 API、3D 子应用工程 JSON 导出。

## 当前下一步

后续再把这些参考帧投影成真实 Seedance/Kling 请求 payload。
