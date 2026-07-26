# ai4j 增强：Ark 异步视频生成服务

> **状态**：草案（2026-07-27）
> **背景**：知影项目通过 Chatfire 中转接入 Doubao-Seedance 视频生成，发现 ai4j 2.4.2 覆盖了 Ark 风格的 Chat / Image / Responses / Rerank，但**缺少 Ark 风格的视频生成服务**。当前用 JDK HttpClient 在应用层自行实现（`VideoGenerationAdapter`），本文件描述 SDK 侧应如何补充，以便后续直接升级替换。

---

## 1. 问题

ai4j 已有的视频能力是 `OpenAiVideoService`，实现 `IVideoService` 接口，对接 OpenAI 风格端点：

```
POST /v1/videos        → { "id": "...", "status": "queued" }
GET  /v1/videos/{id}   → { "id": "...", "status": "succeeded", "video_url": "..." }
```

火山方舟（Ark）的异步内容生成协议**端点路径和响应结构完全不同**：

```
POST /api/v3/contents/generations/tasks
     → { "id": "cgt-20260726224946-v4gfp" }

GET  /api/v3/contents/generations/tasks/{id}
     → { "status": "succeeded",
         "content": { "video_url": "https://...mp4?...(签名24h过期)" },
         "usage": { "completion_tokens": 87300 },
         "resolution": "720p", "ratio": "16:9",
         "duration": 4, "framespersecond": 24 }
```

两个协议无法共用同一个 `IVideoService` 实现——请求体、响应体、状态机都不同。

---

## 2. 建议的 SDK 设计

### 2.1 新增类

```
io.github.lnyocly.ai4j.platform.doubao.video.ArkVideoService         // implements IVideoService
io.github.lnyocly.ai4j.platform.doubao.video.entity.ArkVideoTask       // 请求体
io.github.lnyocly.ai4j.platform.doubao.video.entity.ArkVideoTaskResponse  // 响应体
```

### 2.2 ArkVideoService API

```java
package io.github.lnyocly.ai4j.platform.doubao.video;

public class ArkVideoService implements IVideoService {

    public ArkVideoService(Configuration configuration) { ... }

    // 创建异步任务
    public ArkVideoTaskResponse createTask(String baseUrl, String apiKey, ArkVideoTask request) throws Exception;

    // 查询任务状态
    public ArkVideoTaskResponse retrieveTask(String baseUrl, String apiKey, String taskId) throws Exception;

    // 适配 IVideoService 接口（内部调 createTask + 同步等待，或直接抛 UnsupportedOperation）
    @Override
    public VideoResponse create(String baseUrl, String apiKey, VideoCreateRequest request) throws Exception;

    @Override
    public VideoResponse retrieve(String baseUrl, String apiKey, String taskId) throws Exception;
}
```

### 2.3 ArkVideoTask（请求体）

```java
public class ArkVideoTask {
    private String model;        // "doubao-seedance-1-0-pro-fast_4s_480p"
    private List<Content> content;  // [{ "type": "text", "text": "prompt --duration 4 --ratio 16:9" }]
    // 可选：generate_audio, draft, priority, service_tier
}
```

### 2.4 ArkVideoTaskResponse（响应体）

```java
public class ArkVideoTaskResponse {
    private String id;           // "cgt-..."
    private String model;        // 实际使用的模型（可能与请求不同，如 pro→1-5-pro）
    private String status;       // "queued" | "running" | "succeeded" | "failed"
    private ArkContent content;  // { "video_url": "..." }（succeeded 时有值）
    private ArkUsage usage;      // { "completion_tokens": N, "total_tokens": N }
    private String resolution;   // "720p"
    private String ratio;        // "16:9"
    private Integer duration;     // 秒
    private Integer framespersecond;
    private Long created_at;
    private Long updated_at;
}
```

### 2.5 DoubaoConfig 增加视频 URL

```java
// 现有
private String chatCompletionUrl;
private String imageGenerationUrl;
private String responsesUrl;

// 新增
private String videoTaskUrl;   // 默认 "api/v3/contents/generations/tasks"
```

### 2.6 Configuration 注册

```java
Configuration configuration = new Configuration();
DoubaoConfig doubaoConfig = new DoubaoConfig();
doubaoConfig.setApiHost("https://ark.cn-beijing.volces.com/");
doubaoConfig.setApiKey("xxx");
configuration.setDoubaoConfig(doubaoConfig);

ArkVideoService videoService = new ArkVideoService(configuration);
```

---

## 3. 协议参考（实测 2026-07-26，Chatfire 中转）

### 3.1 创建任务

```
POST {base}api/v3/contents/generations/tasks
Authorization: Bearer {apiKey}
Content-Type: application/json

{
  "model": "doubao-seedance-1-0-pro-fast_4s_480p",
  "content": [{ "type": "text", "text": "雨夜霓虹街道主角回头 --duration 4 --ratio 16:9" }]
}

→ 200 OK
{
  "id": "cgt-20260726224946-v4gfp"
}
```

### 3.2 查询任务

```
GET {base}api/v3/contents/generations/tasks/{id}
Authorization: Bearer {apiKey}

→ 200 OK (运行中)
{
  "id": "cgt-...",
  "status": "running",
  "created_at": 1785077386,
  "updated_at": 1785077386
}

→ 200 OK (成功)
{
  "id": "cgt-...",
  "status": "succeeded",
  "content": {
    "video_url": "https://ark-content-generation-cn-beijing.tos-cn-beijing.volces.com/.../xxx.mp4?X-Tos-Algorithm=..."
  },
  "usage": { "completion_tokens": 87300, "total_tokens": 87300 },
  "resolution": "720p",
  "ratio": "16:9",
  "duration": 4,
  "framespersecond": 24
}
```

### 3.3 注意事项

- `content.video_url` 是火山 TOS 签名 URL，**24 小时过期**（`X-Tos-Expires=86400`）。下游必须在此之前下载并转存。
- `seconds` 在 OpenAI 风格端点（`/v1/videos`）必须是字符串（Chatfire 返回 `cannot unmarshal number into ... of type string`），但在 Ark 风格端点 `--duration` 写在 prompt 文本里。
- Chatfire 中转站对同一个模型同时暴露了 `/v1/videos`（OpenAI 风格）和 `/api/v3/contents/generations/tasks`（Ark 风格），但 `/v1/videos` 返回的响应**不包含 task id**（`{"object":"image","status":"queued"}`），无法轮询，所以必须用 Ark 风格端点。
- 直接用火山方舟（`ark.cn-beijing.volces.com`）时协议完全相同，Chatfire 只是透明转发。

---

## 4. 替换计划

SDK 实现 `ArkVideoService` 后，应用层 `VideoGenerationAdapter` 的变更：

```java
// 现在（JDK HttpClient 手写）
@Component
public class VideoGenerationAdapter {
    private final HttpClient httpClient;
    public ProviderTaskStatus poll(GenerationTask task) {
        // 手写 HTTP 调用 /api/v3/contents/generations/tasks/{id}
    }
}

// SDK 实现后（替换为一行）
@Component
public class VideoGenerationAdapter {
    private final ArkVideoService arkVideoService;
    public ProviderTaskStatus poll(GenerationTask task) {
        ArkVideoTaskResponse resp = arkVideoService.retrieveTask(baseUrl, apiKey, task.providerTaskId());
        return new ProviderTaskStatus(resp.getStatus(), resp.getContent().getVideoUrl(), null);
    }
}
```

改动面：构造器注入 `ArkVideoService`，`submit()` 和 `poll()` 各减少约 15 行 HTTP/JSON 手写代码。
