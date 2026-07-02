# M1 轻量分镜板

## Task ID

`2026-07-03-m1-ebff78bb`

## 创建日期

2026-07-03

## 一句话结果

在 `/studio` 资产工作台内提供一个轻量分镜板，让 M1 能选择、排序、复制分镜，并用当前分镜驱动草稿编辑和 Adapter JSON。

## 完成后能得到什么

用户和下一轮 agent 可以直接在现有 local-first 工作台里管理 M1 的 3-5 个分镜：点击镜头切换当前分镜，用按钮上移/下移调整顺序，用复制按钮快速派生相似镜头。选中的分镜会同步到草稿编辑区、首尾帧提示和规范引用包 JSON，便于后续接 Seedance/Kling adapter 时验证同一份资产引用包是否正确。该结果专注 M1 的分镜连续性和快选前置能力，不把范围扩大成完整画布或 CMS。

## 交付物

- 可见产物：`/studio` 中的“轻量分镜板”卡片。
- 修改位置：`web/components/studio/m1-asset-workbench.tsx`。
- 验证证据：`progress.md` 中记录的 build、Playwright 冒烟、console、敏感词扫描与 Harness check。

## 第一眼应该看什么

1. `web/components/studio/m1-asset-workbench.tsx`：新增 `StoryboardBoard`、`selectedShotId`、排序/复制逻辑。
2. `progress.md`：验证命令和运行结果。
3. `walkthrough.md`：范围、残余风险和不做项。

## 边界

- 范围内：只改前端本地工作台；新增分镜选择、上移、下移、复制；保证选中分镜驱动编辑区和 Adapter JSON。
- 范围外：无限画布、拖拽依赖、`/v1/videos`、Chatfire 请求、Seedance/Kling 网络适配器、后端、数据库、上传系统。
- 停止条件：如果需要服务端状态、真实生成任务、画布拓扑或多用户协作，停止并另开任务。

## 完成判断

- `/studio` 展示轻量分镜板，并列出当前资产库的分镜。
- 点击不同分镜后，草稿编辑区和 Adapter 输入 JSON 跟随切换。
- 上移/下移能重排分镜并归一化 `index`。
- 复制能生成新的 `shot_*` 分镜并选中新副本。
- `npm run build --prefix web`、Playwright 页面冒烟、敏感词扫描和 Harness check 有记录。

## 执行合同

- Owner：coordinator
- 生命周期状态：已完成
- 必需文件：`INDEX.md`、`brief.md`、`task_plan.md`、`visual_map.md`、`progress.md`、`walkthrough.md`、`lesson_candidates.md`
- 完成条件：验证证据记录到 `progress.md`，收口记录写入 `walkthrough.md`

## 当前下一步

任务已完成；下一步可继续 M1 的 quick-pick/生成候选队列，仍不必先做完整画布。
