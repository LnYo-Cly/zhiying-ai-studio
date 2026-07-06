# 项目总览页 UI 原型

## Task ID

`2026-07-05-ui-5a3b2bae`

## 创建日期

2026-07-05

## 一句话结果

把知影首页做成小云雀式入口，把 `/create` 画布做成 Liblib 式专业节点工作台，形成一条从首页到创作的可用 UI 路径。

## 完成后能得到什么

这一轮完成后，用户能直接从首页进入创作流程，下一轮 agent 也能直接在 `web/app/page.tsx`、`web/components/home/xyq-home.tsx`、`web/app/create/page.tsx` 和 `web/components/create/xyq-create-flow.tsx` 上继续改视觉或交互，不需要先猜产品方向。当前结果已经把首页、创作入口和画布页统一到同一套融合式视觉语言里：浅色首页负责吸引和引导，暗色画布负责节点编排和操作密度。这个结果可以继续拿去做移动端适配、细节压缩，或者作为后续 `studio` 页的参考基线。

## 交付物

- 可见产物：融合版首页、融合版 `/create` 画布、节点菜单和底部工具条
- 修改位置：`web/app/page.tsx`、`web/components/home/xyq-home.tsx`、`web/app/create/page.tsx`、`web/components/create/xyq-create-flow.tsx`、`web/lib/zhiying/workflow-model.ts`
- 验证证据：`.codex-artifacts/fusion-home-final.png`、`.codex-artifacts/fusion-create-final.png`、`.codex-artifacts/fusion-create-menu-final.png`、`.codex-artifacts/ui-polish-home-v3.png`、`.codex-artifacts/ui-polish-create-v2.png`

## 第一眼应该看什么

先读 `web/app/page.tsx`、`web/components/home/xyq-home.tsx`、`web/app/create/page.tsx`、`web/components/create/xyq-create-flow.tsx`，再看 `.codex-artifacts/fusion-home-final.png` 和 `.codex-artifacts/fusion-create-final.png`。

## 边界

- 范围内：首页首屏、创作入口、`/create` 画布、节点菜单、移动端收口、文案细节
- 范围外：后端、账号、credits、支付、真实模型调用、完整工作流重构
- 停止条件：如果继续改会把现有首页/画布结构掀翻，就停下来让 coordinator 先确认方向

## 完成判断

- 首页和 `/create` 看起来像同一个产品家族，而不是两套拼接页面
- 节点菜单、拖拽、连线、选中、参数区都有明确交互反馈
- 移动端不会被桌面式大面板撑爆
- build / 浏览器检查的结果和残余都写在 `progress.md`
- 后续 agent 能直接继续微调，不需要重建页面结构

## 执行合同

- Owner：coordinator
- 生命周期状态：进行中
- 必需文件：`INDEX.md`、`task_plan.md`、`visual_map.md`、`progress.md`
- 完成条件：验证证据必须记录到 `progress.md`，且首页/画布的关键交互有可复现截图或命令记录

## 当前下一步

继续只做细节压缩和交互抛光，不再扩产品结构；如果要收口，就把目前这套融合版 UI 作为基线。
