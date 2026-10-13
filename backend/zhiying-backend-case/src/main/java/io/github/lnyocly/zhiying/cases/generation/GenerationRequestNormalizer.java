package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.GenerationProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import org.springframework.http.HttpStatus;

import java.util.HashSet;
import java.util.Set;

/**
 * generation-request.v1 的契约校验与规范化：包结构/模型/参考完整性校验先行，
 * 再做 loose→strict 参考归一与模型默认 resolution 注入。创建路径在指纹前调用——
 * 持久化 payload 与复用指纹都只认归一后的包。
 */
final class GenerationRequestNormalizer {

    static final String REQUEST_SCHEMA = "generation-request.v1";

    private final ObjectMapper objectMapper;
    private final ModelCatalogRepository modelCatalog;

    GenerationRequestNormalizer(ObjectMapper objectMapper, ModelCatalogRepository modelCatalog) {
        this.objectMapper = objectMapper;
        this.modelCatalog = modelCatalog;
    }

    /** 校验先行（原始包按画布契约判定），归一随后——顺序是创建契约的一部分。 */
    void normalizeAndValidate(GenerationRequestDTO request) {
        validateCanonicalPackage(request);
        mapLooseReferencesToStrict(request.referencePackage());
        applyDefaultResolution(request);
    }

    private void validateCanonicalPackage(GenerationRequestDTO request) {
        if (!REQUEST_SCHEMA.equals(request.schemaVersion())) {
            throw problem("invalid_request", "不支持的 generation request schema", HttpStatus.BAD_REQUEST);
        }
        if (!isSupportedVideoModel(request.model())) {
            throw problem("generation_invalid_reference",
                    "未知视频模型：" + request.model() + "（需在模型目录中启用 video 模型）");
        }
        JsonNode referencePackage = request.referencePackage();
        if (!referencePackage.isObject()) {
            throw problem("generation_invalid_reference", "referencePackage 必须是对象");
        }
        JsonNode shot = referencePackage.get("shot");
        if (shot == null || !shot.isObject() || textMissing(shot, "id") || textMissing(shot, "prompt")) {
            throw problem("generation_invalid_reference", "分镜必须包含 id 和 prompt");
        }
        JsonNode seconds = shot.get("targetSeconds");
        if (seconds == null || !seconds.canConvertToInt() || seconds.asInt() < 1 || seconds.asInt() > 15) {
            throw problem("generation_invalid_reference", "targetSeconds 必须在 1 到 15 秒之间");
        }
        JsonNode missingReferences = referencePackage.get("missingReferenceIds");
        if (missingReferences == null || !missingReferences.isArray() || missingReferences.size() != 0) {
            throw problem("generation_invalid_reference", "参考资产未完整解析");
        }
        validateUniqueReferenceIds(referencePackage);
    }

    /** Enabled {@code video} model in the catalog. */
    private boolean isSupportedVideoModel(String model) {
        if (model == null || model.isBlank() || modelCatalog == null) return false;
        return modelCatalog.listEnabled("video").stream()
                .anyMatch(row -> model.equals(String.valueOf(row.get("id"))));
    }

    /**
     * 画布端只产出 {@code looseReferences[{id,assetId,type,uri}]}，而视频网关消费的是
     * {@code references[{url,assetId,refType}]}。{@code id} 是画布节点身份（仅用于参考去重），
     * {@code assetId} 才是归属资产身份：复用按它服务端解析内容哈希，URL 只是本次投递形态。
     * 缺 {@code assetId} 的引用（无归属资产的节点）保守 miss，绝不用节点 ID 回落为资产身份。
     */
    private void mapLooseReferencesToStrict(JsonNode referencePackage) {
        JsonNode loose = referencePackage.path("looseReferences");
        if (!loose.isArray() || loose.isEmpty()) {
            return;
        }
        ArrayNode references = referencePackage.get("references") instanceof ArrayNode existing
                ? existing
                : (ArrayNode) ((ObjectNode) referencePackage).putArray("references");
        for (JsonNode node : loose) {
            String uri = node.path("uri").asText("");
            if (uri.isBlank()) {
                continue;
            }
            String type = node.path("type").asText("");
            references.addObject()
                    .put("url", uri)
                    .put("assetId", node.path("assetId").asText(""))
                    .put("refType", type.isBlank() ? "reference" : type);
        }
    }

    /**
     * 上游方言的分辨率默认值由模型目录 metadata_json.defaultResolution 承载；
     * shot 显式给出的值优先，缺省时按模型默认注入（上游方言只收固定档位时由 catalog 声明）。
     */
    private void applyDefaultResolution(GenerationRequestDTO request) {
        JsonNode shot = request.referencePackage().get("shot");
        if (!(shot instanceof ObjectNode shotNode) || shotNode.hasNonNull("resolution") || modelCatalog == null) {
            return;
        }
        String metadata = modelCatalog.findMetadataJson(request.model());
        if (metadata == null || metadata.isBlank()) {
            return;
        }
        try {
            String resolution = objectMapper.readTree(metadata).path("defaultResolution").asText("");
            if (!resolution.isBlank()) shotNode.put("resolution", resolution);
        } catch (Exception ignored) {
            // metadata_json 非对象形态按无默认处理——显式校验已在 validateCanonicalPackage 完成
        }
    }

    private void validateUniqueReferenceIds(JsonNode referencePackage) {
        Set<String> ids = new HashSet<>();
        addReferenceArray(referencePackage.path("characters"), ids);
        JsonNode scene = referencePackage.path("scene");
        addObjectId(scene.path("background"), ids);
        addReferenceArray(scene.path("references"), ids);
        addReferenceArray(referencePackage.path("looseReferences"), ids);
        JsonNode continuity = referencePackage.path("continuity");
        addObjectId(continuity.path("incomingFrame"), ids);
        addObjectId(continuity.path("outgoingFrame"), ids);
    }

    private void addReferenceArray(JsonNode nodes, Set<String> ids) {
        if (!nodes.isArray()) {
            return;
        }
        for (JsonNode node : nodes) {
            if (node.has("references")) {
                addReferenceArray(node.path("references"), ids);
            } else {
                addObjectId(node, ids);
            }
        }
    }

    private void addObjectId(JsonNode node, Set<String> ids) {
        if (node != null && node.isObject() && node.has("id") && node.get("id").isTextual()
                && !ids.add(node.get("id").asText())) {
            throw problem("generation_invalid_reference", "参考资产 ID 重复");
        }
    }

    private boolean textMissing(JsonNode node, String field) {
        return !node.has(field) || !node.get(field).isTextual() || node.get(field).asText().isBlank();
    }

    private GenerationProblem problem(String code, String message) {
        return problem(code, message, HttpStatus.UNPROCESSABLE_ENTITY);
    }

    private GenerationProblem problem(String code, String message, HttpStatus status) {
        return new GenerationProblem(status, code, message, false);
    }
}
