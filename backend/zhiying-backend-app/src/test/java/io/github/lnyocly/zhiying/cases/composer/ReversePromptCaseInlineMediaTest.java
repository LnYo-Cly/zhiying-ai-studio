package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicReference;

import javax.imageio.ImageIO;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * E7 负对照：两个视觉 case 在没有 presigned URL 时把存储字节内联给外部模型，
 * 必须经过统一的「大图压缩 + 真实 MIME」处理，不得写死 image/jpeg、不得原样发大图。
 * 通过本地 HTTP 桩捕获真正发给 /v1/chat/completions 的请求体，而非调用待新增的私有方法。
 *
 * <p>类名以 ReversePromptCase 开头以纳入契约的 -Dtest=ReversePrompt* 验证门；
 * 同一套 HTTP 桩同时覆盖 ShotListParseCaseImpl，避免复制一份桩。
 */
class ReversePromptCaseInlineMediaTest {

    /** 与 ComposerMediaGenerator 既有编辑源图阈值一致；此处独立写死以在未改代码上仍能编译并给出行为失败。 */
    private static final int LIMIT_BYTES = 300 * 1024;

    private final ObjectMapper mapper = new ObjectMapper();
    private HttpServer server;
    private final AtomicReference<String> requestBody = new AtomicReference<>();
    private final AtomicReference<String> authHeader = new AtomicReference<>();
    private String baseUrl;

    @BeforeEach
    void startStub() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/chat/completions", exchange -> {
            authHeader.set(exchange.getRequestHeaders().getFirst("Authorization"));
            requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            // 分镜解析的 INSTRUCTION 含 shotSize；反推提示词没有。据此回不同的模型文本。
            String content = requestBody.get().contains("shotSize") ? SHOT_LIST_JSON : "一段提示词";
            String json = "{\"choices\":[{\"message\":{\"content\":"
                    + quote(content) + "}}]}";
            byte[] response = json.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            exchange.getResponseBody().write(response);
            exchange.close();
        });
        server.start();
        baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void stopStub() {
        if (server != null) server.stop(0);
    }

    @Test
    void reversePromptCompressesLargePngAndLabelsItJpeg() throws Exception {
        byte[] png = png(1400, 900, true);
        assertTrue(png.length > LIMIT_BYTES, "测试图必须超过压缩阈值");

        new ReversePromptCase(mapper, storage(png, "image/png"), baseUrl, "key", "model")
                .reverse(new ReversePromptCase.ReverseRequest("storage://p/a.png", null, "image"));

        String url = mediaUrl("image_url");
        assertTrue(url.startsWith("data:image/jpeg;base64,"), "超限大图应重编码为 JPEG，实际: " + prefix(url));
        assertTrue(decodedLength(url) < png.length / 2, "压缩后应显著小于原图: " + decodedLength(url) + " vs " + png.length);
    }

    @Test
    void reversePromptKeepsSmallPngMime() throws Exception {
        byte[] png = png(16, 16, false);

        new ReversePromptCase(mapper, storage(png, "image/png"), baseUrl, "key", "model")
                .reverse(new ReversePromptCase.ReverseRequest("storage://p/a.png", null, "image"));

        String url = mediaUrl("image_url");
        assertTrue(url.startsWith("data:image/png;base64,"), "小 PNG 不得被错标为 jpeg，实际: " + prefix(url));
        assertEquals(png.length, decodedLength(url), "小图不得改动原字节");
    }

    @Test
    void shotListParseCompressesLargePngAndKeepsSmallPngMime() throws Exception {
        byte[] big = png(1400, 900, true);
        new ShotListParseCaseImpl(mapper, storage(big, "image/png"), baseUrl, "key", "model")
                .parse(new IShotListParseCase.ShotListRequest("storage://p/a.png", null, "image"));
        String bigUrl = mediaUrl("image_url");
        assertTrue(bigUrl.startsWith("data:image/jpeg;base64,"), "分镜解析超限大图应压缩为 JPEG，实际: " + prefix(bigUrl));
        assertTrue(decodedLength(bigUrl) < big.length / 2, "分镜解析压缩后应显著小于原图");

        byte[] small = png(16, 16, false);
        new ShotListParseCaseImpl(mapper, storage(small, "image/png"), baseUrl, "key", "model")
                .parse(new IShotListParseCase.ShotListRequest("storage://p/b.png", null, "image"));
        assertTrue(mediaUrl("image_url").startsWith("data:image/png;base64,"), "分镜解析小 PNG 不得错标 MIME");
    }

    @Test
    void sharedDataUriCompressesLargePngAndPreservesSmallPngMime() throws Exception {
        // Recurrence gate ③：共享静态方法本身锁住「大图压缩为 jpeg / 小图保留 png」。
        byte[] big = png(1400, 900, true);
        String bigUri = VisionMediaDataUri.dataUri(new StorageService.StoredContent(big, "image/png"), "image/png");
        assertTrue(bigUri.startsWith("data:image/jpeg;base64,"));
        assertTrue(decodedLength(bigUri) < big.length / 2);

        byte[] small = png(16, 16, false);
        String smallUri = VisionMediaDataUri.dataUri(new StorageService.StoredContent(small, "image/webp"), "image/png");
        assertTrue(smallUri.startsWith("data:image/webp;base64,"), "真实 contentType 优先，不得兜底成 png");
        assertEquals(small.length, decodedLength(smallUri));

        // 生图编辑复用同一方法：delegation 不能改变行为。
        assertEquals(bigUri, ComposerMediaGenerator.editSourceDataUri(
                new StorageService.StoredContent(big, "image/png")));
    }

    @Test
    void largeTransparentPngWithinMaxEdgeStillProducesDecodableJpeg() throws Exception {
        // ImageIO 的 jpg writer 不接受带 alpha 的图：未缩放的 ARGB 大图曾写出空字节，得到空 data URL。
        BufferedImage argb = new BufferedImage(800, 800, BufferedImage.TYPE_INT_ARGB);
        java.util.Random random = new java.util.Random(11);
        for (int y = 0; y < 800; y++) {
            for (int x = 0; x < 800; x++) {
                argb.setRGB(x, y, random.nextInt());
            }
        }
        ByteArrayOutputStream raw = new ByteArrayOutputStream();
        ImageIO.write(argb, "png", raw);
        byte[] big = raw.toByteArray();
        assertTrue(big.length > LIMIT_BYTES);

        String uri = VisionMediaDataUri.dataUri(new StorageService.StoredContent(big, "image/png"), "image/png");
        assertTrue(uri.startsWith("data:image/jpeg;base64,"), prefix(uri));
        BufferedImage decoded = ImageIO.read(new java.io.ByteArrayInputStream(
                Base64.getDecoder().decode(uri.substring(uri.indexOf("base64,") + 7))));
        assertTrue(decoded != null && decoded.getWidth() == 800, "压缩结果必须是可解码的 JPEG");
    }

    @Test
    void videoInlinePathStaysUnchangedWithVideoMime() throws Exception {
        byte[] video = new byte[1024];
        new ReversePromptCase(mapper, storage(video, "video/mp4"), baseUrl, "key", "model")
                .reverse(new ReversePromptCase.ReverseRequest("storage://p/a.mp4", null, "video"));

        String url = mediaUrl("video_url");
        assertTrue(url.startsWith("data:video/mp4;base64,"), "视频内联路径不得改，实际: " + prefix(url));
        assertEquals(video.length, decodedLength(url), "视频字节不得被压缩或改写");
    }

    @Test
    void presignedAndPublicUrlStillPassThrough() throws Exception {
        StorageService presigning = new StubStorage(new byte[]{1, 2, 3}, "image/png") {
            @Override
            public String presignGetUrl(String storageUri, Duration ttl) {
                return "https://cdn.example/presigned.png";
            }
        };
        new ReversePromptCase(mapper, presigning, baseUrl, "key", "model")
                .reverse(new ReversePromptCase.ReverseRequest("storage://p/a.png", null, "image"));
        assertEquals("https://cdn.example/presigned.png", mediaUrl("image_url"));

        new ReversePromptCase(mapper, storage(new byte[]{1}, "image/png"), baseUrl, "key", "model")
                .reverse(new ReversePromptCase.ReverseRequest(null, "https://cdn.example/public.png", "image"));
        assertEquals("https://cdn.example/public.png", mediaUrl("image_url"));
    }

    @Test
    void providerResolverOverridesFallbackAndPassesUserIdForByok() {
        AtomicReference<String> seenProviderId = new AtomicReference<>();
        AtomicReference<String> seenUserId = new AtomicReference<>();
        ProviderResolver resolver = new ProviderResolver() {
            @Override
            public ResolvedProvider resolve(String providerId) {
                return null;
            }

            @Override
            public Lookup lookup(String providerId, String userId) {
                seenProviderId.set(providerId);
                seenUserId.set(userId);
                return Lookup.ok(new ResolvedProvider(providerId, "openai", baseUrl + "/", "byok-secret", "custom", "user:" + userId));
            }
        };
        CurrentUserPort user = () -> "usr_byok";

        String prompt = new ReversePromptCase(mapper, storage(new byte[]{1}, "image/png"), resolver, user,
                "vision-custom", "https://unused.invalid", "env-key", "model")
                .reverse(new ReversePromptCase.ReverseRequest(null, "https://cdn.example/public.png", "image"));

        assertEquals("一段提示词", prompt);
        assertEquals("vision-custom", seenProviderId.get());
        assertEquals("usr_byok", seenUserId.get());
        assertEquals("Bearer byok-secret", authHeader.get());
    }

    @Test
    void disabledProviderBlocksEnvFallback() {
        ProviderResolver disabled = new ProviderResolver() {
            @Override
            public ResolvedProvider resolve(String providerId) {
                return null;
            }

            @Override
            public Lookup lookup(String providerId, String userId) {
                return Lookup.disabled();
            }
        };

        ShotListParseCaseImpl shotList = new ShotListParseCaseImpl(mapper, storage(new byte[]{1}, "image/png"),
                disabled, () -> "usr_a", "agnes", baseUrl, "env-key", "model");
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> shotList.parse(new IShotListParseCase.ShotListRequest(null, "https://cdn.example/v.mp4", "video")));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, problem.status());
        assertEquals("shot_list_unconfigured", problem.code());
    }

    @Test
    void missingProviderRowFallsBackToBootstrapEnv() {
        ProviderResolver missing = new ProviderResolver() {
            @Override
            public ResolvedProvider resolve(String providerId) {
                return null;
            }

            @Override
            public Lookup lookup(String providerId, String userId) {
                return Lookup.missing();
            }
        };

        IShotListParseCase.ShotListResult result = new ShotListParseCaseImpl(mapper, storage(new byte[]{1}, "image/png"),
                missing, () -> "usr_a", "agnes", baseUrl, "bootstrap-key", "model")
                .parse(new IShotListParseCase.ShotListRequest(null, "https://cdn.example/v.mp4", "video"));
        assertEquals(1, result.shots().size());
        assertEquals("Bearer bootstrap-key", authHeader.get());
    }

    @Test
    void storageUriRequiresAssetAccessAndRejectsMalformedPublicUrl() throws Exception {
        byte[] small = png(16, 16, false);
        AtomicReference<Boolean> readCalled = new AtomicReference<>(false);
        StorageService spyStorage = new StubStorage(small, "image/png") {
            @Override
            public StoredContent read(String storageUri) {
                readCalled.set(true);
                return super.read(storageUri);
            }
        };
        AssetRepository acl = new AssetRepository() {
            @Override public java.util.List<AssetEntity> listByProject(String p, String u) { return java.util.List.of(); }
            @Override public AssetEntity findOwned(String p, String a, String u) { return null; }
            @Override public int insert(AssetEntity asset) { return 0; }
            @Override public int updateOwned(AssetEntity asset) { return 0; }
            @Override public int softDeleteOwned(String p, String a, String u, java.time.Instant d, java.time.Instant up) { return 0; }
            @Override public boolean canReadStorageUri(String userId, String storageUri) {
                return "usr_owner".equals(userId) && "storage://p/owned.png".equals(storageUri);
            }
        };

        ReversePromptCase outsiderReverse = new ReversePromptCase(
                mapper, spyStorage, acl, null, () -> "usr_stranger", "agnes", baseUrl, "key", "model");
        ApiProblem deniedReverse = assertThrows(ApiProblem.class,
                () -> outsiderReverse.reverse(new ReversePromptCase.ReverseRequest("storage://p/owned.png", null, "image")));
        assertEquals(HttpStatus.NOT_FOUND, deniedReverse.status());
        assertEquals("asset_not_found", deniedReverse.code());
        assertEquals(false, readCalled.get(), "无权读取的 storageUri 不得触碰底层存储");

        ShotListParseCaseImpl outsiderShotList = new ShotListParseCaseImpl(
                mapper, spyStorage, acl, null, () -> "usr_stranger", "agnes", baseUrl, "key", "model");
        ApiProblem deniedShotList = assertThrows(ApiProblem.class,
                () -> outsiderShotList.parse(new IShotListParseCase.ShotListRequest("storage://p/owned.png", null, "image")));
        assertEquals(HttpStatus.NOT_FOUND, deniedShotList.status());
        assertEquals("asset_not_found", deniedShotList.code());

        // 合法成员可读自己的 storageUri
        ReversePromptCase ownerReverse = new ReversePromptCase(
                mapper, spyStorage, acl, null, () -> "usr_owner", "agnes", baseUrl, "key", "model");
        assertEquals("一段提示词", ownerReverse.reverse(new ReversePromptCase.ReverseRequest("storage://p/owned.png", null, "image")));
        assertEquals(true, readCalled.get());

        // 非法公网 URL 前缀（如 httpfoo / ftp://）一律 400
        for (String badUrl : new String[]{"httpfoo", "ftp://cdn.example/a.png", "https://"}) {
            ApiProblem bad = assertThrows(ApiProblem.class,
                    () -> ownerReverse.reverse(new ReversePromptCase.ReverseRequest(null, badUrl, "image")));
            assertEquals(HttpStatus.BAD_REQUEST, bad.status());
            assertEquals("invalid_request", bad.code());
        }
    }

    private String mediaUrl(String field) throws Exception {
        JsonNode content = mapper.readTree(requestBody.get()).path("messages").path(0).path("content");
        for (JsonNode part : content) {
            if (part.path("type").asText().equals(field)) {
                return part.path(field).path("url").asText();
            }
        }
        throw new AssertionError("请求体中没有 " + field + ": " + requestBody.get());
    }

    private static final String SHOT_LIST_JSON = "[{\"visual\":\"雨中对峙\",\"title\":\"雨中对峙\"}]";

    /** 把文本嵌进 JSON 字符串字面量（仅替换反斜杠、引号与控制字符）。 */
    private static String quote(String value) {
        StringBuilder out = new StringBuilder("\"");
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '"' || c == '\\') out.append('\\').append(c);
            else if (c == '\n') out.append("\\n");
            else if (c == '\r') out.append("\\r");
            else if (c == '\t') out.append("\\t");
            else out.append(c);
        }
        return out.append('"').toString();
    }

    private static String prefix(String url) {
        return url.substring(0, Math.min(40, url.length()));
    }

    private static int decodedLength(String url) {
        return Base64.getDecoder().decode(url.substring(url.indexOf("base64,") + 7)).length;
    }

    private static StorageService storage(byte[] bytes, String mime) {
        return new StubStorage(bytes, mime);
    }

    /** 生成真实可解码的 PNG；noise=true 时尺寸大且内容随机，确保超过 300KB 阈值。 */
    private static byte[] png(int width, int height, boolean noise) throws Exception {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, width, height);
        if (noise) {
            java.util.Random random = new java.util.Random(7);
            for (int y = 0; y < height; y++) {
                for (int x = 0; x < width; x++) {
                    image.setRGB(x, y, random.nextInt(0xFFFFFF));
                }
            }
        }
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    /** 最小 StorageService 桩：presigned 默认返回 null，强制走内联路径。 */
    private static class StubStorage implements StorageService {
        private final byte[] bytes;
        private final String mime;

        StubStorage(byte[] bytes, String mime) {
            this.bytes = bytes;
            this.mime = mime;
        }

        @Override
        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            throw new UnsupportedOperationException();
        }

        @Override
        public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) {
            throw new UnsupportedOperationException();
        }

        @Override
        public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) {
            throw new UnsupportedOperationException();
        }

        @Override
        public StoredContent read(String storageUri) {
            return new StoredContent(bytes, mime);
        }

        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        @Override
        public void delete(String storageUri) {
        }
    }
}
