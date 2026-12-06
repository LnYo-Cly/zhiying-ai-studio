package io.github.lnyocly.zhiying.cases.generation.batch;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.GenerationBilling;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationIntentPreflightPort;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationBatchRequest;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Generation preflight shared by the tool gate, quote and the approval transaction.
 * The same checks run in all three places; the approval run is the authoritative one.
 */
@Component
public class GenerationBatchPreflight implements GenerationIntentPreflightPort {

    private static final Set<String> FIXED_SPEC_FIELDS = Set.of(
            "aspectRatio", "durationSeconds", "resolution", "quality", "count");
    /** 库内真实图片类资产类型（AssetCaseImpl / GeneratedAssetRegistrar / IAssetDao 同源）+ 兼容字面 image。 */
    private static final Set<String> IMAGE_REFERENCE_TYPES = Set.of(
            "image", "reference_image", "character", "scene", "prop", "costume");
    private static final Map<String, String> SPEC_ALIASES = Map.of(
            "ratio", "aspectRatio",
            "duration", "durationSeconds",
            "targetSeconds", "durationSeconds",
            "audio", "generateAudio");

    private final ObjectMapper objectMapper;
    private final ModelCatalogRepository modelCatalog;
    private final UserProviderCredentialRepository userCredentials;
    private final AssetRepository assets;
    private final AssetContentReader assetContent;
    private final GenerationBilling billing;
    private final CreditCaseImpl credits;

    public GenerationBatchPreflight(ObjectMapper objectMapper,
                                    ModelCatalogRepository modelCatalog,
                                    UserProviderCredentialRepository userCredentials,
                                    AssetRepository assets,
                                    AssetContentReader assetContent,
                                    GenerationBilling billing,
                                    CreditCaseImpl credits) {
        this.objectMapper = objectMapper;
        this.modelCatalog = modelCatalog;
        this.userCredentials = userCredentials;
        this.assets = assets;
        this.assetContent = assetContent;
        this.billing = billing;
        this.credits = credits;
    }

    @Override
    public List<String> validate(String userId, String projectId, GenerationBatchRequest.Parsed batch) {
        return check(userId, projectId, batch).errors();
    }

    public Check check(String userId, String projectId, GenerationBatchRequest.Parsed batch) {
        List<String> errors = new ArrayList<>(batch.structuralErrors());
        List<QuoteItem> items = new ArrayList<>();
        int total = 0;
        if (batch.items().size() < 1 || batch.items().size() > GenerationBatchRequest.MAX_ITEMS) {
            errors.add("a generation batch must contain 1..8 items");
        }
        for (GenerationBatchRequest.Item item : batch.items()) {
            Object rawCount = item.spec().get("count");
            if (rawCount != null && integer(rawCount) == null) {
                errors.add("item " + item.index() + ": count must be an integer 1..4");
            }
            if (item.count() < GenerationBatchRequest.MIN_COUNT
                    || item.count() > GenerationBatchRequest.MAX_ITEM_COUNT) {
                errors.add("item " + item.index() + ": count must be 1..4");
            }
            total += item.count();
        }
        if (total < 1 || total > GenerationBatchRequest.MAX_TOTAL_COUNT) {
            errors.add("a generation batch must produce 1..16 outputs in total");
        }
        total = 0;
        Map<String, Map<String, Object>> modelCache = new HashMap<>();
        Map<String, String> credentialErrorCache = new HashMap<>();
        Map<String, Integer> costCache = new HashMap<>();
        Map<String, AssetEntity> assetCache = new HashMap<>();
        for (GenerationBatchRequest.Item item : batch.items()) {
            String modelId = item.modelId();
            Map<String, Object> model = lookupModel(modelId, modelCache);
            String prefix = "item " + item.index() + ": ";
            if (model == null || !Boolean.TRUE.equals(model.get("enabled"))) {
                errors.add(prefix + "model is not enabled: " + modelId);
            } else {
                String modality = text(model.get("modality"));
                if (!item.modality().equals(modality)) {
                    errors.add(prefix + "model modality " + modality + " does not match " + item.modality());
                }
                validateSpec(item, model, prefix, errors);
            }
            String credError = checkServingCredential(userId, modelId, credentialErrorCache);
            if (!credError.isEmpty()) {
                errors.add(prefix + credError);
            }
            validateReferences(userId, projectId, item, prefix, errors, assetCache);
            int cost = modelId == null ? 0
                    : costCache.computeIfAbsent(modelId, id -> billing.platformCreditCost(userId, id));
            total += cost;
            items.add(new QuoteItem(item.index(), modelId, item.spec(), item.count(), cost));
        }
        List<String> warnings = new ArrayList<>();
        int balance = userId == null ? 0 : credits.balance(userId);
        if (total > balance) {
            warnings.add("积分不足：预计需要 " + total + "，当前余额 " + balance);
        }
        return new Check(List.copyOf(errors), List.copyOf(warnings), List.copyOf(items), total, balance);
    }

    /** 单项平台积分单价估算（供未勾选条目展示参考价，避免重跑整套 preflight 与余额查询）。 */
    public int estimateItemCost(String userId, String modelId) {
        return modelId == null ? 0 : billing.platformCreditCost(userId, modelId);
    }

    private Map<String, Object> lookupModel(String modelId, Map<String, Map<String, Object>> cache) {
        if (modelId == null) {
            return null;
        }
        if (cache.containsKey(modelId)) {
            return cache.get(modelId);
        }
        Map<String, Object> found = modelCatalog.findById(modelId);
        cache.put(modelId, found);
        return found;
    }

    private String checkServingCredential(String userId, String modelId, Map<String, String> cache) {
        if (modelId == null) {
            return "";
        }
        String cached = cache.get(modelId);
        if (cached != null) {
            return cached;
        }
        String error = "";
        try {
            billing.requireServingCredentialReady(userId, modelId);
        } catch (ApiProblem problem) {
            error = problem.getMessage() == null ? "credential unavailable" : problem.getMessage();
        }
        cache.put(modelId, error);
        return error;
    }

    private void validateSpec(GenerationBatchRequest.Item item, Map<String, Object> model,
                              String prefix, List<String> errors) {
        Map<String, Object> schema = parameterSchema(model, item.modality());
        Set<String> allowed = new java.util.HashSet<>(
                schema.isEmpty() ? FIXED_SPEC_FIELDS : normalizedSchema(schema).keySet());
        allowed.add("count");
        for (String field : item.spec().keySet()) {
            if (!allowed.contains(field)) {
                errors.add(prefix + "spec field is not supported by the model: " + field);
            }
        }
        if (schema.isEmpty()) {
            return;
        }
        Map<String, Object> normalized = normalizedSchema(schema);
        for (Map.Entry<String, Object> entry : item.spec().entrySet()) {
            Object rule = normalized.get(entry.getKey());
            if (rule instanceof Map<?, ?> ruleMap) {
                validateValue(prefix, entry.getKey(), entry.getValue(), stringMap(ruleMap), errors);
            }
        }
    }

    private void validateValue(String prefix, String field, Object value, Map<String, Object> rule,
                               List<String> errors) {
        if (rule.get("enum") instanceof List<?> allowed
                && allowed.stream().noneMatch(option -> sameValue(option, value))) {
            errors.add(prefix + "spec " + field + " is not one of " + allowed);
        }
        Integer integer = integer(value);
        Integer min = integer(rule.get("min"));
        Integer max = integer(rule.get("max"));
        if (integer != null && min != null && integer < min) {
            errors.add(prefix + "spec " + field + " must be >= " + min);
        }
        if (integer != null && max != null && integer > max) {
            errors.add(prefix + "spec " + field + " must be <= " + max);
        }
    }

    public List<Map<String, Object>> referencesFor(String userId, String projectId,
                                                   GenerationBatchRequest.Item item) {
        List<Map<String, Object>> references = new ArrayList<>();
        for (String assetId : item.referenceAssetIds()) {
            AssetEntity asset = assets.findOwned(projectId, assetId, userId);
            if (asset == null) {
                continue;
            }
            String uri = assetContent == null ? null
                    : assetContent.presignGetUrl(projectId, assetId, java.time.Duration.ofMinutes(30));
            if (uri == null || uri.isBlank()) {
                uri = asset.getStorageUri() == null || asset.getStorageUri().isBlank()
                        ? asset.getPreviewUri() : asset.getStorageUri();
            }
            references.add(Map.of(
                    "url", uri == null ? "" : uri,
                    "assetId", assetId,
                    "refType", asset.getType() == null ? "reference" : asset.getType()));
        }
        return List.copyOf(references);
    }

    private void validateReferences(String userId, String projectId, GenerationBatchRequest.Item item,
                                    String prefix, List<String> errors, Map<String, AssetEntity> assetCache) {
        for (String assetId : item.referenceAssetIds()) {
            AssetEntity asset;
            if (assetCache.containsKey(assetId)) {
                asset = assetCache.get(assetId);
            } else {
                asset = assets.findOwned(projectId, assetId, userId);
                assetCache.put(assetId, asset);
            }
            if (asset == null) {
                errors.add(prefix + "reference asset does not exist: " + assetId);
            } else if (!referenceTypeMatches(asset.getType(), item.modality())) {
                errors.add(prefix + "reference asset type " + asset.getType()
                        + " does not match " + item.modality());
            }
        }
    }

    private static boolean referenceTypeMatches(String type, String modality) {
        if (type == null) {
            return false;
        }
        if ("image".equals(modality)) {
            return IMAGE_REFERENCE_TYPES.contains(type);
        }
        return IMAGE_REFERENCE_TYPES.contains(type) || "video".equals(type);
    }

    private static boolean sameValue(Object left, Object right) {
        if (left instanceof Number a && right instanceof Number b) {
            return a.doubleValue() == b.doubleValue();
        }
        return String.valueOf(left).equals(String.valueOf(right));
    }

    private Map<String, Object> parameterSchema(Map<String, Object> model, String modality) {
        Object metadata = model.get("metadataJson");
        if (metadata == null) {
            return Map.of();
        }
        try {
            Map<String, Object> root = metadata instanceof Map<?, ?> map
                    ? stringMap(map)
                    : objectMapper.readValue(String.valueOf(metadata), new TypeReference<>() {
                    });
            Object direct = root.get("parameterSchema");
            if (direct instanceof Map<?, ?> map && !map.isEmpty()) {
                String normalizedMode = "image".equals(modality) ? "image" : "video";
                if (map.get(normalizedMode) instanceof Map<?, ?> modalitySchema && !modalitySchema.isEmpty()) {
                    return stringMap(modalitySchema);
                }
                return stringMap(map);
            }
            Object composer = root.get("composerCapabilities");
            if (composer instanceof Map<?, ?> composerMap
                    && composerMap.get("parameterSchema") instanceof Map<?, ?> schemaMap
                    && schemaMap.get(modality) instanceof Map<?, ?> modalitySchema) {
                return stringMap(modalitySchema);
            }
            return Map.of();
        } catch (Exception ignored) {
            return Map.of();
        }
    }

    private static Map<String, Object> normalizedSchema(Map<String, Object> schema) {
        Map<String, Object> normalized = new LinkedHashMap<>();
        schema.forEach((field, rule) -> normalized.put(SPEC_ALIASES.getOrDefault(field, field), rule));
        return normalized;
    }

    private static Map<String, Object> stringMap(Map<?, ?> map) {
        Map<String, Object> copy = new LinkedHashMap<>();
        map.forEach((key, value) -> copy.put(String.valueOf(key), value));
        return copy;
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static Integer integer(Object value) {
        if (value instanceof Number number) {
            return number.intValue();
        }
        if (value instanceof String text && !text.isBlank()) {
            try {
                return Integer.parseInt(text.strip());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    public record QuoteItem(int index, String modelId, Map<String, Object> spec, int count, int estimatedCredits) {
    }

    public record Check(List<String> errors, List<String> warnings, List<QuoteItem> items,
                        int totalCredits, int balance) {
    }
}
