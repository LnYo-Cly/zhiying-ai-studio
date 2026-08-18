# Grok 网关接入 — 任务拆解与实施方案

## 0. 安全红线

- **绝不**把 API Key 明文写进代码、Flyway、提交的 yml、PR、日志、HA progress。
- **运行时 SSoT**：`ai_provider_credential.secret_ciphertext`（AES-GCM，`ProviderSecretCipher` + `ZY_PROVIDER_MASTER_KEY` / `zhiying.provider.master-key`）。
- **Bootstrap 仅 env**：`.env` / 部署密钥；`ProviderSeeder` 空表时读 env → 加密入库后，env 不再是热路径真源。
- **Admin 路径**：`POST /admin/.../providers` 收明文 key → 立即加密；响应只回 `hasApiKey`，永不回显明文。
- **策略沿用现网**：instance 行已存在且 disabled/unusable → **禁止**静默回落 env（`Lookup.allowsEnvFallback()` 仅 `MISSING`）。
- **建议 env 名（示例，勿写真实值）**
  - `ZY_LLM_GROK_BASE_URL=http://117.55.234.40:8000/`
  - `ZY_LLM_GROK_API_KEY=***`
  - 可选 purpose 拆分：`ZY_GEN_GROK_IMAGE_API_KEY` / `ZY_GEN_GROK_VIDEO_API_KEY`（同一 base 也可先共用 general credential）
  - 补齐文档：`.env.example` 增加上述占位 + `ZY_PROVIDER_MASTER_KEY`（当前缺口）
- **用户已粘贴过 key 的处理**
  1. 视为已泄露：在网关侧**立刻轮换**，旧 key 作废。
  2. 新 key 只进本地 `.env` 或 Admin 表单，**不要**再贴聊天/工单/截图。
  3. 若曾进 git/日志：`git filter`/`bfg` 清历史 + 全量轮换相关密钥 + 审计是否有异常调用。
  4. 本地聊天记录里的 key 当废料，以轮换后的新 key 为准。

## 1. 现状结论（6 条）

1. **Provider 模型已够用**：`ai_platform` → `ai_provider_instance` → `ai_provider_credential` → `ai_model_catalog` / `ai_model_route` / capability / pricing；Grok 应作为 **OpenAI-compat 新 instance**，不新建协议家族。
2. **Agent/chat**：DB-first `ProviderResolver` + ai4j OpenAI chat；`grok-4.5` 多模态文本可复用，缺的是 catalog + instance 绑定，不是新 SDK。
3. **Image**：`ImageGenerationAdapter` 已是 `POST {base}v1/images/generations`（HttpClient），但 instance **写死** `happyapi-image`（gen）/ `chatfire`（edit）；未走 route 表；body 缺 `aspect_ratio`/`resolution`/`image` 的通用透传。
4. **Video**：`VideoGenerationAdapter` 绑死 `chatfire` + ai4j `OpenAiVideoService`（**multipart** `POST /v1/videos` + `GET /v1/videos/{id}`）。目标网关是 **`POST /v1/videos/generations` + `GET /v1/videos/{request_id}`** → **路径/body 不兼容**，不能只改 baseUrl。
5. **Composer 媒体假通路（GEN-02）**：quote 可出 image/video，submit 非 text 直接 422；worker 只写 markdown；storageUri **未登记 Asset**，FE 要的是 `result.assetIds`。
6. **模型中立硬规则**：核心流程不得写死单一厂商；Grok 是新适配目标之一，与 Seedance/Chatfire **并存**，靠 catalog/route/resolve 选择，不替换全局硬编码为 grok。

## 2. ai4j 能力矩阵

| capability | ai4j status | zhiying approach | need ai4j issue? |
| --- | --- | --- | --- |
| grok-4.5 文本/多模态 chat（chat/completions） | ✅ `OpenAiChatService` / agent `ChatModelClient` + 自定义 apiHost | 新 instance + catalog `openai_chat_completions`；agent/composer text 走现网 resolve | No |
| responses / message 协议 | ✅ Responses；Anthropic Messages 另口 | **v1 只接 chat completions**；responses/message 后置 | No |
| Image gen `v1/images/generations` | ✅ `OpenAiImageService`（`extraBody` 可塞 vendor 字段） | **最小**：扩现有 `ImageGenerationAdapter` HttpClient（已通）；可选后迁 ai4j | No |
| Image `aspect_ratio` / `resolution` | 无一等字段；`extraBody` 可 | adapter body 透传 draft 参数 | No |
| Image edit（generations + `image`/`images`） | 无一等 edit；`extraBody` 可 | 扩现有 edit 路径；按 model/route 选 grok instance | No |
| Video OpenAI/Chatfire `POST /v1/videos` multipart | ✅ 已用 | 保留 Seedance/chatfire 路径不动 | No |
| Video Grok `POST /v1/videos/generations` + poll `{request_id}` | ❌ create 写死 multipart `/v1/videos`；retrieve 与 create path 耦合 | **zhiying 薄 HttpClient adapter**（或 video gateway 内按 instance 分支） | **可选**，不阻塞 |
| 新 PlatformType「Grok」 | 不需要（OpenAI-compat） | **禁止**为换 baseUrl 加 platform 模块 | No |

## 3. 需要先问用户确认的 ai4j Issue 候选

**无阻塞性必开 Issue。** 设计可在 zhiying 内闭环。

若希望 SDK 长期统一多网关视频，再开 **可选** issue（不挡本方案开工）：

| 标题 | 为什么 | 建议 API 面 |
| --- | --- | --- |
| `OpenAiVideoService` 支持 JSON create path 与 retrieve path 分离 | Grok 类网关是 `POST .../videos/generations`（JSON）+ `GET .../videos/{id}`；现网 Chatfire 是 multipart `POST .../videos`。强行改 `videoUrl` 会弄坏 retrieve | `VideoCreateRequest`：`createPath`/`contentType(json|multipart)`/`bodyMode`；`retrieve` 固定 `{apiHost}v1/videos/{id}`；或 `IVideoService.createJson(base, key, path, body)` |

**不需要 Issue：** image `aspect_ratio`/`image` 一等字段、新 Grok PlatformType、chat 多模态。

## 4. 数据库变更

**Flyway：`V32__grok_provider_catalog.sql`**（当前源码最高 `V31__seed_creative_catalog.sql`）

### 4.1 Platform / Instance / Credential

- `ai_platform`：若无则确保 `platform_code=openai`（已有则跳过）。
- `ai_provider_instance`：
  - `id = grok`（或 `grok-gateway`）
  - `platform_id → openai`
  - `base_url`：**迁移里可写非密钥 baseUrl**（`http://117.55.234.40:8000/`）或留空靠 seeder/admin
  - `enabled = true`（无 key 时也可 instance 启用，credential 稍后配；或 instance 先 enabled、catalog 模型 `enabled=false` 更稳）
- `ai_provider_credential`：
  - **迁移不写密钥**
  - 结构预留：`credential_name=default`, `purpose=general`；可选后续拆 `image`/`video`
  - 密钥来源：Admin 或 `ProviderSeeder` 读 `ZY_LLM_GROK_API_KEY`

### 4.2 Model catalog（placeholder credits，可后调）

| model_id | modality | protocol | provider_instance | enabled 建议 | credit_cost 占位 | min_model_tier |
| --- | --- | --- | --- | --- | --- | --- |
| `grok-4.5` | chat | `openai_chat_completions` | `grok` | false→配 key 后 true | 1 | free/basic 按产品定 |
| `grok-imagine-image` | image | `provider_native` 或 `openai_chat_completions` 无关协议字段；与现网 image 一致用 `provider_native` | `grok` | false 先 | 10 | basic |
| `grok-imagine-video` | video | `provider_native` | `grok` | false 先 | 50 | standard |

`metadata_json` 建议最小：

```json
{
  "upstreamModel": "grok-4.5",
  "composerCapabilities": {
    "supportedOperations": ["generate"],
    "supportedReferenceSlots": ["reference"],
    "supportedGenerationTypes": ["text_to_video", "image_to_video"]
  },
  "image": { "supportsEdit": true, "paramStyle": "aspect_ratio_resolution" },
  "video": { "createPath": "v1/videos/generations", "pollPath": "v1/videos/{id}" }
}
```

### 4.3 Routes / capabilities / pricing

- 每模型 `ai_model_route`：`modality` text|image|video × `operation=generate`（image 可加 `edit`）→ `provider_instance_id=grok`，`credential_id` 可空（走 instance 默认 credential）。
- `ai_model_capability`：image `generate`(+`edit`)；video `generate` + generationType；chat `generate`。
- `ai_model_pricing`：从 catalog `credit_cost` 回填一行 `operation=generate`。

### 4.4 Seeder 增量（代码，非 SQL 密钥）

`ProviderSeeder` 增加一行：

| instance | platformCode | base env | key env |
| --- | --- | --- | --- |
| `grok` | `openai` | `ZY_LLM_GROK_BASE_URL` | `ZY_LLM_GROK_API_KEY` |

注意：现 seeder **仅空表全量 seed**；已有环境靠 **Admin API 或 V32 SQL instance + Admin 填 key**，不要假设 seeder 会补 grok。

## 5. 后端实现切片（有序）

原则：**复用 ProviderResolver + 现有 adapter 边界**；禁止平行第二套 Composer/计费；Grok 与 chatfire/happyapi **并存**。

### S1 — 配置面与密钥面（无业务流量）

- **改**：`ProviderSeeder.java`、`.env.example`、`application.yml` 注释占位、`V32__grok_provider_catalog.sql`
- **验收**：migrate 成功；Admin 可见 grok instance/models（disabled ok）；无明文 key 进 git；配 key 后 `ProviderResolver.lookup("grok")` = OK

### S2 — 解析去硬编码（image/video 选路）

- **改**：
  - `ImageGenerationAdapter`：`generate/edit` 优先 `providerResolver.resolveFor(modelId, "image", op, purpose)`，失败再回落旧 instance id（happyapi-image/chatfire）以保兼容
  - `VideoGenerationAdapter` / `VideoGenerationPortAdapter`：按 model/route 解析 instance；**不要**全局改成只认 grok
- **验收**：catalog 指向 grok 时打到 grok baseUrl；seedance 仍走 chatfire

### S3 — Image：Grok gen + edit 字段

- **改**：`ImageGenerationAdapter`
  - body：`model,prompt,n,response_format`
  - 透传：`aspect_ratio`、`resolution`（有则写；保留 `size` 兼容旧上游）
  - edit：`image` 或 `images`（单/多参考）
  - 仍 `data[].url|b64_json` → `StorageService`
- **验收**：curl/standalone `POST /api/v1/generation/images` 用 `grok-imagine-image` 返回 storageUri；edit 带参考图成功

### S4 — Video：Grok JSON generations 薄适配（与 Chatfire 分流）

- **改**（最小二选一，推荐 A）：
  - **A.** `VideoGenerationAdapter` 内 `if (isGrokJsonVideo(instance/metadata))` → HttpClient  
    `POST {base}v1/videos/generations` JSON：`model,prompt,duration,aspect_ratio,resolution,image,reference_images`  
    poll：`GET {base}v1/videos/{request_id}`  
    否则保留 ai4j multipart Chatfire
  - **B.** 新 `GrokVideoGenerationAdapter` + Port 选择器（仅当 A 膨胀时）
- **改**：submit 使用 **catalog/上游 model 名**，去掉「永远 defaultVideoModel」对 grok 的误用；chatfire 可继续 default
- **验收**：创建 task model=`grok-imagine-video` → 有 `providerTaskId` → poll 到成功 URL；seedance 回归不挂

### S5 — Agent / Composer 文本：`grok-4.5`

- **改**：catalog 启用后，agent openSession 允许该 model；`StudioReactAgentGateway` 已支持 openai chat → 通常 **零/极少代码**
- vision：确认消息链路能带 `image_url`（ai4j 已有）；FE 若已支持贴图则只做联调
- **验收**：Studio 选 `grok-4.5` 能流式对话；无 key/disabled 时明确错误

### S6 — GEN-02 Composer 媒体真通路（Grok 的产品出口）

- **改**：`ComposerGenerationCaseImpl` + worker
  1. submit 放行 `image/generate`、`image/edit`（有 ref）、`video/generate`
  2. process：image → `ImageGenerationPort`；video → 编排现有 `GenerationTask`（推荐）或直调 video adapter
  3. **storageUri → 项目 Asset 登记** → `result.assetIds`
  4. freeze/settle/refund 复用 text 计费边界
- **验收**：画布 image/video 节点 quote→submit→poll→节点出现媒体；失败退款

### S7 — 契约与集成事实

- **改**：`harness/standards/contracts/`（composer/generation 若有字段）、`harness/context/integrations/` 记 Grok 网关形状与 env 名
- **验收**：`ha check` 不因文档漂移红；无密钥入库

**建议合并节奏：** S1+S2 → S3+S5 → S4 → S6（S6 可与 S3/S4 并行设计，但依赖选路与 Asset 闭环）→ S7。

## 6. 前端实现切片

| 切片 | 做什么 | 文件触点（已有） | 验收 |
| --- | --- | --- | --- |
| F1 Admin | 配 grok baseUrl/key；启用三模型；routes/capabilities 可编 | `web/app/admin/providers/*`、`admin/models/*`、`web/lib/zhiying/admin/*` | Admin 列表可见；无 key 回显 |
| F2 目录露出 | `listComposerModels(modality)` 拉到 grok 模型；modality 过滤已有 | `node-local-composer.tsx`、`composer-client.ts` | image/video/text 下拉出现对应 grok 模型 |
| F3 参数映射 | image：`aspect_ratio`/`resolution`/`n`；video：duration/ratio/resolution/参考槽 | composer draft `parameters.image|video` | 发出的 draft 与后端 mapping 一致 |
| F4 媒体回写 | 依赖 S6：`assetIds` → `hydrateSubmissionMedia` | `use-composer-generation.ts`、`canvas-node-media-actions.ts` | 成功节点有 deliveryUrl 预览 |
| F5 Agent 模型 | Studio 模型列表含 `grok-4.5`（catalog enabled） | studio models API 消费侧 | 可切换并聊天 |

**前端默认少写代码：** Admin 配通 + 后端 submit 放开后，列表与回写多半已通；只补参数字段与文案。不新造 provider UI。

## 7. 与 GEN-02（媒体 submit 假）关系

```
GEN-02 缺口 = submit 闸门 + process 分支 + Asset 登记 + assetIds
Grok 接入  = 新上游实例 + image/video 选路 +（视频 JSON 协议）

二者相交：
- 只做 Grok catalog/adapter、不做 GEN-02 → Admin/standalone 能打通，画布仍 422
- 只做 GEN-02、仍写死 happyapi/chatfire → 画布能出图/视频，但上不了 Grok
- 正确顺序：S2 选路 → S3/S4 上游 → S6 Composer 闭环 → 画布可选 Grok 出片
```

**Grok 是 GEN-02 的第一家可切换媒体上游之一**；GEN-02 的抽象应是 Port + catalog，而不是 `if (grok)`。

## 8. 验收清单（浏览器 + API）

**安全**

- [ ] `git grep -iE 'api[_-]?key|Bearer ' ` 无真实 key
- [ ] Admin GET provider 无明文 key
- [ ] 错误日志无 Authorization 头

**API**

- [ ] `lookup(grok)` 配 key 后 OK；disabled 不回落 env
- [ ] Chat：agent/composer text，`model=grok-4.5` 200/SSE
- [ ] Image gen：`grok-imagine-image` → storageUri/asset
- [ ] Image edit：带 image 参考 → 新图
- [ ] Video：submit → `providerTaskId` → poll completed → video URL/asset
- [ ] 回归：seedance/chatfire、happyapi-image 旧路径仍可用
- [ ] Composer：image/video submit ≠ 422；成功 `result.assetIds[]` 非空；失败退款

**浏览器**

- [ ] Admin 启用模型后，画布 image/video composer 能选 Grok 模型
- [ ] 出图/出视频节点预览正常（非仅 status success）
- [ ] Agent 选 grok-4.5 对话正常；余额/积分扣减可解释

**命令门**

- [ ] `mvn test -f backend/pom.xml`（至少 adapter/composer 相关）
- [ ] 若动前端：`npm run lint --prefix web` + `npm run build --prefix web`

## 9. 风险与不做

**风险**

- 视频协议误判：若网关实际兼容 Chatfire `/v1/videos`，S4 可退化复用 ai4j；**先用一次真实 curl 定案**再写分支。
- instance 硬编码残留：只加 grok 分支不抽 `resolveFor` → 下家模型继续复制粘贴。
- Composer 只接 Grok 不接 Asset → FE 永远 hydr 失败。
- catalog 默认 enabled=true 但无 key → 用户侧大面积 `provider_unusable`；**先 false 后开**.
- master key 未轮换/未配置 → credential UNUSABLE。
- 网关 HTTP 明文 IP：仅内网/VPN；公网应 TLS 反代（部署问题，不挡开发）。

**不做（YAGNI）**

- 新 `PlatformType.GROK` / 新 ai4j provider 模块
- 为 Grok 单开计费表或绕过 freeze/settle
- Composer 内复制一套 generation-tasks UI
- 一次重写 ImageAdapter 全迁 ai4j（可后做）
- 强制 responses/message 双协议（chat 够用）
- Kling 真适配、音频、流式出图（非本里程碑）
- 在迁移 SQL 写入 API Key

## 10. 建议的 HA task 树

**Parent：** `Grok 网关接入（OpenAI-compat instance + 画布媒体出口）`

| # | Child title |
| --- | --- |
| 1 | `V32 种子：grok instance/catalog/route/capability/pricing（无密钥）` |
| 2 | `ProviderSeeder + .env.example + Admin 凭证接通验收` |
| 3 | `Image/Video/Text 选路去硬编码（resolveFor + 旧 instance 回落）` |
| 4 | `ImageGenerationAdapter：grok 字段（aspect_ratio/resolution/edit image）` |
| 5 | `Video：Grok JSON /videos/generations + poll 与 Chatfire 分流` |
| 6 | `Agent/Composer 文本启用 grok-4.5 联调` |
| 7 | `GEN-02：Composer image/video submit + Asset 登记 + assetIds` |
| 8 | `前端：模型露出/参数草稿/画布回写冒烟` |
| 9 | `契约与 integrations 文档 + 安全与回归验收` |

**依赖：** 1–2 → 3 → (4∥5∥6) → 7 → 8 → 9  
**决策点（可选 ha decision）：** 视频是否确认 JSON `/videos/generations`（决定 S4 形态）；Composer 视频走 GenerationTask 编排 vs 直调 adapter（推荐编排）。

---

**skipped:** ai4j 视频 SDK 改造、Image 全量迁 ai4j、responses/message。  
**add when:** 多家网关重复同一 JSON video 形状，或 image HttpClient 维护成本明显高于 ai4j `extraBody`。