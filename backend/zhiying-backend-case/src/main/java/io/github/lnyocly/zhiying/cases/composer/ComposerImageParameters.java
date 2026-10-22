package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.api.error.ComposerProblem;
import org.springframework.http.HttpStatus;

import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 图片参数合同 v1（composer-generation-v1 §2.1）：{@code parameters.image.{ratio,resolution,count}}。
 * 模型在 {@code composerCapabilities.parameterSchema.image} 声明可选值；未声明的字段不校验。
 * 发往渠道的尺寸是中性串：显式 {@code WxH} 原样，否则 {@code <ratio>@<tier>}（比例原值不约分），
 * 由适配器映射成各方言。
 */
final class ComposerImageParameters {

    private ComposerImageParameters() {
    }

    static void validate(Map<String, Object> parameters, Map<String, Object> capabilities) {
        if (!(capabilities.get("parameterSchema") instanceof Map<?, ?> schema)
                || !(schema.get("image") instanceof Map<?, ?> imageSchema)
                || !(parameters.get("image") instanceof Map<?, ?> image)) {
            return;
        }
        imageSchema.forEach((field, rule) -> {
            Object value = image.get(field);
            if (value == null || !(rule instanceof Map<?, ?> spec)) return;
            if (spec.get("enum") instanceof List<?> allowed && !allowed.contains(value)) {
                throw invalid("image." + field + " 不支持 " + value + "，可选：" + allowed);
            }
            if ("integer".equals(spec.get("type"))) {
                if (!(value instanceof Integer || value instanceof Long)) {
                    throw invalid("image." + field + " 必须是整数");
                }
                long number = ((Number) value).longValue();
                if (spec.get("min") instanceof Number min && number < min.longValue()
                        || spec.get("max") instanceof Number max && number > max.longValue()) {
                    throw invalid("image." + field + " 超出范围 " + spec.get("min") + "–" + spec.get("max"));
                }
            }
        });
    }

    /** null = 不传尺寸（渠道默认）。 */
    static String size(Map<String, Object> parameters) {
        if (parameters == null || !(parameters.get("image") instanceof Map<?, ?> image)) return null;
        String resolution = text(image.get("resolution"));
        String ratio = text(image.get("ratio"));
        if (resolution != null && resolution.matches("\\d+x\\d+")) return resolution;
        if (ratio != null && ratio.matches("\\d+x\\d+")) return ratio;
        String tier = resolution != null && resolution.matches("(?i)[1-4]k") ? resolution.toLowerCase(Locale.ROOT) : "";
        String frame = ratio != null && ratio.matches("\\d+:\\d+") ? ratio : "";
        return tier.isEmpty() && frame.isEmpty() ? null : frame + "@" + tier;
    }

    private static String text(Object value) {
        return value instanceof String text && !text.isBlank() ? text.trim() : null;
    }

    private static ComposerProblem invalid(String message) {
        return new ComposerProblem(HttpStatus.UNPROCESSABLE_ENTITY, "invalid_parameter", message, false);
    }
}
