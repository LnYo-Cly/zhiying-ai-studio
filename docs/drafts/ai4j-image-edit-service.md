# ai4j 增强：图片编辑 / 图生图（Image Edit）

> 状态：草案（2026-07-27）
> 背景：Chatfire 中转站支持在 `/v1/images/generations` 请求体中传入 `image` 字段做图生图，以及 `/v1/images/edits` 做图片编辑。ai4j 2.4.2 的 `ImageGeneration` 实体缺少 `image`/`mask` 字段，`IImageService` 缺少 `edit` 方法。

---

## 1. 问题

ai4j 已有：
- `IImageService.generate(baseUrl, apiKey, ImageGeneration)` — 文生图
- `ImageGeneration` 实体：model, prompt, n, size, quality, responseFormat, extraBody(Map)

ai4j 缺少：
- `ImageGeneration.image` 字段 — 用于传入参考图（base64 或 URL），实现图生图
- `ImageGeneration.mask` 字段 — 用于 inpainting（指定编辑区域）
- `IImageService.edit(baseUrl, apiKey, ImageEditRequest)` — 图片编辑方法

**当前临时方案**：通过 `extraBody("image", sourceImage)` 传参。可行但不规范。

## 2. 建议的 SDK 设计

### 2.1 ImageGeneration 增加字段

```java
public class ImageGeneration {
    // 现有字段...
    private String model;
    private String prompt;
    private Integer n;
    private String size;
    // ...

    // 新增字段
    private String image;           // 图生图：base64 或 URL
    private String mask;            // Inpainting：蒙版图 base64
}
```

### 2.2 IImageService 增加 edit 方法

```java
public interface IImageService {
    // 现有方法
    ImageGenerationResponse generate(String baseUrl, String apiKey, ImageGeneration request) throws Exception;

    // 新增：图片编辑（图生图、inpainting、outpainting 统一走这个）
    ImageGenerationResponse edit(String baseUrl, String apiKey, ImageGeneration request) throws Exception;
    ImageGenerationResponse edit(ImageGeneration request) throws Exception;
}
```

### 2.3 OpenAiImageService 实现思路

- `generate`：POST `/v1/images/generations`（现有，不变）
- `edit`：
  - 如果 `request.image` 为空 → 等同于 generate
  - 如果有 image 无 mask → POST `/v1/images/generations` 带 `image` 字段（Chatfire 风格）
  - 如果有 image + mask → POST `/v1/images/edits`（OpenAI 标准编辑接口）

### 2.4 协议参考

**Chatfire 图生图（已实测确认支持）**：
```
POST /v1/images/generations
{
  "model": "gemini-2.5-flash-image-preview",
  "prompt": "扩展画面边界，保持风格一致",
  "image": "data:image/png;base64,iVBOR...",
  "n": 1,
  "size": "1024x1024"
}
```

**OpenAI 标准编辑接口**：
```
POST /v1/images/edits  (multipart/form-data)
image: (file)
mask: (file, optional)
prompt: "edit description"
model: "dall-e-2"
n: 1
size: "1024x1024"
```

## 3. 替换计划

SDK 实现后，应用层 `ImageGenerationAdapter` 的变更：
```java
// 现在（extraBody hack）
ImageGeneration req = ImageGeneration.builder()
    .extraBody("image", sourceBase64)
    .build();

// SDK 实现后
ImageGeneration req = ImageGeneration.builder()
    .image(sourceBase64)
    .build();
imageService.edit(baseUrl, apiKey, req);
```
