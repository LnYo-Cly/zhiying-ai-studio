package io.github.lnyocly.zhiying.cases.catalog;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.catalog.dto.CreativeCatalogItemDTO;
import io.github.lnyocly.zhiying.api.catalog.dto.CreativeCatalogPageDTO;
import io.github.lnyocly.zhiying.api.catalog.dto.CreativeCatalogUsageRequestDTO;
import io.github.lnyocly.zhiying.api.catalog.dto.SaveCreativeCatalogItemRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.catalog.adapter.repository.CreativeCatalogRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class CreativeCatalogCaseImpl implements ICreativeCatalogCase {
    private static final Set<String> KINDS = Set.of("effect", "camera_move", "style_preset", "workbench_tool");
    private static final Set<String> MEDIA_TYPES = Set.of("image", "video", "audio");
    private final CreativeCatalogRepository catalog;
    private final CurrentUserPort currentUser;
    private final ObjectMapper objectMapper;

    public CreativeCatalogCaseImpl(CreativeCatalogRepository catalog, CurrentUserPort currentUser, ObjectMapper objectMapper) {
        this.catalog = catalog;
        this.currentUser = currentUser;
        this.objectMapper = objectMapper;
    }

    @Override
    public CreativeCatalogPageDTO list(String kind, String q, String tag, boolean mine, int page, int pageSize) {
        String userId = currentUser.userId();
        int safePage = Math.max(page, 1);
        int size = Math.min(Math.max(pageSize, 1), 48);
        long rawOffset = (long) (safePage - 1) * size;
        String kindFilter = normalizeKind(kind, false);
        String qFilter = blankToNull(q);
        String tagFilter = blankToNull(tag);
        long total = catalog.count(kindFilter, qFilter, tagFilter, mine, userId);
        if (rawOffset > Integer.MAX_VALUE) {
            return new CreativeCatalogPageDTO(List.of(), safePage, size, total);
        }
        List<CreativeCatalogItemDTO> items = catalog.list(kindFilter, qFilter, tagFilter, mine, userId, size, (int) rawOffset)
                .stream().map(this::toDto).toList();
        return new CreativeCatalogPageDTO(items, safePage, size, total);
    }

    @Override
    public CreativeCatalogItemDTO get(String id) {
        return toDto(requireVisibleActive(id));
    }

    @Override
    public List<CreativeCatalogItemDTO> recent(String kind, int limit) {
        return catalog.recent(normalizeKind(kind, false), currentUser.userId(), Math.min(Math.max(limit, 1), 24))
                .stream().map(this::toDto).toList();
    }

    @Override
    public void favorite(String id) {
        requireVisibleActive(id);
        catalog.addFavorite(currentUser.userId(), id, Instant.now());
    }

    @Override
    public void unfavorite(String id) {
        catalog.removeFavorite(currentUser.userId(), id);
    }

    @Override
    public void reportUsage(String id, CreativeCatalogUsageRequestDTO request) {
        requireVisibleActive(id);
        catalog.recordUsage(
                "cus_" + UUID.randomUUID(),
                currentUser.userId(),
                id,
                request == null ? null : request.submissionId(),
                request == null ? null : request.nodeId(),
                Instant.now()
        );
    }

    @Override
    public CreativeCatalogItemDTO adminSave(SaveCreativeCatalogItemRequestDTO request) {
        if (request == null) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "request required", false);
        }
        String kind = normalizeKind(request.kind(), true);
        if (request.name() == null || request.name().isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_NAME", "name required", false);
        }
        if ("workbench_tool".equals(kind)) validateWorkbenchPayload(request.promptPayload());
        String id = blankToNull(request.id()) == null ? "cat_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16) : request.id().trim();
        Instant now = Instant.now();
        CreativeCatalogRepository.Item existing = catalog.find(id, currentUser.userId());
        CreativeCatalogRepository.Item next = new CreativeCatalogRepository.Item(
                id,
                kind,
                request.name().trim(),
                blankToNull(request.previewUri()),
                writeJson(request.promptPayload() == null ? Map.of() : request.promptPayload()),
                existing == null ? "official" : existing.authorId(),
                blankToNull(request.authorName()) == null ? "知影官方" : request.authorName().trim(),
                request.commercial() == null || request.commercial(),
                writeJson(request.tags() == null ? List.of() : request.tags()),
                request.sortRank() == null ? 100 : Math.max(0, request.sortRank()),
                existing == null ? 0L : existing.usageCount(),
                blankToNull(request.status()) == null ? "active" : request.status().trim(),
                request.modelConstraints() == null || request.modelConstraints().isEmpty()
                        ? null : writeJson(request.modelConstraints()),
                false
        );
        if (!"active".equals(next.status()) && !"hidden".equals(next.status())) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_STATUS", "status must be active|hidden", false);
        }
        catalog.upsert(next, now);
        return toDto(catalog.find(id, currentUser.userId()));
    }

    @Override
    public CreativeCatalogItemDTO createMine(SaveCreativeCatalogItemRequestDTO request) {
        if (request == null || !"style_preset".equals(request.kind() == null ? null : request.kind().trim())) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_KIND", "kind must be style_preset", false);
        }
        if (request.name() == null || request.name().isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_NAME", "name required", false);
        }
        String userId = currentUser.userId();
        String id = "cat_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        Instant now = Instant.now();
        CreativeCatalogRepository.Item next = new CreativeCatalogRepository.Item(
                id,
                "style_preset",
                request.name().trim(),
                blankToNull(request.previewUri()),
                writeJson(request.promptPayload() == null ? Map.of() : request.promptPayload()),
                userId,
                blankToNull(request.authorName()) == null ? userId : request.authorName().trim(),
                request.commercial() != null && request.commercial(),
                writeJson(request.tags() == null ? List.of() : request.tags()),
                100,
                0L,
                "active",
                request.modelConstraints() == null || request.modelConstraints().isEmpty()
                        ? null : writeJson(request.modelConstraints()),
                false
        );
        catalog.upsert(next, now);
        return toDto(catalog.find(id, userId));
    }

    @Override
    public CreativeCatalogPageDTO listMine(String kind, int page, int pageSize) {
        String userId = currentUser.userId();
        int safePage = Math.max(page, 1);
        int size = Math.min(Math.max(pageSize, 1), 48);
        long rawOffset = (long) (safePage - 1) * size;
        String kindFilter = normalizeKind(kind, false);
        long total = catalog.countMine(kindFilter, userId);
        if (rawOffset > Integer.MAX_VALUE) {
            return new CreativeCatalogPageDTO(List.of(), safePage, size, total);
        }
        List<CreativeCatalogItemDTO> items = catalog.listMine(kindFilter, userId, size, (int) rawOffset)
                .stream().map(this::toDto).toList();
        return new CreativeCatalogPageDTO(items, safePage, size, total);
    }

    @Override
    public void deleteMine(String id) {
        String normalized = blankToNull(id);
        if (normalized == null || catalog.deleteMine(normalized, currentUser.userId()) != 1) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "CATALOG_ITEM_NOT_FOUND", "catalog item not found", false);
        }
    }

    private CreativeCatalogRepository.Item requireVisibleActive(String id) {
        String userId = currentUser.userId();
        CreativeCatalogRepository.Item item = catalog.find(id, userId);
        if (item == null || !"active".equals(item.status())
                || (!"official".equals(item.authorId()) && !userId.equals(item.authorId()))) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "CATALOG_ITEM_NOT_FOUND", "catalog item not found", false);
        }
        return item;
    }

    private CreativeCatalogItemDTO toDto(CreativeCatalogRepository.Item item) {
        return new CreativeCatalogItemDTO(
                item.id(), item.kind(), item.name(), item.previewUri(),
                readMap(item.promptPayloadJson()),
                item.authorId(), item.authorName(), item.commercial(),
                readStringList(item.tagsJson()),
                item.sortRank(), item.usageCount(), item.status(),
                readStringList(item.modelConstraintsJson()),
                item.favorited()
        );
    }

    /** workbench_tool 的 promptPayload 形状校验：字段路径写进 400 message，方便管理端定位。 */
    private void validateWorkbenchPayload(JsonNode payload) {
        if (payload == null || !payload.isObject()) throw invalidPayload("promptPayload");
        JsonNode template = payload.get("promptTemplate");
        if (template == null || !template.isTextual() || template.asText().isBlank()) {
            throw invalidPayload("promptTemplate");
        }
        JsonNode contract = payload.get("inputContract");
        if (contract == null || !contract.isObject()) throw invalidPayload("inputContract");
        JsonNode promptRequired = contract.get("promptRequired");
        if (promptRequired == null || !promptRequired.isBoolean()) {
            throw invalidPayload("inputContract.promptRequired");
        }
        JsonNode slots = contract.get("slots");
        if (slots == null || !slots.isArray()) throw invalidPayload("inputContract.slots");
        Set<String> keys = new java.util.HashSet<>();
        for (int index = 0; index < slots.size(); index++) {
            JsonNode slot = slots.get(index);
            String base = "inputContract.slots[" + index + "]";
            if (slot == null || !slot.isObject()) throw invalidPayload(base);
            String key = requiredText(slot, "key", base + ".key");
            if (!keys.add(key)) throw invalidPayload(base + ".key");
            requiredText(slot, "name", base + ".name");
            JsonNode mediaTypes = slot.get("mediaTypes");
            if (mediaTypes == null || !mediaTypes.isArray() || mediaTypes.isEmpty()) {
                throw invalidPayload(base + ".mediaTypes");
            }
            for (JsonNode mediaType : mediaTypes) {
                if (!mediaType.isTextual() || !MEDIA_TYPES.contains(mediaType.asText())) {
                    throw invalidPayload(base + ".mediaTypes");
                }
            }
            int minCount = requiredInt(slot, "minCount", base + ".minCount", 0);
            int maxCount = requiredInt(slot, "maxCount", base + ".maxCount", 1);
            if (minCount > maxCount) throw invalidPayload(base + ".minCount");
            JsonNode required = slot.get("required");
            if (required == null || !required.isBoolean()) throw invalidPayload(base + ".required");
            if (required.asBoolean() && minCount < 1) throw invalidPayload(base + ".minCount");
        }
        JsonNode resultExample = payload.get("resultExample");
        if (resultExample != null && !resultExample.isNull()) {
            if (!resultExample.isObject()) throw invalidPayload("resultExample");
            JsonNode description = resultExample.get("description");
            if (description != null && !description.isNull() && !description.isTextual()) {
                throw invalidPayload("resultExample.description");
            }
        }
    }

    private static String requiredText(JsonNode node, String field, String path) {
        JsonNode value = node.get(field);
        if (value == null || !value.isTextual() || value.asText().isBlank()) throw invalidPayload(path);
        return value.asText();
    }

    private static int requiredInt(JsonNode node, String field, String path, int floor) {
        JsonNode value = node.get(field);
        if (value == null || !value.isIntegralNumber() || value.asInt() < floor) throw invalidPayload(path);
        return value.asInt();
    }

    private static ApiProblem invalidPayload(String field) {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_PROMPT_PAYLOAD",
                "workbench_tool promptPayload 字段无效: " + field, false);
    }

    private String normalizeKind(String kind, boolean required) {
        if (kind == null || kind.isBlank()) {
            if (required) throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_KIND", "kind required", false);
            return null;
        }
        String value = kind.trim();
        if (!KINDS.contains(value)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_KIND", "kind must be effect|camera_move|style_preset|workbench_tool", false);
        }
        return value;
    }

    private Map<String, Object> readMap(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<LinkedHashMap<String, Object>>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }

    private List<String> readStringList(String json) {
        if (json == null || json.isBlank() || "null".equals(json)) return List.of();
        try {
            List<String> list = objectMapper.readValue(json, new TypeReference<ArrayList<String>>() {});
            return list == null ? List.of() : list;
        } catch (Exception e) {
            return List.of();
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_JSON", "invalid json payload", false);
        }
    }

    private static String blankToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
