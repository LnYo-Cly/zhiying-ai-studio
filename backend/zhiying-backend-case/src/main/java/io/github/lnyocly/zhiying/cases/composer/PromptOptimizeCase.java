package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 提示词优化器（BeefTV prompt-optimizer 语义参照）：
 * 把模糊的生图/生视频想法整理成可直接使用的提示词。
 * 五种模式（扩展想法/精修已有/强化风格/适配模型/结合参考），
 * 优化模型与目标生成模型分离；结构化返回由模型输出 JSON 契约承载，
 * 解析失败时整体回落为 optimizedPrompt，保证界面永远有可采用结果。
 * 轻量直调文本口（不走 quote/submit 计费管线），覆盖创作页无项目上下文场景。
 */
@Service
public class PromptOptimizeCase {

    public record OptimizeReference(String kind, String title, String slot, Integer ordinal) {
    }

    public record OptimizeRequest(
            String prompt,
            String mode,
            String targetModel,
            String generationMode,
            String optimizeModelId,
            List<OptimizeReference> references
    ) {
    }

    public record OptimizeResult(
            String optimizedPrompt,
            String negativePrompt,
            List<String> changes,
            List<String> assumptions,
            List<String> variants,
            String modelId
    ) {
    }

    private static final Set<String> MODES = Set.of("expand", "refine", "style", "model-adapt", "reference");
    private static final int MAX_PROMPT_CHARACTERS = 8_000;
    private static final int MAX_REFERENCES = 8;

    private static final String OUTPUT_CONTRACT =
            "只输出一个 JSON 对象，不要输出任何其它文字或 Markdown 围栏。结构："
                    + "{\"optimizedPrompt\":\"可直接用于生成的主提示词\","
                    + "\"negativePrompt\":\"需要规避的元素，没有则给空字符串\","
                    + "\"changes\":[\"相对输入做了什么修改\"],"
                    + "\"assumptions\":[\"你做出的假设，不要编造用户没说的事实\"],"
                    + "\"variants\":[\"最多 2 个备选写法，没有就给空数组\"]}";

    private static final String SYSTEM_PROMPT =
            "你是 AI 影视创作平台的提示词优化器，把用户输入整理成可直接用于图像/视频生成的提示词。"
                    + "规则：保留用户明确表达的意图，不要替用户发明与输入冲突的事实；"
                    + "用具体可视的词写（主体外观、动作、景别、构图、光线氛围、画面风格），视频补充镜头运动；"
                    + "做出的假设写进 assumptions 而不是悄悄塞进提示词；"
                    + "negativePrompt 写需要规避的元素。"
                    + OUTPUT_CONTRACT;

    private final CurrentUserPort currentUser;
    private final TextGenerationPort textProvider;
    private final ObjectMapper mapper;

    @Autowired
    public PromptOptimizeCase(CurrentUserPort currentUser,
                              @Qualifier("specAiTextGenerationPort") TextGenerationPort textProvider,
                              ObjectMapper mapper) {
        this.currentUser = currentUser;
        this.textProvider = textProvider;
        this.mapper = mapper;
    }

    public OptimizeResult optimize(OptimizeRequest request) {
        if (request == null || request.prompt() == null || request.prompt().isBlank()) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "请先输入要优化的提示词。", false);
        }
        if (request.prompt().length() > MAX_PROMPT_CHARACTERS) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "prompt_too_long",
                    "输入内容超过上限 " + MAX_PROMPT_CHARACTERS + " 字符。", false);
        }
        String mode = request.mode() == null ? "refine" : request.mode().trim().toLowerCase(Locale.ROOT);
        if (!MODES.contains(mode)) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "不支持的优化方式：" + mode, false);
        }
        List<OptimizeReference> references = request.references() == null ? List.of() : request.references();
        if ("reference".equals(mode) && references.isEmpty()) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "结合参考模式需要先连接参考素材。", false);
        }
        String model = request.optimizeModelId();
        if (model == null || model.isBlank()) {
            model = textProvider.defaultModelId();
        }
        if (model == null || model.isBlank()) {
            throw problem(HttpStatus.SERVICE_UNAVAILABLE, "model_unavailable", "未配置优化文本模型。", false);
        }
        if (!textProvider.isConfigured(model, "generate")) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "model_unavailable", "所选优化模型当前不可用。", false);
        }

        String userText = userMessage(request.prompt().trim(), mode, request.targetModel(),
                request.generationMode(), references);
        TextGenerationPort.ChatResult result;
        try {
            result = textProvider.chat(currentUser.userId(), model, userText,
                    List.of(Map.of("role", "system", "content", SYSTEM_PROMPT)), "generate");
        } catch (TextGenerationPort.ProviderException exception) {
            throw problem(exception.retryable() ? HttpStatus.BAD_GATEWAY : HttpStatus.UNPROCESSABLE_ENTITY,
                    exception.code(), exception.getMessage(), exception.retryable());
        } catch (Exception exception) {
            throw problem(HttpStatus.BAD_GATEWAY, "provider_error", "提示词优化服务暂时不可用。", true);
        }
        String text = result == null || result.text() == null ? "" : result.text().trim();
        if (text.isBlank()) {
            throw problem(HttpStatus.BAD_GATEWAY, "provider_empty_response", "优化服务返回了空结果。", true);
        }
        return parse(text, request.prompt().trim(), model);
    }

    private String userMessage(String prompt, String mode, String targetModel,
                               String generationMode, List<OptimizeReference> references) {
        StringBuilder message = new StringBuilder();
        message.append("优化方式：").append(modeDirective(mode)).append('\n');
        message.append("目标生成类型：")
                .append(generationMode == null || generationMode.isBlank() ? "image" : generationMode).append('\n');
        if (targetModel != null && !targetModel.isBlank()) {
            message.append("目标生成模型：").append(targetModel).append('\n');
        }
        if (!references.isEmpty()) {
            message.append("已连接的参考素材（只能引用这些，不要假设其它素材）：\n");
            int index = 0;
            for (OptimizeReference reference : references) {
                if (index >= MAX_REFERENCES) break;
                index += 1;
                String title = reference.title() == null || reference.title().isBlank()
                        ? "未命名素材" : reference.title();
                String kind = reference.kind() == null ? "image" : reference.kind();
                message.append("- 第").append(reference.ordinal() == null ? index : reference.ordinal())
                        .append("项（").append(kind).append("）：").append(title).append('\n');
            }
        }
        message.append("用户输入：\n").append(prompt);
        return message.toString();
    }

    private static String modeDirective(String mode) {
        return switch (mode) {
            case "expand" -> "扩展想法：用户只有模糊点子，扩写成完整可生成的画面描述。";
            case "style" -> "强化风格：保留主体与动作，补充景别、构图、光线、氛围与画面风格描述。";
            case "model-adapt" -> "适配模型：按目标生成模型的写法习惯重写提示词。";
            case "reference" -> "结合参考：把已连接参考素材的角色/画面元素自然写进提示词，用第N项指代。";
            default -> "精修提示词：保留用户明确意图，改成更具体、可直接生成的描述。";
        };
    }

    /** 模型可能裹 ```json 围栏或在 JSON 前后加解释——宽容截取首个 JSON 对象。 */
    private OptimizeResult parse(String text, String fallbackPrompt, String model) {
        String candidate = text;
        int fence = candidate.indexOf("```");
        if (fence >= 0) {
            int end = candidate.indexOf("```", fence + 3);
            candidate = end > fence ? candidate.substring(fence + 3, end) : candidate.substring(fence + 3);
            if (candidate.startsWith("json")) candidate = candidate.substring(4);
        }
        int start = candidate.indexOf('{');
        int end = candidate.lastIndexOf('}');
        if (start < 0 || end <= start) {
            return new OptimizeResult(text, "", List.of(), List.of(), List.of(), model);
        }
        try {
            JsonNode node = mapper.readTree(candidate.substring(start, end + 1));
            String optimized = node.path("optimizedPrompt").asText("");
            if (optimized.isBlank()) optimized = node.path("prompt").asText("");
            if (optimized.isBlank()) optimized = fallbackPrompt;
            return new OptimizeResult(
                    optimized,
                    node.path("negativePrompt").asText(""),
                    strings(node.path("changes")),
                    strings(node.path("assumptions")),
                    strings(node.path("variants")).stream().limit(2).toList(),
                    model);
        } catch (Exception exception) {
            return new OptimizeResult(text, "", List.of(), List.of(), List.of(), model);
        }
    }

    private static List<String> strings(JsonNode node) {
        List<String> values = new ArrayList<>();
        if (node.isArray()) {
            node.forEach(item -> {
                String value = item.isTextual() ? item.asText() : item.toString();
                if (!value.isBlank()) values.add(value);
            });
        } else if (node.isTextual() && !node.asText().isBlank()) {
            values.add(node.asText());
        }
        return List.copyOf(values);
    }

    private static ApiProblem problem(HttpStatus status, String code, String message, boolean retryable) {
        return new ApiProblem(status, code, message, retryable);
    }
}
