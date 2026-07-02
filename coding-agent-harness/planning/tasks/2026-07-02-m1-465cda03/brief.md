# M1 角色卡场景卡最小数据结构

## Task ID

`2026-07-02-m1-465cda03`

## 创建日期

2026-07-02

## 一句话结果

建立知影 M1 的模型中立资产库雏形：角色卡、场景卡、参考图、分镜引用包和浏览器本地草稿持久化边界。

## 完成后能得到什么

下一轮实现 Seedance / Kling 适配器时，可以直接从 `web/lib/zhiying/asset-model.ts` 消费规范引用包，而不是把模型私有字段写进角色卡或场景卡。用户也可以通过 `/studio` 看到 1 个角色卡、1 个场景卡、8 个参考图和 2 个分镜如何组合成生成请求前的 canonical reference package。本轮只建立前端 local-first draft，不创建后端和数据库。

## 交付物

- 可见产物：`/studio` M1 资产工作台雏形，首页“开始创作/立即开始”进入该页面。
- 修改位置：`web/lib/zhiying/`、`web/components/studio/`、`web/app/studio/page.tsx`、`web/app/page.tsx`。
- 验证证据：`npm run build --prefix web` 通过；Playwright 打开 `/studio` 截图与 console 检查通过；敏感词扫描无命中。

## 第一眼应该看什么

1. `web/lib/zhiying/asset-model.ts`：规范资产、分镜和引用包结构。
2. `web/lib/zhiying/asset-fixtures.ts`：M1 种子角色卡/场景卡/分镜样例。
3. `web/components/studio/m1-asset-workbench.tsx`：localStorage 边界和可视化验证面。
4. `progress.md`：构建、运行时、截图、敏感词扫描证据。

## 边界

- 范围内：前端类型、纯函数、种子数据、本地 localStorage 读写、`/studio` 静态验证页、首页入口链接。
- 范围外：后端工程、PostgreSQL/Flyway、真实上传、Chatfire `/v1/videos` 调用、Seedance/Kling 私有 adapter、用户系统、支付、credits。
- 停止条件：需要真实 API key、上传/对象存储、后端持久化或模型私有字段进入核心资产模型时，必须回到 coordinator/用户确认。

## 完成判断

- 角色卡包含三视图、表情/姿态、服饰变体、音色指针占位和注入说明。
- 场景卡包含背景参考、光照/风格、空间规则和关联角色。
- 分镜可以被转换为模型中立 `GenerationReferencePackage`，并携带首尾帧链接信息。
- 本地草稿通过版本化 localStorage key 保存/清除，不接触服务端或密钥。
- `npm run build --prefix web` 与 `/studio` 运行时检查通过。

## 执行合同

- Owner：coordinator
- 生命周期状态：已完成
- 必需文件：`INDEX.md`、`task_plan.md`、`visual_map.md`、`progress.md`、`walkthrough.md`、`lesson_candidates.md`
- 完成条件：实现 commit、构建证据、运行时截图/console 证据、Harness 检查证据均记录到 `progress.md`

## 当前下一步

下一轮应进入 G2：把 `GenerationReferencePackage` 翻译为 Chatfire `/v1/videos` 的 Seedance/Kling adapter 请求草案，但仍保持核心资产模型中立。
