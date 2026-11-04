package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort.RuntimeSkill;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** skill_read_file：清单、分页、可用性和路径拒绝。 */
class HostSkillReadToolsTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final String SKILL_ID = "skill_guide";

    @Test
    void listsFilesWhenPathIsOmitted() throws Exception {
        SkillCatalogPort catalog = catalog(files("references/a.md", "a", "references/b.md", "b"));

        JsonNode out = call(executor(catalog), "{\"skill\":\"guide\"}");

        assertTrue(out.path("ok").asBoolean());
        assertEquals("guide", out.path("skill").asText());
        assertEquals(2, out.path("files").size());
        assertEquals("references/a.md", out.path("files").get(0).asText());
        assertFalse(out.has("note"));
    }

    /** path 不存在不是错误：返回清单，模型可以据此换一个路径。 */
    @Test
    void missingPathReturnsTheFileListing() throws Exception {
        JsonNode out = call(executor(catalog(files("references/a.md", "a", "references/b.md", "b"))),
                "{\"skill\":\"guide\",\"path\":\"references/missing.md\"}");

        assertTrue(out.path("ok").asBoolean());
        assertEquals(2, out.path("files").size());
        assertTrue(out.path("note").asText().contains("file not found: references/missing.md"));
    }

    @Test
    void pagesLongFileUntilNextOffsetIsNull() throws Exception {
        String body = "字".repeat(9_000);
        HostStudioToolExecutor executor = executor(catalog(files("references/long.md", body)));

        JsonNode first = call(executor, "{\"skill\":\"guide\",\"path\":\"references/long.md\"}");
        assertEquals(9_000, first.path("total").asInt());
        assertEquals(0, first.path("offset").asInt());
        assertEquals(8_000, first.path("text").asText().length());
        assertEquals(8_000, first.path("nextOffset").asInt());

        JsonNode second = call(executor,
                "{\"skill\":\"guide\",\"path\":\"references/long.md\",\"offset\":8000}");
        assertEquals(1_000, second.path("text").asText().length());
        assertTrue(second.path("nextOffset").isNull());
    }

    @Test
    void rejectsAbsoluteAndParentPathsBeforeReading() throws Exception {
        SkillCatalogPort catalog = catalog(files("references/a.md", "x"));

        for (String path : List.of("/etc/passwd", "../secret.md", "references/../../x",
                "references/a..b.md", "C:/secret.md")) {
            JsonNode out = call(executor(catalog),
                    "{\"skill\":\"guide\",\"path\":\"" + path + "\"}");
            assertFalse(out.path("ok").asBoolean(), path);
            assertTrue(out.path("error").asText().contains("not allowed"), path + ": " + out);
        }
        verify(catalog, never()).readSkillFile(anyString(), anyString());
    }

    /** 禁用或删除的技能：runtime name 查不到，读文件直接不可用。 */
    @Test
    void unavailableSkillIsAnError() throws Exception {
        SkillCatalogPort catalog = mock(SkillCatalogPort.class);
        when(catalog.findRuntimeSkill("guide")).thenReturn(Optional.empty());

        JsonNode out = call(executor(catalog), "{\"skill\":\"guide\"}");

        assertFalse(out.path("ok").asBoolean());
        assertTrue(out.path("error").asText().startsWith("skill is unavailable"));
    }

    @Test
    void skillArgumentIsRequired() throws Exception {
        JsonNode out = call(executor(catalog(files())), "{}");

        assertFalse(out.path("ok").asBoolean());
        assertEquals("skill is required", out.path("error").asText());
    }

    private static HostStudioToolExecutor executor(SkillCatalogPort catalog) {
        return new HostStudioToolExecutor(MAPPER, null, null, catalog);
    }

    private static JsonNode call(HostStudioToolExecutor executor, String args) throws Exception {
        return MAPPER.readTree(executor.execute(
                AgentToolCall.builder().name("skill_read_file").arguments(args).build()));
    }

    private static SkillCatalogPort catalog(Map<String, String> files) {
        SkillCatalogPort catalog = mock(SkillCatalogPort.class);
        when(catalog.findRuntimeSkill("guide")).thenReturn(Optional.of(
                new RuntimeSkill(SKILL_ID, "guide", "技能写作指南", "skill://guide/SKILL.md", "# 指南", false)));
        when(catalog.listSkillFiles(SKILL_ID)).thenReturn(List.copyOf(files.keySet()));
        when(catalog.readSkillFile(eq(SKILL_ID), anyString()))
                .thenAnswer(call -> Optional.ofNullable(files.get(call.getArgument(1))));
        return catalog;
    }

    private static Map<String, String> files(String... pathsAndBodies) {
        Map<String, String> files = new LinkedHashMap<>();
        for (int i = 0; i < pathsAndBodies.length; i += 2) {
            files.put(pathsAndBodies[i], pathsAndBodies[i + 1]);
        }
        return files;
    }
}
