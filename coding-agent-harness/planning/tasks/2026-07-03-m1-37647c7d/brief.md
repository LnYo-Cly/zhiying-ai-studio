# M1 资产草稿编辑导出

## Task ID

`2026-07-03-m1-37647c7d`

## 创建日期

2026-07-03

## 一句话结果

让 `/studio` 里的 M1 资产草稿可直接编辑、保存到本机并导出完整资产库 JSON，同时明确不接 `/v1/videos`。

## 完成后能得到什么

用户可以在当前前端页面修改第一个角色卡、场景卡和分镜 prompt，点击“保存到本机”写入版本化 localStorage，也可以点击“导出 JSON”下载当前 `AssetLibrary`。下一轮 adapter 或后端任务可以拿导出的 JSON 做输入，但本轮不接 Chatfire、不创建后端、不引入上传流程。

## 交付物

- 可见产物：`/studio` 草稿编辑区、保存按钮、导出 JSON 按钮。
- 修改位置：`web/components/studio/m1-asset-workbench.tsx`。
- 验证证据：Next build 通过；Playwright 编辑姓名后保存，localStorage 返回新值；导出文件事件出现；console 0 error / 0 warning。

## 第一眼应该看什么

1. `web/components/studio/m1-asset-workbench.tsx`：本轮唯一代码改动。
2. `progress.md`：构建和 Playwright 证据。
3. `walkthrough.md`：收口边界。

## 边界

- 范围内：编辑第一个角色卡、场景卡、分镜的核心文本字段；保存本机；导出完整资产库 JSON。
- 范围外：真实图片上传、素材管理、多角色 CRUD、后端、数据库、Chatfire `/v1/videos` 请求、Seedance/Kling adapter。
- 停止条件：需要服务端持久化、真实素材文件或模型调用时停止，不顺手实现。

## 完成判断

- `/studio` 有草稿编辑区。
- 修改角色名后保存，localStorage 中 `characters[0].name` 变为新值。
- 点击导出 JSON 会下载 `zhiying-m1-demo-asset-library.json`。
- `npm run build --prefix web` 通过。
- `harness check --profile target-project .` 通过。

## 执行合同

- Owner：coordinator
- 生命周期状态：已完成
- 必需文件：`INDEX.md`、`task_plan.md`、`visual_map.md`、`progress.md`、`walkthrough.md`、`lesson_candidates.md`
- 完成条件：代码提交、验证证据和 Harness 检查都完成

## 当前下一步

后续如继续 M1，应做“手动分镜多条编辑/选择”或“adapter 请求预览”，但仍先不发 `/v1/videos`。
