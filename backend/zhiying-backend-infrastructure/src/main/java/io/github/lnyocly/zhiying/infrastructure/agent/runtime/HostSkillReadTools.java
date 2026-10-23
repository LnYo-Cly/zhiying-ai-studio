package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort.RuntimeSkill;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor.prop;
import static io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor.tool;

/**
 * 读一个可用技能（enabled 且未删除）的虚拟子文件。`path` 省略或不存在时返回文件清单；
 * 正文按 8000 字符分页，形状与 {@link HostCanvasReadTools#readText} 一致。
 * 技能入口 SKILL.md 仍由 AI4J 作为技能正文提供，这里只读子文件。
 */
final class HostSkillReadTools {

    static final int TEXT_PAGE = 8_000;
    static final int MAX_FILES = 64;

    private final SkillCatalogPort catalog;

    HostSkillReadTools(SkillCatalogPort catalog) {
        this.catalog = catalog;
    }

    static List<Object> toolSpecs() {
        return List.of(
                tool(StudioTool.SKILL_READ_FILE.toolName,
                        "Read one file of an available Skill. Omit path (or pass a path that does not exist) "
                                + "to list the Skill's files. Text pages at " + TEXT_PAGE
                                + " characters; follow nextOffset until it is null.",
                        Map.of("skill", prop("string", "Skill runtime name shown in the catalog"),
                                "path", prop("string", "Relative file path such as references/shot-design.md"),
                                "offset", prop("integer", "Character offset, default 0")),
                        List.of("skill")));
    }

    Map<String, Object> read(Map<String, Object> args) {
        String requested = stringVal(args.get("skill"));
        if (requested == null || requested.isBlank()) {
            return Map.of("ok", false, "error", "skill is required");
        }
        String runtimeName = requested.trim();
        Optional<RuntimeSkill> skill = catalog == null ? Optional.empty() : catalog.findRuntimeSkill(runtimeName);
        if (skill.isEmpty()) {
            return Map.of("ok", false, "error", "skill is unavailable: " + runtimeName);
        }

        String path = stringVal(args.get("path"));
        if (path == null || path.isBlank()) {
            return listing(skill.get(), null);
        }
        String relativePath = path.trim();
        String invalid = invalidPath(relativePath);
        if (invalid != null) {
            return Map.of("ok", false, "error", invalid + ": " + relativePath);
        }
        Optional<String> content = catalog.readSkillFile(skill.get().publicId(), relativePath);
        if (content.isEmpty()) {
            return listing(skill.get(), relativePath);
        }
        return page(skill.get(), relativePath, content.get(), intArg(args.get("offset"), 0));
    }

    private Map<String, Object> listing(RuntimeSkill skill, String missingPath) {
        List<String> all = catalog.listSkillFiles(skill.publicId());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("skill", skill.runtimeName());
        out.put("files", all.subList(0, Math.min(all.size(), MAX_FILES)));
        if (all.size() > MAX_FILES) {
            out.put("truncated", true);
        }
        if (missingPath != null) {
            out.put("note", "file not found: " + missingPath + "; available files listed");
        }
        return out;
    }

    private static Map<String, Object> page(RuntimeSkill skill, String path, String text, int requestedOffset) {
        int offset = Math.max(0, Math.min(requestedOffset, text.length()));
        int end = Math.min(text.length(), offset + TEXT_PAGE);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("skill", skill.runtimeName());
        out.put("path", path);
        out.put("total", text.length());
        out.put("offset", offset);
        out.put("text", text.substring(offset, end));
        out.put("nextOffset", end < text.length() ? end : null);
        return out;
    }

    /** 只接受技能内的相对路径：拒绝绝对路径和任何含 `..` 的路径。 */
    static String invalidPath(String path) {
        if (path.startsWith("/") || path.startsWith("\\")) {
            return "absolute paths are not allowed";
        }
        if (path.length() > 1 && path.charAt(1) == ':') {
            return "absolute paths are not allowed";
        }
        if (path.contains("..")) {
            return "parent segments are not allowed";
        }
        return null;
    }

    private static String stringVal(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static int intArg(Object value, int fallback) {
        if (value instanceof Number number) {
            return number.intValue();
        }
        try {
            return value == null ? fallback : Integer.parseInt(String.valueOf(value).trim());
        } catch (NumberFormatException exception) {
            return fallback;
        }
    }
}
