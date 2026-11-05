package io.github.lnyocly.zhiying.infrastructure.agent.skill;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.infrastructure.agent.skill.BuiltinSkillInstaller.SkillPackage;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 交付包自身：从 main 资源加载 film-script-workshop，确认安装器能校验它，
 * 并锁定三个子文件与「不得冒称 PASS」的入口约束。
 */
class FilmScriptWorkshopPackageTest {

    private static final String RUNTIME_NAME = "film-script-workshop";

    @Test
    void loadsShippedFilmScriptWorkshopPackage() {
        List<SkillPackage> packages = new BuiltinSkillInstaller(null, new ObjectMapper()).loadPackages();
        SkillPackage skillPackage = packages.stream()
                .filter(candidate -> RUNTIME_NAME.equals(candidate.runtimeName()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("missing builtin package: " + RUNTIME_NAME));

        assertDoesNotThrow(() -> BuiltinSkillInstaller.validate(skillPackage, RUNTIME_NAME));
        assertEquals("影视剧作工作坊", skillPackage.displayName());
        assertEquals("影视创作", skillPackage.category());
        assertEquals(1, skillPackage.version());
        assertEquals(Set.of(
                "references/01-task-intake.md",
                "references/07-shot-design.md",
                "references/12-prompt-translation.md"
        ), skillPackage.files().keySet());
        assertEquals(3, skillPackage.files().size());

        assertTrue(skillPackage.content().contains("Agent 只做人工核对与建议"),
                "SKILL.md must scope the Agent to human review and suggestions");
        assertTrue(skillPackage.content().contains("不得声称剧本或分镜已通过任何自动检查（不得冒称 PASS）"),
                "SKILL.md must keep the no-PASS constraint");
        assertTrue(skillPackage.content().contains("skill_read_file"),
                "SKILL.md must point at skill_read_file");
        assertTrue(skillPackage.files().get("references/01-task-intake.md").contains("canvas_read_storyboard"));
        assertTrue(skillPackage.files().get("references/07-shot-design.md").contains("continuityFromPrev"));
        assertTrue(skillPackage.files().get("references/12-prompt-translation.md").contains("负面"));
    }
}
