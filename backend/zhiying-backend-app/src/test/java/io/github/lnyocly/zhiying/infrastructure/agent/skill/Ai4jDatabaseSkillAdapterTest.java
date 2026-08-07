package io.github.lnyocly.zhiying.infrastructure.agent.skill;

import io.github.lnyocly.ai4j.agent.AgentRequest;
import io.github.lnyocly.ai4j.agent.skill.AgentSkillScope;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.ISkillCatalogDao;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class Ai4jDatabaseSkillAdapterTest {

    @Test
    void databaseContentBecomesAProvidedVirtualSkill() {
        ISkillCatalogDao dao = mock(ISkillCatalogDao.class);
        Map<String, Object> row = new HashMap<>();
        row.put("publicId", "skill_writer");
        row.put("runtimeName", "writer");
        row.put("displayName", "写作助手");
        row.put("description", "帮助写作");
        row.put("category", "创作");
        row.put("available", true);
        row.put("disableModelInvocation", false);
        row.put("content", "# 写作助手\n\n先确认人物目标。");
        when(dao.listAll()).thenReturn(List.of(row));

        AgentSkillScope scope = new Ai4jSkillCatalogAdapter(dao).agentSkillResolver()
                .resolve(AgentRequest.builder().input("写一段开场").selectedSkills(List.of("writer")).build());

        assertEquals(List.of(), scope.getSkillDirectories());
        assertFalse(scope.isIncludeDefaultSkillRoots());
        assertEquals("writer", scope.getProvidedSkills().get(0).getName());
        assertEquals("database", scope.getProvidedSkills().get(0).getSource());
        assertEquals("# 写作助手\n\n先确认人物目标。", scope.getProvidedSkills().get(0).getContent());
        assertEquals("skill://writer/SKILL.md", scope.getProvidedSkills().get(0).getSkillFilePath());
    }
}
