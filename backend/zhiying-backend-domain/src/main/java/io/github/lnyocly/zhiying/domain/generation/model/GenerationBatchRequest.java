package io.github.lnyocly.zhiying.domain.generation.model;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * One {@code request_generation} call: a batch of 1..8 logical generation items.
 * The legacy flat payload is folded into a single item here so the host, audit and
 * approval transaction only ever see one shape.
 */
public final class GenerationBatchRequest {

    public static final int MAX_ITEMS = 8;
    public static final int MAX_TOTAL_COUNT = 16;
    public static final int MIN_COUNT = 1;
    public static final int MAX_ITEM_COUNT = 4;

    private static final List<String> FLAT_SPEC_FIELDS = List.of(
            "aspectRatio", "durationSeconds", "resolution", "quality", "generateAudio", "count");

    private GenerationBatchRequest() {
    }

    public static Parsed parse(Map<String, Object> arguments) {
        Map<String, Object> args = arguments == null ? Map.of() : arguments;
        boolean modern = args.containsKey("items");
        List<String> errors = new ArrayList<>();
        List<Item> items = new ArrayList<>();
        if (modern) {
            Object raw = args.get("items");
            if (!(raw instanceof List<?> list)) {
                errors.add("items must be an array of 1..8 generation items");
            } else {
                for (int index = 0; index < list.size(); index++) {
                    Object value = list.get(index);
                    if (!(value instanceof Map<?, ?> map)) {
                        errors.add("item " + index + " must be an object");
                        continue;
                    }
                    items.add(item(index, stringMap(map), false, errors));
                }
            }
        } else {
            items.add(item(0, args, true, errors));
        }
        if (items.size() < 1 || items.size() > MAX_ITEMS) {
            errors.add("a generation batch must contain 1..8 items");
        }
        int total = items.stream().mapToInt(Item::count).sum();
        if (total < 1 || total > MAX_TOTAL_COUNT) {
            errors.add("a generation batch must produce 1..16 outputs in total");
        }
        return new Parsed(List.copyOf(items), !modern, List.copyOf(errors));
    }

    private static Item item(int index, Map<String, Object> source, boolean legacy, List<String> errors) {
        String modality = text(source.get("modality"));
        String modelId = text(source.get("modelId"));
        String prompt = text(source.get("prompt"));
        if (modality == null || (!"image".equals(modality) && !"video".equals(modality))) {
            errors.add("item " + index + ": modality must be image or video");
        }
        if (modelId == null) {
            errors.add("item " + index + ": modelId is required");
        }
        if (prompt == null) {
            errors.add("item " + index + ": prompt is required");
        }
        Map<String, Object> spec = spec(source, legacy, index, errors);
        int count = count(spec.get("count"), index, errors);
        List<String> references = references(source.get("referenceAssetIds"), index, errors);
        Integer episodeIndex = integer(source.get("episodeIndex"));
        return new Item(index, modality, modelId, prompt, spec, count, references, episodeIndex);
    }

    private static Map<String, Object> spec(Map<String, Object> source, boolean legacy,
                                            int index, List<String> errors) {
        Map<String, Object> spec = new LinkedHashMap<>();
        Object rawSpec = source.get("spec");
        if (rawSpec != null && !(rawSpec instanceof Map<?, ?>)) {
            errors.add("item " + index + ": spec must be an object");
        }
        if (rawSpec instanceof Map<?, ?> map) {
            spec.putAll(stringMap(map));
        }
        if (legacy || rawSpec == null) {
            for (String field : FLAT_SPEC_FIELDS) {
                if (source.get(field) != null) {
                    spec.putIfAbsent(field, source.get(field));
                }
            }
        }
        if (!spec.containsKey("count")) {
            spec.put("count", MIN_COUNT);
        }
        return Map.copyOf(spec);
    }

    private static int count(Object raw, int index, List<String> errors) {
        Integer value = integer(raw);
        if (value == null || value < MIN_COUNT || value > MAX_ITEM_COUNT) {
            errors.add("item " + index + ": count must be 1..4");
            return value == null ? 1 : Math.max(MIN_COUNT, Math.min(MAX_ITEM_COUNT, value));
        }
        return value;
    }

    private static List<String> references(Object raw, int index, List<String> errors) {
        if (raw == null) {
            return List.of();
        }
        if (!(raw instanceof List<?> list)) {
            errors.add("item " + index + ": referenceAssetIds must be an array");
            return List.of();
        }
        List<String> ids = new ArrayList<>();
        for (Object value : list) {
            String id = text(value);
            if (id == null) {
                errors.add("item " + index + ": referenceAssetIds must contain ids");
            } else {
                ids.add(id);
            }
        }
        return List.copyOf(ids);
    }

    private static Map<String, Object> stringMap(Map<?, ?> map) {
        Map<String, Object> copy = new LinkedHashMap<>();
        map.forEach((key, value) -> {
            if (key != null && value != null) {
                copy.put(String.valueOf(key), value);
            }
        });
        return copy;
    }

    private static String text(Object value) {
        if (value == null) {
            return null;
        }
        String text = String.valueOf(value).strip();
        return text.isEmpty() ? null : text;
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

    public record Parsed(List<Item> items, boolean legacy, List<String> structuralErrors) {
        public int totalCount() {
            return items.stream().mapToInt(Item::count).sum();
        }

        public boolean single() {
            return items.size() == 1;
        }

        public Item first() {
            return items.isEmpty() ? null : items.get(0);
        }
    }

    public record Item(int index,
                       String modality,
                       String modelId,
                       String prompt,
                       Map<String, Object> spec,
                       int count,
                       List<String> referenceAssetIds,
                       Integer episodeIndex) {
    }
}
