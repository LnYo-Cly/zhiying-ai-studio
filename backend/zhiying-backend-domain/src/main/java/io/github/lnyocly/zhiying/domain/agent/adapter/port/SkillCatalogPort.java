package io.github.lnyocly.zhiying.domain.agent.adapter.port;

import java.util.List;
import java.util.Optional;

/**
 * Server-owned public Skill catalog. Internal files and runtime names never cross the HTTP boundary.
 */
public interface SkillCatalogPort {
    List<PublicSkill> listPublicSkills();

    List<RuntimeSkill> listRuntimeSkills();

    List<SkillDefinition> listDefinitions();

    /** One enabled, non-deleted Skill by model-visible runtime name. */
    Optional<RuntimeSkill> findRuntimeSkill(String runtimeName);

    /** Paths of a Skill's virtual sub-files, ordered for stable listing. */
    List<String> listSkillFiles(String skillId);

    /** One sub-file body; empty when the path does not belong to the Skill. */
    Optional<String> readSkillFile(String skillId, String path);

    void save(SkillDefinition skill);

    boolean delete(String publicId);

    default List<RuntimeSkill> resolvePublicIds(List<String> publicIds) {
        if (publicIds == null || publicIds.isEmpty()) return List.of();
        var requested = publicIds.stream().filter(id -> id != null && !id.isBlank()).distinct().toList();
        var resolved = listRuntimeSkills().stream()
                .filter(skill -> requested.contains(skill.publicId()))
                .toList();
        if (resolved.size() != requested.size()) {
            throw new IllegalArgumentException("Skill is unavailable");
        }
        return resolved;
    }

    record PublicSkill(
            String publicId,
            String displayName,
            String description,
            String iconAssetId,
            String category,
            Integer priceCredits,
            boolean available
    ) {}

    record RuntimeSkill(
            String publicId,
            String runtimeName,
            String description,
            String virtualPath,
            String content,
            boolean disableModelInvocation
    ) {}

    record SkillDefinition(
            String publicId,
            String runtimeName,
            String displayName,
            String description,
            String iconAssetId,
            String category,
            int priceCredits,
            boolean available,
            boolean disableModelInvocation,
            int sortOrder,
            String content
    ) {}
}
