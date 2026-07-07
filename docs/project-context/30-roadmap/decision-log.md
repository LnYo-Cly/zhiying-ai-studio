# 决策治理 · Decision Log / ADR / 被否决方案 / 开放项

> 本文件防止"重复争论已决事项"。每条决策带理由 + 出处,推翻【硬】决策需新建 ADR + 人确认。

## Decision Log

| # | 决策 | 理由 | 出处 | 标记 |
|---|------|------|------|------|
| D-001 | 知影 = **创作副驾(Copilot)**,非一键成片、非素材中台 | "工作台" = 人在里面干活(否决 Autopilot);"知你所想" = 上下文式主动协助(否决 Asset Hub) | round 1 | 【定】 |
| D-002 | 副驾主战场 = **分镜 / 画面层(分镜板)** | 短剧 + 漫剧共同骨架 = 分镜序列;MVP 聚焦中间产物 | round 2 | 【定】 |
| D-003 | 一致性引擎 = **必要非充分**(入场券,非护城河) | 小云雀「剧本联动动画布」+ Seedance + 角色一致性已上线 | round 3→4 | 【定】 |
| D-004 | 生存楔子 = **模型中立 + 专业深耕 + 短剧/漫剧聚焦**,服务独立 / 半专业创作者 | 小云雀 / Framia / Openframe 三面夹击;右上空白 = 结构性盲区交集 | round 4 | 【硬】 |
| D-005 | **技术身份 = "资产→各模型参考翻译 + 一致性裁判"编排层(非生成器)** | 壁垒在异构适配 + 一致性打分;Framia 聚合未归一化、小云雀单模型 | round 6 | 【硬】 |
| D-006 | v1 最小集 = 角色卡 + 注入 + 首尾帧 + 打分(原版) | — | round 6 | 【定】 |
| D-007 | **v1 形态 = 漫剧-only** | 纯 AI 生成最便宜最快验证 | round 5 | 【定】 |
| D-008 | **资产 = 视觉 + 听觉**;**世界书 = 叙事脊梁** | 听觉资产是一致性论题另一半 | round 5–6 | 【定】 |
| D-009 | **v1 Done** = 真实半专业用户 ≤~3-4h 出一集(postable,一致性优于手搓) | 手搓 4-8h(假设)→ v1 ~3-4h(注入驱动);数字待实测 | round 5 | 【定】 |
| D-010 | **上游 = 人在环里剧本副驾(U1)** | 与 copilot 定位自洽 | round 7 | 【定】 |
| D-011 | **世界书 = S3** + **拆镜引擎 = LLM(世界书上下文)+ 节奏模板** | 零录入但可查可校验 | round 8 | 【定】 |
| D-012 | **世界书回写 = R3 混合** | 防 intent-model drift | round 9 | 【定】 |
| D-013 | **修订 D-006**:一致性打分移出 v1,楔子改押**强参考注入**;打分移 v1.5 gated on 实测崩脸率 | 打分是 v1 最高风险;注入是更大杠杆(生成前 > 生成后);去险 + 简化 m1 | round 10 | 【定】 |
| D-014 | **技术栈**:后端 **Java 17 + Maven 3.9 + Spring Boot 3 + ai4j**(`io.github.lnyo-cly:ai4j-spring-boot-starter`,用户自有 SDK;Chat/Responses/Embedding/Rerank/Audio/**Image**/Realtime + RAG/VectorStore/MCP/Agent;**暂无 Video service → TODO 用户日后实现**);前端 **Web(Next.js + TS + shadcn/ui + Tailwind,npm)**;视频走 **chatfire**(OpenAI 兼容 `/v1/videos`,模型 `doubao-seedance-1-0-pro-fast_480p`,¥0.03/s);密钥进 `.env`(gitignored) | 用户指定;env 实测锁 Java17/Maven/npm;chatfire 兼容 OpenAI 且便宜;m1 三视图可走 ai4j Image service | round 11 | 【硬】 |
| D-015 | **图片生成接在资产生产链路,不接在视频生成主链路**:经 ai4j Image service 生成角色三视图/表情/姿态/服饰/场景/道具/风格/首帧草图 → 人确认后锁定为 `ReferenceImageAsset`;图片先本地文件存储,后续再换 OSS/MinIO/RustFS;禁止“点生成视频时临时生图再喂视频模型” | 资产必须可复用、可确认、可注入;临时生图会破坏一致性和资产沉淀;本地文件足够支撑早期验证 | round 12 | 【硬】 |
| D-016 | **3D导演台完整接入为独立子应用节点**: `/create` 画布提供 `3D导演台` 节点,双击/点击进入完整 `LnYo-Cly/storyai-3d-director-desk`;通过 iframe + postMessage 接入,输出参考帧/机位/工程 JSON 给分镜与视频节点;不把 Three/R3F 直接揉进 Next 主包 | 用户确认 fork 已足够完整且不能阉割;独立子应用保留完整体验,同时隔离 React18/Vite/Three 与 Next16/React19 主应用风险 | 2026-07-07 | 【定】 |

## 被否决方案表(防借尸还魂)

| 方案 | 否决理由 | 对应决策 |
|------|----------|---------|
| 一键成片 Autopilot | 2026 质量撑不起付费短剧;与"工作台"矛盾 | D-001 |
| 素材中台 Asset Hub | 是工具非工作台;与即梦/可灵+剪映重叠 | D-001 |
| 全链路端到端当 MVP | 视频 + 工程量双坑 | D-002 |
| 一次性长视频 | 2026 不可行;铁律 15s 段拼接 | D-002 |
| 一致性引擎当护城河 | 小云雀已上线 → 入场券非壁垒 | D-003 |
| 跟小云雀抢大众市场 | 字节正面战必死 | D-004 |
| 纯通用多模型聚合(= Framia) | 该位已被 Framia 占 | D-004 |
| 自研生成模型 / 做"生成器" | 违背技术身份(编排层) | D-001 / D-005 |
| v1 接所有模型 | 先 2 模型验证适配器架构 | D-006 |
| v1 含一致性打分 | 行业未解题 + 最高风险;移 v1.5 | D-013 |
| 带货商品资产进 v1 | v1 叙事漫剧;带货 v1.5 | D-007 |
| 视频生成前自动临时生参考图 | 破坏资产确认与一致性沉淀;图片生成只能先进入资产库 | D-015 |

## 权威优先级表

```
ADR > Decision Log【硬】 > Contract(20) > Foundation 正文(10)
    > Goal Boundary(00) > Roadmap(30) > Task Packet(40) > 图/证据(60,90)
```

## ADR 准入三门槛(三全中才写 ADR)

1. 难逆转 2. 无上下文会困惑 3. 真实取舍结果
> 候选 ADR:**D-004**(楔子)+ **D-005**(技术身份)+ **D-014**(技术栈)均满足,待 v1 锁定后升级。

## 开放项(Open Questions)

| 项 | 状态 | owner | 何时锁定 |
|----|------|-------|----------|
| Java 后端框架(Spring Boot?)/ 构建工具(Maven/Gradle?) | 🟡 待用户确认(默认 Spring Boot + Maven) | 用户 | round 11 |
| **ai4j 暂无 video service** —— TODO:用户日后在 ai4j SDK 实现 `/v1/videos`,再让 Seedance 适配器从 chatfire 直连切到 ai4j 调用 | 🟡 当前 Seedance 适配器走 chatfire 直连 HTTP | 用户 | 日后 |
| 一致性打分方案 | ⏸️ 移 v1.5,gated on v1 崩脸率数据 | | v1.5 |
| 模型路由规则(哪类镜选哪个模型) | 🟡 待定 | | contracts |
| 适配器接口契约(规范资产 → 各模型 API) | 🟡 进 contracts(20) | 我 | contracts |
| 世界书切片检索(RAG)策略 | 🟡 草案已起,细节随实现 | | 实现 |
| Stop 的 M 值(重抽几次交人) | ⏸️ v1 靠人选 / 重抽;M 随 v1.5 打分定 | | v1.5 |
| 影视形态是否做 | ⬜ v1 后 | | v1 后 |
| 短剧(实拍 vs AI)与漫剧关系 | 🟡 同构,待拆 | | v1.5 |
| v1 真实用户实测(校准 Done 数字) | ⬜ 关键验证 | | v1 接近完成 |

