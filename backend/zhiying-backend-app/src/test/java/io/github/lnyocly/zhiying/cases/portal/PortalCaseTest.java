package io.github.lnyocly.zhiying.cases.portal;

import io.github.lnyocly.zhiying.api.portal.dto.PortalOverviewResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PortalCaseTest {
    private final InMemoryProjects projects = new InMemoryProjects();
    private final PublicSkills skills = new PublicSkills();
    private final FakeCurrentUser currentUser = new FakeCurrentUser();
    private PortalCaseImpl service;

    @BeforeEach
    void setUp() {
        currentUser.id = "usr_owner";
        currentUser.authenticated = true;
        service = new PortalCaseImpl(projects, currentUser, null, skills);
    }

    @Test
    void summaryReturnsStableContractAndOwnedRecentProjects() {
        projects.insert(project("prj_owner", "usr_owner", "我的项目", "active"));
        projects.insert(project("prj_other", "usr_other", "别人的项目", "active"));

        PortalOverviewResponseDTO response = service.summary();

        assertEquals("1", response.schemaVersion());
        assertTrue(response.auth().authenticated());
        assertEquals(List.of("prj_owner"), response.recentProjects().stream()
                .map(PortalOverviewResponseDTO.RecentProjectResponseDTO::id).toList());
        assertTrue(response.banners().isEmpty());
        assertTrue(response.skills().isEmpty());
        assertTrue(response.categories().isEmpty());
        assertTrue(response.works().items().isEmpty());
        assertEquals(false, response.works().hasMore());
        assertTrue(response.composer().enabled());
    }

    @Test
    void summaryProjectsOnlyPublicSkillFields() {
        skills.values.add(new SkillCatalogPort.PublicSkill(
                "skill_storyboard_planner",
                "分镜规划",
                "把一句灵感拆成可执行的镜头路径",
                "/brand/skills/storyboard.svg",
                "编排",
                0,
                true
        ));

        PortalOverviewResponseDTO.SkillResponseDTO skill = service.summary().skills().get(0);

        assertEquals("skill_storyboard_planner", skill.id());
        assertEquals("分镜规划", skill.name());
        assertEquals("把一句灵感拆成可执行的镜头路径", skill.description());
        assertEquals("/brand/skills/storyboard.svg", skill.iconAssetId());
        assertEquals("编排", skill.category());
        assertEquals(0, skill.priceCredits());
        assertTrue(skill.available());
    }

    @Test
    void unauthenticatedSummaryDoesNotReadPrivateProjects() {
        currentUser.authenticated = false;
        projects.insert(project("prj_owner", "usr_owner", "私有项目", "active"));

        PortalOverviewResponseDTO response = service.summary();

        assertEquals(false, response.auth().authenticated());
        assertEquals(true, response.auth().loginRequired());
        assertTrue(response.recentProjects().isEmpty());
    }

    private ProjectEntity project(String id, String owner, String title, String status) {
        Instant now = Instant.now();
        return new ProjectEntity(id, owner, title, null, status, null, now, now);
    }

    private static class FakeCurrentUser implements CurrentUserPort {
        private String id;
        private boolean authenticated;

        @Override
        public String userId() {
            return id;
        }

        @Override
        public boolean authenticated() {
            return authenticated;
        }
    }

    private static class InMemoryProjects implements ProjectRepository {
        private final Map<String, ProjectEntity> values = new HashMap<>();

        @Override
        public List<ProjectEntity> listByOwner(String ownerUserId) {
            return values.values().stream()
                    .filter(project -> ownerUserId.equals(project.getOwnerUserId()))
                    .filter(project -> project.getDeletedAt() == null)
                    .sorted(Comparator.comparing(ProjectEntity::getUpdatedAt).reversed())
                    .toList();
        }

        @Override
        public ProjectEntity findOwned(String id, String ownerUserId) {
            return null;
        }

        @Override
        public int insert(ProjectEntity project) {
            values.put(project.getId(), project);
            return 1;
        }

        @Override
        public int updateOwned(ProjectEntity project) {
            return 0;
        }

        @Override
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) {
            return 0;
        }
    }

    private static class PublicSkills implements SkillCatalogPort {
        private final List<PublicSkill> values = new java.util.ArrayList<>();

        @Override
        public List<PublicSkill> listPublicSkills() {
            return List.copyOf(values);
        }

        @Override
        public List<RuntimeSkill> listRuntimeSkills() {
            return List.of();
        }

        @Override
        public List<SkillDefinition> listDefinitions() {
            return List.of();
        }

        @Override
        public void save(SkillDefinition skill) {
        }

        @Override
        public boolean delete(String publicId) {
            return false;
        }
    }
}
