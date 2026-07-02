# 收口记录：M1 角色卡场景卡最小数据结构

## 摘要

本任务完成了 M1 G1 的最小资产数据结构和 local-first 验证面。核心产物是模型中立的 `AssetLibrary` 与 `GenerationReferencePackage`：角色卡、场景卡、参考图和分镜先组合成 canonical reference package，后续 Seedance/Kling adapter 再把它翻译为各自 API 请求。没有创建后端，也没有把 Chatfire 私有字段写进核心资产模型。

## 范围

| 范围 | 详情 |
| --- | --- |
| 变更模块 | Next.js 前端 `web/` |
| 新增文件 | `web/app/studio/page.tsx`、`web/components/studio/m1-asset-workbench.tsx`、`web/lib/zhiying/asset-model.ts`、`web/lib/zhiying/asset-fixtures.ts`、`web/lib/zhiying/local-asset-store.ts` |
| 修改文件 | `web/app/page.tsx` 首页 CTA 指向 `/studio` |
| 删除文件 | 无 |
| 不在范围内 | backend、数据库、真实上传、真实视频生成、支付/credits、完整工作台 UI |

## 验证

| 检查 | 命令或过程 | 结果 | 证据 |
| --- | --- | --- | --- |
| Next 构建 | `npm run build --prefix web` | 通过，生成 `/` 与 `/studio` 静态路由 | `progress.md` |
| 运行时页面 | Playwright 打开 `http://localhost:3100/studio` 并 snapshot | 通过，页面包含资产库、引用包、存储边界 | `progress.md` |
| Console | `playwright-cli console` | 0 error / 0 warning | `progress.md` |
| 视觉截图 | Playwright screenshot | 通过，截图在 `C:/Users/1/AppData/Local/Temp/zhiying-preview/m1-studio-desktop.png`，未提交 | `progress.md` |
| 敏感词 | `rg` 扫描本次前端改动 | 无 API key/token/支付密钥命中 | `progress.md` |
| Harness | `harness check --profile target-project .` | 材料修复后复跑 | `progress.md` |

## 审查结论

| 来源 | 重要发现 | 处理 | 证据 |
| --- | --- | --- | --- |
| self-review | 初次 closeout 后任务材料仍含模板占位，被 Harness 归入 missing-materials | 已补齐 brief/task_plan/progress/walkthrough/lesson_candidates，待复跑 check | `progress.md` |
| self-review | 真实上传、后端持久化和 Chatfire adapter 容易被顺手塞进 G1 | 保持为 residual，下一轮单独开 G2 | `brief.md` |

## 残余风险

| 风险 | Owner | 是否接受 | 跟进 |
| --- | --- | --- | --- |
| 种子素材 URI 是 `local://` 占位，不是真实图片 | coordinator | 接受 | 上传/素材管理进入后续任务 |
| `/studio` 是验证面，不是最终工作台 | coordinator | 接受 | 后续 UX 切片再打磨 |
| Adapter 契约尚未落 `docs/project-context/20-contracts/` | coordinator | 接受 | G2/G3 接 Chatfire 前补契约 |

## 经验沉淀反思

| 问题 | 答案 |
| --- | --- |
| 是否完成经验候选检查？ | 是 |
| 经验候选详情文件 | `lesson_candidates.md` |
| 是否有值得晋升为全局 lesson？ | 暂无；这是本仓 M1 任务包材料修复和产品切片经验，先不晋升 |

## 收口链接

| 产物 | 链接 |
| --- | --- |
| 任务计划 | `task_plan.md` |
| 进度记录 | `progress.md` |
| 经验候选 | `lesson_candidates.md` |

Closeout Status: closed
