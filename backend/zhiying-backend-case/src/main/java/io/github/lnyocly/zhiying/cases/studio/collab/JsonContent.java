package io.github.lnyocly.zhiying.cases.studio.collab;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

/**
 * 内容比对（B3 重放幂等）：递归剔除易变时间戳字段 {@code updatedAt} 后做
 * {@link JsonNode#equals(Object)} 深度比较，避免同一份内容因时间戳抖动被判成冲突。
 */
public final class JsonContent {

    private static final String VOLATILE_FIELD = "updatedAt";

    private JsonContent() {
    }

    public static boolean equalsIgnoringTimestamps(JsonNode left, JsonNode right) {
        if (left == null || right == null) {
            return left == right;
        }
        return stripVolatile(left.deepCopy()).equals(stripVolatile(right.deepCopy()));
    }

    private static JsonNode stripVolatile(JsonNode node) {
        if (node instanceof ObjectNode object) {
            object.remove(VOLATILE_FIELD);
            for (JsonNode child : object) {
                stripVolatile(child);
            }
        } else if (node instanceof ArrayNode array) {
            for (JsonNode child : array) {
                stripVolatile(child);
            }
        }
        return node;
    }
}
