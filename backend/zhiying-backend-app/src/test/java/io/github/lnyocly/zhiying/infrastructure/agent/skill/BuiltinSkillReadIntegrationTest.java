package io.github.lnyocly.zhiying.infrastructure.agent.skill;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort.RuntimeSkill;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 端到端读链路（真实 Postgres）：启动安装器写入示例包后，生产 adapter + DAO 能按 runtime name
 * 解析技能、列出子文件并读回正文。覆盖 smoke test 不碰的 findAvailableByRuntimeName /
 * listFilePaths / findFileContent SQL。
 */
@SpringBootTest(properties = {
        "zhiying.composer.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class BuiltinSkillReadIntegrationTest {

    @Autowired
    private SkillCatalogPort catalog;

    @Test
    void installedPackageIsReadableThroughTheCatalog() {
        RuntimeSkill skill = catalog.findRuntimeSkill("skill-authoring-guide").orElseThrow();
        assertTrue(skill.content().startsWith("# 技能写作指南"));
        assertTrue(skill.description().startsWith("说明如何"));
        assertEquals(List.of("references/file-layout.md", "references/writing-checklist.md"),
                catalog.listSkillFiles(skill.publicId()));
        assertTrue(catalog.readSkillFile(skill.publicId(), "references/file-layout.md")
                .orElseThrow().startsWith("# 目录与路径规则"));
        assertTrue(catalog.readSkillFile(skill.publicId(), "references/missing.md").isEmpty());
        assertTrue(catalog.findRuntimeSkill("no-such-skill").isEmpty());
    }
}
