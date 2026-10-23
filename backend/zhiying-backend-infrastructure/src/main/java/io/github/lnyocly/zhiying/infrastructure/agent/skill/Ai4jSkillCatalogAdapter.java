package io.github.lnyocly.zhiying.infrastructure.agent.skill;

import io.github.lnyocly.ai4j.agent.skill.AgentSkillResolver;
import io.github.lnyocly.ai4j.agent.skill.AgentSkillScope;
import io.github.lnyocly.ai4j.skill.SkillDescriptor;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.ISkillCatalogDao;
import org.springframework.stereotype.Component;

import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Maps database-owned Skills to both the public catalog and AI4J's request scope. */
@Component
public class Ai4jSkillCatalogAdapter implements SkillCatalogPort {
    private final ISkillCatalogDao dao;

    public Ai4jSkillCatalogAdapter(ISkillCatalogDao dao) {
        this.dao = dao;
    }

    @Override
    public List<PublicSkill> listPublicSkills() {
        return listDefinitions().stream()
                .filter(SkillDefinition::available)
                .map(skill -> new PublicSkill(
                        skill.publicId(), skill.displayName(), skill.description(), skill.iconAssetId(),
                        skill.category(), skill.priceCredits(), true))
                .toList();
    }

    @Override
    public List<RuntimeSkill> listRuntimeSkills() {
        return listDefinitions().stream()
                .filter(SkillDefinition::available)
                .map(this::toRuntimeSkill)
                .toList();
    }

    @Override
    public List<SkillDefinition> listDefinitions() {
        return dao.listAll().stream().map(this::toDefinition).toList();
    }

    @Override
    public Optional<RuntimeSkill> findRuntimeSkill(String runtimeName) {
        if (runtimeName == null || runtimeName.isBlank()) {
            return Optional.empty();
        }
        Map<String, Object> row = dao.findAvailableByRuntimeName(runtimeName.trim());
        return row == null ? Optional.empty() : Optional.of(toRuntimeSkill(toDefinition(row)));
    }

    @Override
    public List<String> listSkillFiles(String skillId) {
        return dao.listFilePaths(skillId);
    }

    @Override
    public Optional<String> readSkillFile(String skillId, String path) {
        return Optional.ofNullable(dao.findFileContent(skillId, path));
    }

    @Override
    public void save(SkillDefinition skill) {
        dao.upsert(skill.publicId(), skill.runtimeName(), skill.displayName(), skill.description(),
                skill.iconAssetId(), skill.category(), skill.priceCredits(), skill.available(),
                skill.disableModelInvocation(), skill.sortOrder(), skill.content(), Instant.now());
    }

    @Override
    public boolean delete(String publicId) {
        return dao.delete(publicId) > 0;
    }

    /** Resolves each run from the current database snapshot; no local Skill root is consulted. */
    public AgentSkillResolver agentSkillResolver() {
        return request -> {
            List<SkillDescriptor> provided = listRuntimeSkills().stream()
                    .map(this::toDescriptor)
                    .toList();
            return AgentSkillScope.builder()
                    .workspaceRoot(Path.of(".").toAbsolutePath().normalize())
                    .skillDirectories(List.of())
                    .includeDefaultSkillRoots(false)
                    .enabledSkillNames(provided.stream().map(SkillDescriptor::getName).toList())
                    .providedSkills(provided)
                    .build();
        };
    }

    private SkillDescriptor toDescriptor(RuntimeSkill skill) {
        return SkillDescriptor.builder()
                .name(skill.runtimeName())
                .description(skill.description())
                .skillFilePath(skill.virtualPath())
                .source("database")
                .disableModelInvocation(skill.disableModelInvocation())
                .content(skill.content())
                .build();
    }

    private RuntimeSkill toRuntimeSkill(SkillDefinition skill) {
        return new RuntimeSkill(
                skill.publicId(), skill.runtimeName(), skill.description(),
                virtualPath(skill.runtimeName()), skill.content(), skill.disableModelInvocation());
    }

    private SkillDefinition toDefinition(Map<String, Object> row) {
        return new SkillDefinition(
                text(row, "publicId"),
                text(row, "runtimeName"),
                text(row, "displayName"),
                text(row, "description"),
                text(row, "iconAssetId"),
                text(row, "category"),
                number(row, "priceCredits", 0),
                bool(row, "available", true),
                bool(row, "disableModelInvocation", false),
                number(row, "sortOrder", 0),
                text(row, "content")
        );
    }

    private static String virtualPath(String runtimeName) {
        return "skill://" + runtimeName + "/SKILL.md";
    }

    private static String text(Map<String, Object> row, String key) {
        Object value = row.get(key);
        return value == null ? "" : String.valueOf(value);
    }

    private static int number(Map<String, Object> row, String key, int fallback) {
        Object value = row.get(key);
        return value instanceof Number number ? number.intValue() : fallback;
    }

    private static boolean bool(Map<String, Object> row, String key, boolean fallback) {
        Object value = row.get(key);
        return value instanceof Boolean booleanValue ? booleanValue : fallback;
    }
}
