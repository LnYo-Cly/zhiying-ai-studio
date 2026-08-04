package io.github.lnyocly.zhiying.cases.story;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateRequestDTO;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateResponseDTO;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateResponseDTO.ScriptShotDto;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Lightweight script-generation service that calls the LLM directly (no ReAct loop)
 * and parses the output into a structured {@link ScriptGenerateResponseDTO}.
 *
 * <p>The {@link AnthropicMessagesDialTone#chat} method hardcodes its own system prompt,
 * so the storyboard-formatting instructions are embedded in the user message.</p>
 */
@Service
public class ScriptCaseImpl implements IScriptCase {

    private static final Logger log = LoggerFactory.getLogger(ScriptCaseImpl.class);

    private static final String DEFAULT_MODEL = "minimax-m3";

    private static final String FORMAT_INSTRUCTIONS = """
            你是一个专业的短剧分镜编剧。根据用户提供的剧情方向，生成结构化的分镜脚本。
            必须输出 JSON 数组格式，不要输出任何其他内容：
            [{"number":1,"shotType":"中景","cameraMove":"慢推","visual":"画面描述","dialogue":"台词或旁白","duration":5}]
            shotType 可选值：特写/近景/中景/全景/远景
            cameraMove 可选值：推/拉/摇/移/跟/固定
            duration 单位为秒，通常 3-10 秒
            生成 3-8 个镜头。""";

    /** Matches a JSON array (possibly wrapped in ```json ... ``` fences). */
    private static final Pattern JSON_ARRAY_PATTERN =
            Pattern.compile("\\[\\s*\\{[\\s\\S]*}\\s*]");

    private final TextGenerationPort textGeneration;
    private final ObjectMapper objectMapper;

    public ScriptCaseImpl(TextGenerationPort textGeneration, ObjectMapper objectMapper) {
        this.textGeneration = textGeneration;
        this.objectMapper = objectMapper;
    }

    public ScriptGenerateResponseDTO generate(ScriptGenerateRequestDTO request) {
        String modelId = blankTo(request.modelId(), DEFAULT_MODEL);

        StringBuilder userMessage = new StringBuilder();
        userMessage.append(FORMAT_INSTRUCTIONS).append("\n\n");
        if (request.style() != null && !request.style().isBlank()) {
            userMessage.append("风格偏好：").append(request.style()).append("\n");
        }
        userMessage.append("剧情方向：\n").append(request.context());

        try {
            TextGenerationPort.ChatResult result = textGeneration.chat(modelId, userMessage.toString(), List.of());
            String rawText = result.text();
            String model = result.modelId();

            List<ScriptShotDto> shots = parseShots(rawText);
            if (shots.isEmpty()) {
                log.warn("script generation parse failed, returning raw text (model={})", model);
                return new ScriptGenerateResponseDTO(List.of(), model, rawText);
            }
            return new ScriptGenerateResponseDTO(shots, model, null);
        } catch (Exception e) {
            log.error("script generation call failed for model={}", modelId, e);
            return new ScriptGenerateResponseDTO(List.of(), modelId,
                    "LLM call failed: " + e.getMessage());
        }
    }

    /**
     * Extract the JSON array from raw LLM text and parse it into shot DTOs.
     * Handles markdown fences ({@code ```json ... ```}) and surrounding prose.
     */
    private List<ScriptShotDto> parseShots(String rawText) {
        if (rawText == null || rawText.isBlank()) {
            return List.of();
        }

        String json = extractJsonArray(rawText);
        if (json == null) {
            return List.of();
        }

        try {
            List<ScriptShotDto> shots = objectMapper.readValue(json, new TypeReference<>() {});
            return new ArrayList<>(shots);
        } catch (Exception e) {
            log.warn("failed to parse script JSON: {}", e.getMessage());
            return List.of();
        }
    }

    private String extractJsonArray(String text) {
        // Strip markdown code fences first
        String stripped = text;
        int fenceStart = stripped.indexOf("```");
        if (fenceStart >= 0) {
            int fenceEnd = stripped.indexOf("```", fenceStart + 3);
            if (fenceEnd > fenceStart) {
                String inner = stripped.substring(fenceStart + 3, fenceEnd);
                // skip the optional "json" language tag on the first line
                int newline = inner.indexOf('\n');
                if (newline >= 0 && inner.substring(0, newline).trim().equalsIgnoreCase("json")) {
                    inner = inner.substring(newline + 1);
                }
                stripped = inner;
            }
        }

        Matcher matcher = JSON_ARRAY_PATTERN.matcher(stripped);
        if (matcher.find()) {
            return matcher.group();
        }
        // Fallback: try the entire stripped text in case the regex missed edge cases
        String trimmed = stripped.trim();
        if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
            return trimmed;
        }
        return null;
    }

    private static String blankTo(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }
}
