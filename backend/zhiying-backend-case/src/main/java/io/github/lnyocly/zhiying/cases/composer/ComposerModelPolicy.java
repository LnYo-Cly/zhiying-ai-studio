package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.ModelCatalogItemResponseDTO;
import io.github.lnyocly.zhiying.api.error.ComposerProblem;
import io.github.lnyocly.zhiying.cases.billing.ByokCatalogScope;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerDraft;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import org.springframework.http.HttpStatus;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

final class ComposerModelPolicy {
    private final ModelCatalogRepository catalog;
    private final TextGenerationPort textProvider;
    private final ObjectMapper objectMapper;

    ComposerModelPolicy(ModelCatalogRepository catalog, TextGenerationPort textProvider, ObjectMapper objectMapper) {
        this.catalog = catalog;
        this.textProvider = textProvider;
        this.objectMapper = objectMapper;
    }

    /**
     * configuredPlatforms = 凭据存在性集（含停用行，常驻判据）；coveredPlatforms =
     * 已启用凭据集（credentialReady/计费判据）。covered ⊆ configured。
     */
    List<ModelCatalogItemResponseDTO> list(String modality, Set<String> configuredPlatforms,
                                           Set<String> coveredPlatforms) {
        String requested = normalizeRequestedModality(modality);
        List<Map<String, Object>> rows = new ArrayList<>(catalog.listEnabled(requested));
        if ("text".equals(requested) && rows.stream().noneMatch(row -> Objects.equals(defaultTextModel(), row.get("id")))) {
            rows.add(syntheticTextModel());
        }
        Map<String, Set<String>> routePlatforms = configuredPlatforms.isEmpty()
                ? Map.of() : catalog.enabledRoutePlatformCodes();
        return rows.stream().map(row -> toResponse(row, requested, configuredPlatforms, coveredPlatforms, routePlatforms)).toList();
    }

    ResolvedModel resolve(ComposerDraft draft, Set<String> configuredPlatforms, Set<String> coveredPlatforms) {
        String modelId = draft.modelId();
        Map<String, Set<String>> routePlatforms = catalog.enabledRoutePlatformCodes();
        Map<String, Object> row;
        if (modelId == null && "text".equals(draft.modality())) {
            modelId = defaultTextModel();
        }
        if (modelId == null) {
            List<Map<String, Object>> rows = catalog.listEnabled(draft.modality());
            // 默认档位跳过「凭据未就绪」的常驻条目——用户没有显式选择过它；
            // 全表都未就绪时退回首行，交给下方 credential_required 给出可操作错误。
            row = rows.stream()
                    .filter(candidate -> usable(candidate, routePlatforms, configuredPlatforms, coveredPlatforms))
                    .findFirst()
                    .orElse(rows.isEmpty() ? null : rows.get(0));
            modelId = row == null ? null : String.valueOf(row.get("id"));
        } else {
            row = catalog.findById(modelId, draft.operation());
        }
        if (row == null && "text".equals(draft.modality()) && modelId != null
                && modelId.equals(defaultTextModel())) {
            row = syntheticTextModel();
        }
        if (row == null || !asBool(row.getOrDefault("enabled", true))) {
            throw problem("model_unavailable", "所选模型当前不可用。");
        }
        boolean userScoped = ByokCatalogScope.userScoped(modelId, routePlatforms, coveredPlatforms);
        // fail-closed：常驻条目凭据缺失/停用 → 硬拒绝，绝不静默回落平台凭据计费。
        if (ByokCatalogScope.resident(modelId, routePlatforms, configuredPlatforms) && !userScoped) {
            throw problem("credential_required",
                    "所选模型需要在「设置 → 平台密钥」配置并启用凭据后再提交。");
        }

        String modelModality = normalizeCatalogModality(String.valueOf(row.get("modality")));
        if (!draft.modality().equals(modelModality)) {
            throw problem("model_unavailable", "所选模型不支持当前 Composer 类型。");
        }
        if ("text".equals(modelModality) && !textProvider.isConfigured(modelId, draft.operation())) {
            throw problem("model_unavailable", "文本生成服务未配置。");
        }

        Map<String, Object> capabilities = capabilities(row, modelModality);
        List<String> operations = strings(capabilities.get("supportedOperations"));
        if (!operations.contains(draft.operation())) {
            throw problem("unsupported_operation", "所选模型不支持当前操作。");
        }
        List<String> slots = strings(capabilities.get("supportedReferenceSlots"));
        draft.references().forEach(reference -> {
            if (!slots.contains(reference.slot())) {
                throw problem("unsupported_reference_slot", "所选模型不支持引用槽位：" + reference.slot());
            }
        });
        if ("image".equals(modelModality)) ComposerImageParameters.validate(draft.parameters(), capabilities);
        int maxPrompt = intValue(capabilities.get("maxPromptCharacters"), 20_000);
        String prompt = draft.prompt() == null ? "" : draft.prompt();
        if (prompt.length() > maxPrompt) {
            throw new ComposerProblem(HttpStatus.UNPROCESSABLE_ENTITY, "prompt_too_long",
                    "输入内容超过模型上限 " + maxPrompt + " 字符。", false);
        }
        Object generationType = draft.parameters().get("generationType");
        if (generationType != null && "video".equals(modelModality)
                && !strings(capabilities.get("supportedGenerationTypes")).contains(String.valueOf(generationType))) {
            throw problem("unsupported_operation", "所选模型不支持当前视频生成类型。");
        }
        return new ResolvedModel(modelId, String.valueOf(row.get("providerId")), modelModality,
                intValue(row.get("creditCost"), defaultCredit(modelModality)),
                stringOrNull(row.get("minModelTier")), capabilities, userScoped);
    }

    /** 默认档位可用性：官方条目始终可用；常驻条目仅在凭据就绪时可用。 */
    private boolean usable(Map<String, Object> row, Map<String, Set<String>> routePlatforms,
                           Set<String> configuredPlatforms, Set<String> coveredPlatforms) {
        String id = String.valueOf(row.get("id"));
        return !ByokCatalogScope.resident(id, routePlatforms, configuredPlatforms)
                || ByokCatalogScope.userScoped(id, routePlatforms, coveredPlatforms);
    }

    private ModelCatalogItemResponseDTO toResponse(Map<String, Object> row, String requested,
                                                   Set<String> configuredPlatforms,
                                                   Set<String> coveredPlatforms,
                                                   Map<String, Set<String>> routePlatforms) {
        String modality = normalizeCatalogModality(String.valueOf(row.get("modality")));
        String modelId = String.valueOf(row.get("id"));
        boolean resident = ByokCatalogScope.resident(modelId, routePlatforms, configuredPlatforms);
        boolean credentialReady = ByokCatalogScope.userScoped(modelId, routePlatforms, coveredPlatforms);
        Map<String, Object> metadata = metadata(row);
        if (resident) {
            Map<String, Object> marked = new LinkedHashMap<>(metadata);
            marked.put("catalogScope", ByokCatalogScope.USER_SCOPE);
            metadata = Map.copyOf(marked);
        }
        boolean enabled = asBool(row.getOrDefault("enabled", true));
        if ("text".equals(modality)) {
            enabled = enabled && textProvider.isConfigured(String.valueOf(row.get("id")), "generate");
        }
        return new ModelCatalogItemResponseDTO(
                String.valueOf(row.get("id")), modality, String.valueOf(row.get("providerId")),
                String.valueOf(row.get("protocol")), String.valueOf(row.get("displayName")),
                row.get("contextWindowTokens") instanceof Number number ? number.intValue() : null,
                asBool(row.get("supportsVision")), asBool(row.get("supportsTools")), enabled, metadata,
                resident ? null : intValue(row.get("creditCost"), defaultCredit(modality)),
                stringOrNull(row.get("minModelTier")), capabilities(row, modality),
                resident ? credentialReady : null,
                // 运营/定价字段只服务 agent 选择器行渲染，composer 路径不下发。
                null, null, null, null, null);
    }

    private Map<String, Object> capabilities(Map<String, Object> row, String modality) {
        Map<String, Object> metadata = metadata(row);
        if (metadata.get("composerCapabilities") instanceof Map<?, ?> raw) {
            Map<String, Object> result = new LinkedHashMap<>();
            raw.forEach((key, value) -> result.put(String.valueOf(key), value));
            return Map.copyOf(result);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        switch (modality) {
            case "text" -> {
                result.put("supportedOperations", List.of("generate", "translate", "polish", "rewrite"));
                result.put("supportedReferenceSlots", List.of("reference", "text", "image", "audio", "style"));
            }
            case "image" -> {
                result.put("supportedOperations", List.of("generate"));
                result.put("supportedReferenceSlots", List.of("text", "reference", "style"));
            }
            case "video" -> {
                result.put("supportedOperations", List.of("generate"));
                result.put("supportedReferenceSlots", List.of("text", "audio", "motion", "image", "first-frame", "last-frame"));
                result.put("supportedGenerationTypes", List.of("text-to-video", "image-to-video", "first-frame", "first-last-frame", "multi-reference"));
            }
            case "audio" -> {
                result.put("supportedOperations", List.of("generate"));
                result.put("supportedReferenceSlots", List.of("text", "voice", "audio"));
            }
            default -> throw problem("model_unavailable", "模型类型不受支持。");
        }
        result.put("maxPromptCharacters", 20_000);
        return Map.copyOf(result);
    }

    private Map<String, Object> metadata(Map<String, Object> row) {
        Object raw = row.get("metadataJson");
        if (raw instanceof Map<?, ?> map) {
            Map<String, Object> result = new LinkedHashMap<>();
            map.forEach((key, value) -> result.put(String.valueOf(key), value));
            return Map.copyOf(result);
        }
        if (!(raw instanceof String text) || text.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(text, new TypeReference<>() { });
        } catch (Exception ignored) {
            return Map.of();
        }
    }

    private Map<String, Object> syntheticTextModel() {
        return Map.ofEntries(
                Map.entry("id", defaultTextModel()), Map.entry("modality", "chat"),
                Map.entry("providerId", "openai"), Map.entry("protocol", "openai_chat_completions"),
                Map.entry("displayName", defaultTextModel()), Map.entry("supportsVision", false),
                Map.entry("supportsTools", false), Map.entry("enabled", true), Map.entry("creditCost", 1),
                Map.entry("minModelTier", "free"), Map.entry("metadataJson", Map.of()));
    }

    private String defaultTextModel() {
        String model = textProvider.defaultModelId();
        return model == null || model.isBlank() ? "agnes-2.5-flash" : model;
    }

    static String normalizeRequestedModality(String value) {
        String modality = value == null || value.isBlank() ? "" : value.trim().toLowerCase(Locale.ROOT);
        if (modality.isEmpty()) return "";
        if ("chat".equals(modality)) return "text";
        if (!ComposerDraftMapper.MODALITIES.contains(modality)) {
            throw new ComposerProblem(HttpStatus.BAD_REQUEST, "invalid_draft", "modality 不受支持。", false);
        }
        return modality;
    }

    private static String normalizeCatalogModality(String value) {
        return "chat".equalsIgnoreCase(value) ? "text" : value.toLowerCase(Locale.ROOT);
    }

    private static List<String> strings(Object value) {
        if (!(value instanceof Iterable<?> values)) return List.of();
        List<String> result = new ArrayList<>();
        values.forEach(item -> result.add(String.valueOf(item)));
        return List.copyOf(result);
    }

    private static int intValue(Object value, int fallback) {
        return value instanceof Number number ? Math.max(0, number.intValue()) : fallback;
    }

    private static int defaultCredit(String modality) {
        return switch (modality) {
            case "image" -> 10;
            case "video" -> 50;
            default -> 1;
        };
    }

    private static boolean asBool(Object value) {
        return value instanceof Boolean bool ? bool : Boolean.parseBoolean(String.valueOf(value));
    }

    private static String stringOrNull(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static ComposerProblem problem(String code, String message) {
        return new ComposerProblem(HttpStatus.UNPROCESSABLE_ENTITY, code, message, false);
    }

    record ResolvedModel(
            String id,
            String providerId,
            String modality,
            int creditCost,
            String minModelTier,
            Map<String, Object> capabilities,
            /** true = 该模型全部可服务渠道都走用户密钥：不计平台积分。 */
            boolean userScoped
    ) {
    }
}
