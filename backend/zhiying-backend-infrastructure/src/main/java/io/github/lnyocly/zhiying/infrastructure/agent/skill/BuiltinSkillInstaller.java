package io.github.lnyocly.zhiying.infrastructure.agent.skill;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.ISkillCatalogDao;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.core.io.support.ResourcePatternResolver;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Installs the built-in Skill packages shipped under {@code classpath:builtin-skills/<runtime-name>/}.
 *
 * <p>Each package owns one Skill row and its sub-files. Content and metadata are only overwritten
 * while the row is still untouched by an admin: {@code agent_skill.version} is compared with the
 * {@code builtin_row_version} recorded at the last built-in install (no hashing). Sub-files have no
 * admin editing surface in v1, so they are replaced from the package on every startup.
 *
 * <p>A malformed package (missing SKILL.md, oversized file, too many files, bad path) fails startup
 * with the offending path: the package is code, and a broken package must be caught by tests.
 */
@Component
public class BuiltinSkillInstaller implements CommandLineRunner {

    static final String ROOT = "builtin-skills";
    static final String MANIFEST = "manifest.json";
    static final String SKILL_MD = "SKILL.md";
    static final int MAX_FILES = 64;
    static final int MAX_FILE_BYTES = 48_000;
    static final int MAX_SKILL_CHARS = 12_000;
    private static final String RUNTIME_NAME = "^[a-z0-9][a-z0-9._-]{0,127}$";

    private static final Logger log = LoggerFactory.getLogger(BuiltinSkillInstaller.class);

    private final ISkillCatalogDao dao;
    private final ObjectMapper objectMapper;
    private final ResourcePatternResolver resolver = new PathMatchingResourcePatternResolver();

    public BuiltinSkillInstaller(ISkillCatalogDao dao, ObjectMapper objectMapper) {
        this.dao = dao;
        this.objectMapper = objectMapper;
    }

    @Override
    @Transactional
    public void run(String... args) {
        dao.lockBuiltinInstall();
        for (SkillPackage skillPackage : loadPackages()) {
            install(skillPackage);
        }
    }

    List<SkillPackage> loadPackages() {
        Resource[] manifests;
        try {
            manifests = resolver.getResources("classpath*:" + ROOT + "/*/" + MANIFEST);
        } catch (IOException exception) {
            throw new IllegalStateException("cannot scan classpath:" + ROOT, exception);
        }
        List<SkillPackage> packages = new ArrayList<>();
        for (Resource manifest : manifests) {
            packages.add(readPackage(manifest));
        }
        packages.sort(Comparator.comparing(SkillPackage::runtimeName));
        return packages;
    }

    void install(SkillPackage skillPackage) {
        Map<String, Object> row = dao.findAnyByRuntimeName(skillPackage.runtimeName());
        Instant now = Instant.now();
        if (row == null) {
            String id = "skill_" + UUID.randomUUID().toString().replace("-", "");
            dao.insertBuiltin(id, skillPackage.runtimeName(), skillPackage.displayName(),
                    skillPackage.description(), skillPackage.category(), skillPackage.content(),
                    skillPackage.version(), now);
            replaceFiles(id, skillPackage, now);
            log.info("builtin skill installed: {} v{}", skillPackage.runtimeName(), skillPackage.version());
            return;
        }

        String id = String.valueOf(row.get("publicId"));
        if (row.get("deletedAt") != null) {
            log.info("builtin skill {} was deleted by an admin; leaving it deleted", skillPackage.runtimeName());
            return;
        }
        Integer installedVersion = intOrNull(row.get("builtinVersion"));
        Integer baseline = intOrNull(row.get("builtinRowVersion"));
        if (installedVersion == null || baseline == null) {
            log.warn("builtin skill {} collides with an admin-created row; leaving SKILL.md untouched",
                    skillPackage.runtimeName());
            return;
        }
        boolean edited = !baseline.equals(intOrNull(row.get("version")));
        if (edited) {
            log.info("builtin skill {} was edited by an admin; keeping SKILL.md, syncing files",
                    skillPackage.runtimeName());
        } else if (skillPackage.version() > installedVersion) {
            dao.updateBuiltin(id, skillPackage.displayName(), skillPackage.description(),
                    skillPackage.category(), skillPackage.content(), skillPackage.version(), now);
            log.info("builtin skill updated: {} v{} -> v{}", skillPackage.runtimeName(),
                    installedVersion, skillPackage.version());
        } else if (skillPackage.version() < installedVersion) {
            log.info("builtin skill {} has installed v{} newer than package v{}; keeping it",
                    skillPackage.runtimeName(), installedVersion, skillPackage.version());
        }
        replaceFiles(id, skillPackage, now);
    }

    private void replaceFiles(String skillId, SkillPackage skillPackage, Instant now) {
        dao.deleteFiles(skillId);
        for (Map.Entry<String, String> file : skillPackage.files().entrySet()) {
            dao.insertFile(skillId, file.getKey(), file.getValue(), now);
        }
    }

    private SkillPackage readPackage(Resource manifest) {
        try {
            String origin = manifest.toString();
            JsonNode node = objectMapper.readTree(manifest.getInputStream());
            String runtimeName = requiredText(node, "runtimeName", origin);
            if (!runtimeName.matches(RUNTIME_NAME)) {
                throw invalid(origin, "runtimeName must match " + RUNTIME_NAME);
            }
            String displayName = requiredText(node, "displayName", origin);
            String description = requiredText(node, "description", origin);
            String category = requiredText(node, "category", origin);
            JsonNode versionNode = node.path("version");
            if (!versionNode.isInt() || versionNode.asInt() < 1) {
                throw invalid(origin, "version must be a positive integer");
            }

            String base = manifestBase(manifest);
            String skillMd = null;
            Map<String, String> files = new TreeMap<>();
            for (Resource resource : resolver.getResources("classpath*:" + ROOT + "/" + runtimeName + "/**")) {
                String path = relativePath(resource, base);
                if (path == null || path.isEmpty() || path.endsWith("/") || MANIFEST.equals(path)) {
                    continue;
                }
                String content = readUtf8(resource);
                if (SKILL_MD.equals(path)) {
                    skillMd = content;
                } else {
                    files.put(path, content);
                }
            }

            SkillPackage skillPackage = new SkillPackage(runtimeName, displayName, description, category,
                    versionNode.asInt(), skillMd, new LinkedHashMap<>(files));
            validate(skillPackage, origin);
            return skillPackage;
        } catch (IOException exception) {
            throw new IllegalStateException("cannot read builtin skill package: " + manifest, exception);
        }
    }

    /** Size/count/path limits. Fails with the offending package file path, before any DB write. */
    static void validate(SkillPackage skillPackage, String origin) {
        if (skillPackage.content() == null || skillPackage.content().isBlank()) {
            throw invalid(origin, "missing " + SKILL_MD);
        }
        if (utf8Length(skillPackage.content()) > MAX_FILE_BYTES
                || skillPackage.content().length() > MAX_SKILL_CHARS) {
            throw invalid(origin, SKILL_MD + " exceeds " + MAX_FILE_BYTES + " bytes / "
                    + MAX_SKILL_CHARS + " chars");
        }
        if (skillPackage.files().size() > MAX_FILES) {
            throw invalid(origin, "package has " + skillPackage.files().size()
                    + " files, limit " + MAX_FILES);
        }
        for (Map.Entry<String, String> file : skillPackage.files().entrySet()) {
            validateFilePath(file.getKey(), origin);
            int bytes = utf8Length(file.getValue());
            if (bytes > MAX_FILE_BYTES) {
                throw invalid(origin, "file " + file.getKey() + " is " + bytes
                        + " bytes, limit " + MAX_FILE_BYTES);
            }
        }
    }

    /** URL prefix shared by every resource of this package, so `**` results outside it are ignored. */
    private static String manifestBase(Resource manifest) throws IOException {
        String url = manifest.getURL().toString();
        int manifestIndex = url.lastIndexOf(MANIFEST);
        if (manifestIndex < 0) {
            throw new IllegalStateException("unexpected builtin manifest location: " + url);
        }
        return url.substring(0, manifestIndex);
    }

    private static String relativePath(Resource resource, String base) throws IOException {
        String url = resource.getURL().toString();
        return url.startsWith(base) ? url.substring(base.length()) : null;
    }

    private static String readUtf8(Resource resource) throws IOException {
        return new String(resource.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
    }

    private static int utf8Length(String text) {
        return text.getBytes(StandardCharsets.UTF_8).length;
    }

    private static void validateFilePath(String path, String origin) {
        if (path.length() > 256) {
            throw invalid(origin, "file path exceeds 256 chars: " + path);
        }
        if (path.startsWith("/") || path.contains("..") || path.contains("\\")
                || (path.length() > 1 && path.charAt(1) == ':')) {
            throw invalid(origin, "file path must be relative without '..': " + path);
        }
    }

    private static String requiredText(JsonNode node, String field, String origin) {
        JsonNode value = node.path(field);
        if (!value.isTextual() || value.asText().isBlank()) {
            throw invalid(origin, "manifest." + field + " is required");
        }
        return value.asText().trim();
    }

    private static Integer intOrNull(Object value) {
        return value instanceof Number number ? number.intValue() : null;
    }

    private static IllegalStateException invalid(String origin, String message) {
        return new IllegalStateException("invalid builtin skill package " + origin + ": " + message);
    }

    /** One built-in package: the SKILL.md entry, its metadata and its virtual sub-files. */
    record SkillPackage(
            String runtimeName,
            String displayName,
            String description,
            String category,
            int version,
            String content,
            Map<String, String> files
    ) {
    }
}
