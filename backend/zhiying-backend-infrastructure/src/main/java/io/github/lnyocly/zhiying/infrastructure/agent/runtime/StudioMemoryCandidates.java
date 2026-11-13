package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * 抽取结果的过滤规则（Y3-PR3 / G6，设计 §4.2）：模型输出 {@code [{kind,text,confidence}]} →
 * 可入库候选。
 *
 * <ul>
 *   <li>{@code confidence < 0.6} 丢弃；</li>
 *   <li>每轮最多保留 5 条（防灌水）；</li>
 *   <li>{@code text} 归一化（去首尾空白、折叠内部空白）后截断到 500 字符；</li>
 *   <li>同一批里 {@code text_hash} 相同的只留第一条；跨批次的去重由
 *       {@code (project_id, text_hash)} 唯一索引兜底（幂等）；</li>
 *   <li>kind 只接受 §4.2 的六类，未知类别丢弃。</li>
 * </ul>
 */
final class StudioMemoryCandidates {

    static final double MIN_CONFIDENCE = 0.6d;
    static final int MAX_PER_TURN = 5;
    static final int MAX_TEXT_CHARS = 500;
    static final Set<String> KINDS =
            Set.of("character", "scene", "style", "decision", "preference", "fact");

    private static final ObjectMapper JSON = new ObjectMapper();

    private StudioMemoryCandidates() {
    }

    record Candidate(String kind, String text, String textHash, double confidence) {
    }

    /** 容忍代码块或前后夹一句解释的 JSON 数组；解析不出数组就当这轮没记住。 */
    static List<Candidate> parse(String raw) {
        List<Candidate> candidates = new ArrayList<>();
        if (raw == null) {
            return candidates;
        }
        int start = raw.indexOf('[');
        int end = raw.lastIndexOf(']');
        if (start < 0 || end <= start) {
            return candidates;
        }
        JsonNode array;
        try {
            array = JSON.readTree(raw.substring(start, end + 1));
        } catch (Exception invalid) {
            return candidates;
        }
        if (array == null || !array.isArray()) {
            return candidates;
        }
        Set<String> seen = new LinkedHashSet<>();
        for (JsonNode node : array) {
            if (candidates.size() >= MAX_PER_TURN) {
                break;
            }
            Candidate candidate = candidate(node);
            if (candidate == null || !seen.add(candidate.textHash())) {
                continue;
            }
            candidates.add(candidate);
        }
        return candidates;
    }

    private static Candidate candidate(JsonNode node) {
        if (node == null || !node.isObject()) {
            return null;
        }
        String kind = node.path("kind").asText("").trim().toLowerCase(Locale.ROOT);
        if (!KINDS.contains(kind)) {
            return null;
        }
        double confidence = node.path("confidence").asDouble(0d);
        if (confidence < MIN_CONFIDENCE) {
            return null;
        }
        String text = normalize(node.path("text").asText(""));
        if (text.isEmpty()) {
            return null;
        }
        if (text.length() > MAX_TEXT_CHARS) {
            text = text.substring(0, MAX_TEXT_CHARS).strip();
        }
        return new Candidate(kind, text, hash(text), Math.min(confidence, 1d));
    }

    /** 去重口径：首尾空白与内部连续空白不影响「是否同一句话」。 */
    static String normalize(String text) {
        return text == null ? "" : text.strip().replaceAll("\\s+", " ");
    }

    /**
     * 去重键，不是安全摘要：只用于 {@code (project_id, text_hash)} 唯一索引，让重复投递天然写不进去
     * （§4.2）。不做任何安全判断，也不参与速率/权限判定。
     */
    static String hash(String normalizedText) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(normalizedText.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException missing) {
            throw new IllegalStateException("SHA-256 unavailable", missing);
        }
    }
}
