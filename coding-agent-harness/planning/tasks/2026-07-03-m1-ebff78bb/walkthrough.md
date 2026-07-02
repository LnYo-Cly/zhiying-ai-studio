# 收口记录：M1 轻量分镜板

## 摘要

完成 `/studio` 的轻量分镜板：在现有 local-first 资产工作台内增加分镜镜头带，支持选择当前分镜、上移/下移排序、复制分镜；当前分镜会驱动草稿编辑区、首尾帧提示和 Adapter 输入 JSON。没有做无限画布、没有引入拖拽依赖、没有接 `/v1/videos`。

## 范围

| 范围 | 详情 |
| --- | --- |
| 变更模块 | Next.js 前端 `web/` |
| 新增文件 | 无 |
| 修改文件 | `web/components/studio/m1-asset-workbench.tsx` |
| 删除文件 | 无 |
| 不在范围内 | 画布/无限白板、拖拽库、`/v1/videos`、Chatfire、Seedance/Kling adapter 网络请求、上传、后端、数据库 |

## 验证

| 检查 | 命令或过程 | 结果 | 证据 |
| --- | --- | --- | --- |
| Next 构建 | `npm run build --prefix web` | 通过 | `progress.md` |
| 页面冒烟 | Playwright 打开 `/studio`，点击第 2 镜、复制、上移副本 | 当前分镜/编辑区/Adapter JSON 同步更新 | `progress.md` |
| Console | `playwright-cli console` | 0 errors / 0 warnings | `progress.md` |
| 敏感词 | `rg` 扫描改动文件 | 无命中 | `progress.md` |
| Harness | `harness check --profile target-project .` | 通过；业务 diff 提交前的 dirty-state 已处理 | `progress.md` |

## 审查结论

| 来源 | 重要发现 | 处理 | 证据 |
| --- | --- | --- | --- |
| self-review | 用户问画布，但 M1 真正需要的是分镜连续性和快选前置能力 | 只做轻量 board/list，不做 canvas 和拖拽 | git diff |
| self-review | 分镜编辑原来固定修改第一镜，后续会误导 Adapter JSON | 引入 `selectedShotId`，编辑和引用包都跟随选中分镜 | `web/components/studio/m1-asset-workbench.tsx` |
| self-review | 用户明确先不做 `/videos` 请求 | 未添加任何外部 API 调用 | git diff |

## 残余风险

| 风险 | Owner | 是否接受 | 跟进 |
| --- | --- | --- | --- |
| 重排后首尾帧引用只展示现有引用，不自动重算连续性 | coordinator | 接受 | 等真正生成/回写尾帧时再做连续性重算 |
| 复制分镜会继承同一首帧/尾帧引用 | coordinator | 接受 | M1 草稿阶段允许，后续可在生成队列阶段校验 |
| 没有拖拽排序 | coordinator | 接受 | 用户量和分镜数量上来后再评估 |

## 经验沉淀反思

| 问题 | 答案 |
| --- | --- |
| 是否完成经验候选检查？ | 是 |
| 经验候选详情文件 | `lesson_candidates.md` |
| 是否有值得晋升为全局 lesson？ | 暂无，属于本仓 M1 局部切片经验 |

## 收口链接

| 产物 | 链接 |
| --- | --- |
| 任务计划 | `task_plan.md` |
| 进度记录 | `progress.md` |
| 经验候选 | `lesson_candidates.md` |

Closeout Status: closed
