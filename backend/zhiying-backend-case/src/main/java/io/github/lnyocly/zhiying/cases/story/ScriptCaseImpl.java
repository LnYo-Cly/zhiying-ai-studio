package io.github.lnyocly.zhiying.cases.story;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.story.dto.SceneSectionDto;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateRequestDTO;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateResponseDTO;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateResponseDTO.ScriptShotDto;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateResponseV2;
import io.github.lnyocly.zhiying.api.story.dto.StoryboardShotDto;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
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

    private static final String STRUCTURED_INSTRUCTIONS = """
            你是一个专业的短剧分镜编剧。根据用户提供的剧情方向，生成"场—镜头"两层结构的分镜脚本。
            必须只输出一个 JSON 对象，不要输出任何其他内容：
            {"scenes":[{"heading":"INT. 地点 - 时间","synopsis":"一句话概要","body":"场正文","music":"低沉电子鼓点","shots":[{"shotSize":"MS","cameraAngle":"eye","cameraMove":"dolly-in","focalLength":35,"visual":"画面描述","dialogue":"台词或旁白","sfx":"音效","durationSeconds":5}]}]}
            heading 使用 "INT. 地点 - 时间"（内景）或 "EXT. 地点 - 时间"（外景）格式，时间如 日/夜/黄昏。
            music 为该场背景音乐的一句话氛围描述，如"低沉电子鼓点""舒缓弦乐"，每场必须给出。
            shotSize 只能取以下英文枚举值：ECU(大特写)、CU(特写)、MCU(中近景)、MS(中景)、WS(全景)、EWS(远景)
            cameraAngle 只能取：eye(平视)、low(仰拍)、high(俯拍)、dutch(斜角)、overhead(顶拍)
            cameraMove 只能取：static(固定)、pan(横摇)、tilt(纵摇)、dolly-in(推镜)、dolly-out(拉镜)、tracking(跟拍)、crane(升降)、handheld(手持)、orbit(环绕)
            focalLength 为镜头焦距（整数毫米），每镜必须按景别选择合理值：特写/大特写 85 或 135，中近景/中景 50 或 65，全景 24 或 35，远景 18 或 24（压缩感可用 135 或 600）。
            visual 必须用专业摄影语言描写，每镜包含三要素：画面构图（该景别+视角下主体与前后景的安排）、人物动作、氛围光线。
            台词只写进 dialogue，音效只写进 sfx，不要混入 visual。示例镜头（供模仿，不要照抄内容）：
            {"shotSize":"CU","cameraAngle":"low","cameraMove":"dolly-in","focalLength":85,"visual":"低角度近景，主角立于雨夜巷口，霓虹灯牌在浅景深外晕成红蓝光斑，雨水顺发梢滴落，侧逆光勾勒出半边面部轮廓","dialogue":"他不会再回来了。","sfx":"雨声渐密，远处闷雷","durationSeconds":6}
            枚举字段只输出英文值，不要输出中文。生成 1-5 个场，每场 3-8 个镜头，durationSeconds 为 3-10。""";

    private static final Set<String> SHOT_SIZES = Set.of("ECU", "CU", "MCU", "MS", "WS", "EWS");
    private static final Set<String> CAMERA_ANGLES = Set.of("eye", "low", "high", "dutch", "overhead");
    private static final Set<String> CAMERA_MOVES =
            Set.of("static", "pan", "tilt", "dolly-in", "dolly-out", "tracking", "crane", "handheld", "orbit");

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
     * V2: generates a scene/shot layered storyboard. Scene and shot ids are
     * generated here (sc_/sh_ + first 8 UUID chars); shot numbers are global 1..N.
     *
     * @throws IllegalStateException with a clear message when the LLM output cannot be parsed
     */
    public ScriptGenerateResponseV2 generateStructured(ScriptGenerateRequestDTO request) {
        String modelId = blankTo(request.modelId(), DEFAULT_MODEL);

        StringBuilder userMessage = new StringBuilder();
        userMessage.append(STRUCTURED_INSTRUCTIONS).append("\n\n");
        if (request.style() != null && !request.style().isBlank()) {
            userMessage.append("风格偏好：").append(request.style()).append("\n");
        }
        if (request.contextAssets() != null && !request.contextAssets().isBlank()) {
            userMessage.append("已知画布资产：").append(request.contextAssets()).append("，保持角色一致性\n");
        }
        userMessage.append("剧情方向：\n").append(request.context());

        try {
            TextGenerationPort.ChatResult result = textGeneration.chat(modelId, userMessage.toString(), List.of());
            return parseStructuredScenes(result.text(), result.modelId());
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            log.error("structured script generation call failed for model={}", modelId, e);
            throw new IllegalStateException("剧本生成调用失败: " + e.getMessage(), e);
        }
    }

    private ScriptGenerateResponseV2 parseStructuredScenes(String rawText, String model) {
        String json = extractJsonObject(rawText);
        JsonNode root;
        try {
            root = json == null ? null : objectMapper.readTree(json);
        } catch (Exception e) {
            root = null;
        }
        JsonNode scenesNode = root == null ? null : root.get("scenes");
        if (scenesNode == null || !scenesNode.isArray() || scenesNode.isEmpty()) {
            throw new IllegalStateException("LLM 输出无法解析为 scenes 结构，原始输出: "
                    + snippet(rawText));
        }

        List<SceneSectionDto> scenes = new ArrayList<>();
        int shotNumber = 0;
        for (JsonNode sceneNode : scenesNode) {
            List<StoryboardShotDto> shots = new ArrayList<>();
            for (JsonNode shotNode : sceneNode.path("shots")) {
                shotNumber++;
                shots.add(new StoryboardShotDto(
                        newShotId(),
                        shotNumber,
                        enumOr(shotNode, "shotSize", SHOT_SIZES, "MS"),
                        enumOr(shotNode, "cameraAngle", CAMERA_ANGLES, "eye"),
                        enumOr(shotNode, "cameraMove", CAMERA_MOVES, "static"),
                        shotNode.path("visual").asText(""),
                        shotNode.path("dialogue").asText(""),
                        shotNode.path("sfx").asText(""),
                        shotNode.path("durationSeconds").asDouble(5),
                        stringList(shotNode.get("characterRefs")),
                        null,
                        null,
                        focalLengthOr(shotNode)));
            }
            scenes.add(new SceneSectionDto(
                    newSceneId(),
                    sceneNode.path("heading").asText(""),
                    sceneNode.path("synopsis").asText(""),
                    sceneNode.path("body").asText(""),
                    null,
                    stringList(sceneNode.get("characterRefs")),
                    shots,
                    false,
                    sceneNode.path("music").asText("")));
        }
        return new ScriptGenerateResponseV2(scenes, model, null);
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
        String stripped = stripCodeFences(text);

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

    /** Strips a leading ``` / ```json code fence, keeping the fenced content. */
    private static String stripCodeFences(String text) {
        if (text == null) {
            return "";
        }
        int fenceStart = text.indexOf("```");
        if (fenceStart < 0) {
            return text;
        }
        int fenceEnd = text.indexOf("```", fenceStart + 3);
        if (fenceEnd <= fenceStart) {
            return text;
        }
        String inner = text.substring(fenceStart + 3, fenceEnd);
        // skip the optional "json" language tag on the first line
        int newline = inner.indexOf('\n');
        if (newline >= 0 && inner.substring(0, newline).trim().equalsIgnoreCase("json")) {
            inner = inner.substring(newline + 1);
        }
        return inner;
    }

    /** Extracts the first top-level JSON object (fences stripped, surrounding prose ignored). */
    private static String extractJsonObject(String text) {
        if (text == null || text.isBlank()) {
            return null;
        }
        String stripped = stripCodeFences(text);
        int start = stripped.indexOf('{');
        int end = stripped.lastIndexOf('}');
        return start >= 0 && end > start ? stripped.substring(start, end + 1) : null;
    }

    /** Focal length in mm; 0 means unset, values outside 8-800 are treated as unset. */
    private static Integer focalLengthOr(JsonNode node) {
        int focalLength = node.path("focalLength").asInt(0);
        return focalLength >= 8 && focalLength <= 800 ? focalLength : 0;
    }

    private static String enumOr(JsonNode node, String field, Set<String> allowed, String fallback) {
        String value = node.path(field).asText("");
        value = value.trim();
        return allowed.contains(value) ? value : fallback;
    }

    private static List<String> stringList(JsonNode node) {
        if (node == null || !node.isArray()) {
            return List.of();
        }
        List<String> values = new ArrayList<>();
        for (JsonNode item : node) {
            if (item.isTextual()) {
                values.add(item.asText());
            }
        }
        return values;
    }

    private static String newSceneId() {
        return "sc_" + UUID.randomUUID().toString().substring(0, 8);
    }

    private static String newShotId() {
        return "sh_" + UUID.randomUUID().toString().substring(0, 8);
    }

    private static String snippet(String text) {
        if (text == null) {
            return "(empty)";
        }
        String t = text.strip();
        return t.length() <= 800 ? t : t.substring(0, 800) + "...";
    }

    private static String blankTo(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }
}
