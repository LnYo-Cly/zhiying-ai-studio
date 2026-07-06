# M1 快选候选与结果抽屉 UX

## Task ID

`2026-07-05-m1-ux-3c24e6f2`

## 创建日期

2026-07-05

## 一句话结果

在 `/studio` 里提供一个可直接选片的 mock 结果抽屉：候选卡、参考图钉、尾帧对比、采用 / 重抽、键盘切换都能点。

## 完成后能得到什么

这一轮完成后，下一轮 agent 不需要再猜“快选结果区应该长什么样”，可以直接从 `web/components/studio/m1-asset-workbench.tsx` 看到一套可运行的前端 mock：3 个候选、角色/场景/风格图钉、上镜尾帧对比、键盘快捷键和重抽/采用状态都已落地。它能用来判断这个 M1 选片交互是否值得继续向真实生成和打分扩展，也能继续做视觉压缩、移动端适配或把 mock 状态接到后端。

## 交付物

- 可见产物：`/studio` 的 quick-pick 结果抽屉
- 修改位置：`web/components/studio/m1-asset-workbench.tsx`、`web/lib/zhiying/asset-model.ts`
- 验证证据：`coding-agent-harness/planning/tasks/2026-07-05-m1-ux-3c24e6f2/progress.md`；`npm run build --prefix web` ✅ 通过

## 第一眼应该看什么

先读 `web/components/studio/m1-asset-workbench.tsx`、`web/lib/zhiying/asset-model.ts`、`coding-agent-harness/planning/tasks/2026-07-05-m1-ux-3c24e6f2/progress.md`。如果要继续调视觉，再对照当前 `.codex-artifacts` 里的 studio / canvas 截图。

## 边界

- 范围内：`/studio` 的 mock quick-pick 结果抽屉、候选切换、参考钉、尾帧对比、键盘快捷键、进度记录
- 范围外：`/v1/videos`、后端模型、真实打分、支付/账号、完整工作流编排
- 停止条件：Node/Next 生产构建或本地验证继续卡死时，先停在进度里记阻塞，不硬写“完成”

## 完成判断

- 抽屉能显示 3 个候选卡，并能在它们之间切换
- 参考图钉能把角色、场景、 loose refs 和外部参考一起显示出来
- 上镜尾帧和当前候选尾帧能并排对比
- 采用 / 重抽能改动本地 mock 状态
- 任务进度里有明确的验证结果和残余说明

## 执行合同

- Owner：coordinator
- 生命周期状态：已完成
- 必需文件：`INDEX.md`、`task_plan.md`、`visual_map.md`、`progress.md`
- 完成条件：验证证据必须记录到 `progress.md`，且 Node/Next 生产构建已验证通过

## 当前下一步

当前基线已保留；后续若继续，可直接在这版 mock 上接真实生成或继续做视觉压缩。
