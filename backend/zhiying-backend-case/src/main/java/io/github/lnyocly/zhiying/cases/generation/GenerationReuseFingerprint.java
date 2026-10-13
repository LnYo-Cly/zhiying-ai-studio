package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Optional;

/**
 * W4b 生成产物复用指纹:只收真正进入生成调用的输入,命中即可跳过队列与外部 provider。
 *
 * <p>指纹域与 {@code VideoGenerationAdapter#submit} 实际读取的字段一一对应:model、prompt、
 * targetSeconds、aspectRatio、resolution、candidateCount(响应承诺的候选数)与
 * references 的有序内容身份。references 保序——first_frame/last_frame 的匹配顺序会改变
 * 上游入参。包内其余字段(shot.id/title、characters、scene、continuity、composerSubmissionId
 * 等)不参与生成调用,放进指纹只会让同语义请求击穿复用。
 *
 * <p>输入引用以「归属资产的内容哈希」入指纹,而不是投递 URL 或对象 key:URL 会过期、
 * 换 key 上传会击穿同内容。哈希由 {@link ReferenceContentHashResolver} 在服务端按归属解析,
 * 客户端提交的 assetId 只作为解析入口,解析不出来(缺 assetId / 非本人资产 / 无文件哈希)
 * 时整个请求保守 miss——绝不退回 URL 比较,避免「同 URL 不同内容」的假命中。
 *
 * <p>{@link #ADAPTER_SEMANTICS} 是适配器翻译语义版本:canonical 包 → provider 载荷的
 * 字段映射/方言发生变化时必须递增,旧产物随即不再复用。
 */
final class GenerationReuseFingerprint {

    /** 指纹 payload 的结构版本;结构调整时递增。 */
    private static final String SCHEMA = "generation-reuse.v1";

    /** 适配器翻译语义版本:video 网关把 canonical 包翻译成 provider 载荷的语义版本。 */
    static final String ADAPTER_SEMANTICS = "video-gateway.v1";

    private GenerationReuseFingerprint() {
    }

    /** 服务端内容标识解析:归属校验后给出内容寻址哈希;解析不了返回 null(该请求不复用)。 */
    interface ReferenceContentHashResolver {
        String contentHash(String assetId, String assetFileId);
    }

    static Optional<String> compute(ObjectMapper objectMapper, GenerationRequestDTO request,
                                    ReferenceContentHashResolver resolver) {
        ObjectNode payload = objectMapper.createObjectNode();
        payload.put("schema", SCHEMA);
        payload.put("model", request.model());
        payload.put("adapter", ADAPTER_SEMANTICS);
        payload.put("candidateCount", request.candidateCount());
        JsonNode shot = request.referencePackage().path("shot");
        payload.put("prompt", shot.path("prompt").asText(""));
        payload.put("targetSeconds", shot.path("targetSeconds").asInt());
        payload.put("aspectRatio", shot.hasNonNull("aspectRatio") ? shot.get("aspectRatio").asText() : null);
        payload.put("resolution", shot.hasNonNull("resolution") ? shot.get("resolution").asText() : null);
        ArrayNode references = payload.putArray("references");
        JsonNode packageReferences = request.referencePackage().path("references");
        if (packageReferences.isArray()) {
            for (JsonNode reference : packageReferences) {
                String assetId = reference.path("assetId").asText("");
                String assetFileId = reference.hasNonNull("assetFileId") ? reference.get("assetFileId").asText() : null;
                String contentHash = assetId.isBlank() ? null : resolver.contentHash(assetId, assetFileId);
                if (contentHash == null || contentHash.isBlank()) {
                    return Optional.empty();
                }
                references.addObject()
                        .put("refType", reference.path("refType").asText(""))
                        .put("contentHash", contentHash);
            }
        }
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(objectMapper.writeValueAsString(payload).getBytes(StandardCharsets.UTF_8));
            return Optional.of(HexFormat.of().formatHex(digest));
        } catch (Exception exception) {
            throw new IllegalStateException("无法生成复用指纹", exception);
        }
    }
}
