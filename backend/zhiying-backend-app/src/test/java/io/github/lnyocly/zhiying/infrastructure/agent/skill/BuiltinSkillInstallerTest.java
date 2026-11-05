package io.github.lnyocly.zhiying.infrastructure.agent.skill;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.ISkillCatalogDao;
import io.github.lnyocly.zhiying.infrastructure.agent.skill.BuiltinSkillInstaller.SkillPackage;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 内置技能包安装：首次插入、未编辑升级、管理员编辑保护、文件同步与限制。 */
class BuiltinSkillInstallerTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final String RUNTIME_NAME = "skill-authoring-guide";

    @Test
    void installsShippedExamplePackage() {
        FakeDao dao = new FakeDao();
        new BuiltinSkillInstaller(dao, MAPPER).run();

        Map<String, Object> row = dao.rows.get(RUNTIME_NAME);
        assertNotNull(row);
        assertEquals("技能写作指南", row.get("displayName"));
        assertEquals("通用", row.get("category"));
        assertEquals(1, row.get("version"));
        assertEquals(1, row.get("builtinVersion"));
        assertEquals(1, row.get("builtinRowVersion"));
        assertTrue(((String) row.get("content")).startsWith("# 技能写作指南"));
        assertEquals(List.of("references/file-layout.md", "references/writing-checklist.md"),
                dao.listFilePaths((String) row.get("publicId")));
    }

    @Test
    void rerunSameVersionKeepsContentAndDropsFilesRemovedFromThePackage() {
        FakeDao dao = new FakeDao();
        BuiltinSkillInstaller installer = new BuiltinSkillInstaller(dao, MAPPER);
        installer.run();
        String id = (String) dao.rows.get(RUNTIME_NAME).get("publicId");
        dao.files.get(id).put("references/manual.md", "旧文件");
        int insertsAfterFirstRun = dao.insertCalls;

        installer.run();

        assertEquals(1, dao.rows.get(RUNTIME_NAME).get("version"));
        assertEquals(insertsAfterFirstRun, dao.insertCalls);
        assertEquals(0, dao.updateCalls);
        assertNull(dao.files.get(id).get("references/manual.md"));
        assertEquals(2, dao.files.get(id).size());
    }

    @Test
    void higherPackageVersionUpdatesAnUneditedSkill() {
        FakeDao dao = new FakeDao();
        BuiltinSkillInstaller installer = new BuiltinSkillInstaller(dao, MAPPER);
        installer.run();

        installer.install(packageV2());

        Map<String, Object> row = dao.rows.get(RUNTIME_NAME);
        assertEquals("# v2 入口", row.get("content"));
        assertEquals("技能写作指南 v2", row.get("displayName"));
        assertEquals(2, row.get("version"));
        assertEquals(2, row.get("builtinVersion"));
        assertEquals(2, row.get("builtinRowVersion"));
        assertEquals(1, dao.updateCalls);
        assertEquals(List.of("references/file-layout.md"),
                dao.listFilePaths((String) row.get("publicId")));
    }

    /** 管理员编辑后 version 与安装基线不再相等：包升级不得覆盖 SKILL.md 与元数据，但文件仍同步。 */
    @Test
    void adminEditIsNotOverwritten() {
        FakeDao dao = new FakeDao();
        BuiltinSkillInstaller installer = new BuiltinSkillInstaller(dao, MAPPER);
        installer.run();
        Map<String, Object> row = dao.rows.get(RUNTIME_NAME);
        row.put("version", 2);
        row.put("content", "# 管理员改写");
        row.put("displayName", "管理员命名");

        installer.install(packageV2());

        assertEquals("# 管理员改写", row.get("content"));
        assertEquals("管理员命名", row.get("displayName"));
        assertEquals(2, row.get("version"));
        assertEquals(1, row.get("builtinVersion"));
        assertEquals(1, row.get("builtinRowVersion"));
        assertEquals(0, dao.updateCalls);
        assertEquals(List.of("references/file-layout.md"),
                dao.listFilePaths((String) row.get("publicId")));
    }

    @Test
    void deletedSkillIsNotResurrected() {
        FakeDao dao = new FakeDao();
        BuiltinSkillInstaller installer = new BuiltinSkillInstaller(dao, MAPPER);
        installer.run();
        Map<String, Object> row = dao.rows.get(RUNTIME_NAME);
        row.put("deletedAt", Instant.now());
        int insertsBeforeInstall = dao.insertCalls;

        installer.install(packageV2());

        assertEquals(1, row.get("version"));
        assertEquals(insertsBeforeInstall, dao.insertCalls);
        assertEquals(0, dao.updateCalls);
    }

    @Test
    void rejectsOversizedFileWithItsPath() {
        SkillPackage skillPackage = new SkillPackage(RUNTIME_NAME, "名", "描述", "通用", 1, "# 入口",
                Map.of("references/big.md", "x".repeat(48_001)));

        IllegalStateException exception = assertThrows(IllegalStateException.class,
                () -> BuiltinSkillInstaller.validate(skillPackage, "test-package"));

        assertTrue(exception.getMessage().contains("references/big.md"), exception.getMessage());
    }

    @Test
    void rejectsMoreThan64Files() {
        Map<String, String> files = new LinkedHashMap<>();
        for (int i = 0; i < 65; i++) {
            files.put("references/f" + i + ".md", "x");
        }
        SkillPackage skillPackage = new SkillPackage(RUNTIME_NAME, "名", "描述", "通用", 1, "# 入口", files);

        IllegalStateException exception = assertThrows(IllegalStateException.class,
                () -> BuiltinSkillInstaller.validate(skillPackage, "test-package"));

        assertTrue(exception.getMessage().contains("65 files"), exception.getMessage());
    }

    @Test
    void rejectsUnsafePaths() {
        for (String path : List.of("../x.md", "/abs.md", "references\\x.md", "C:/x.md")) {
            SkillPackage skillPackage = new SkillPackage(RUNTIME_NAME, "名", "描述", "通用", 1, "# 入口",
                    Map.of(path, "x"));
            IllegalStateException exception = assertThrows(IllegalStateException.class,
                    () -> BuiltinSkillInstaller.validate(skillPackage, "test-package"), path);
            assertTrue(exception.getMessage().contains(path), exception.getMessage());
        }
    }

    private static SkillPackage packageV2() {
        return new SkillPackage(RUNTIME_NAME, "技能写作指南 v2", "v2 描述", "通用", 2, "# v2 入口",
                Map.of("references/file-layout.md", "v2"));
    }

    /** In-memory stand-in for the MyBatis DAO: enough state to assert the installer's decisions. */
    private static final class FakeDao implements ISkillCatalogDao {

        private final Map<String, Map<String, Object>> rows = new LinkedHashMap<>();
        private final Map<String, String> idToName = new HashMap<>();
        private final Map<String, Map<String, String>> files = new HashMap<>();
        private int insertCalls;
        private int updateCalls;

        @Override
        public List<Map<String, Object>> listAll() {
            return new ArrayList<>(rows.values());
        }

        @Override
        public int upsert(String publicId, String runtimeName, String displayName, String description,
                          String iconAssetId, String category, int priceCredits, boolean available,
                          boolean disableModelInvocation, int sortOrder, String content, Instant now) {
            throw new UnsupportedOperationException();
        }

        @Override
        public int delete(String publicId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public Map<String, Object> findAvailableByRuntimeName(String runtimeName) {
            Map<String, Object> row = rows.get(runtimeName);
            return row == null || row.get("deletedAt") != null || !Boolean.TRUE.equals(row.get("enabled"))
                    ? null : row;
        }

        @Override
        public String lockBuiltinInstall() {
            return "";
        }

        @Override
        public Map<String, Object> findAnyByRuntimeName(String runtimeName) {
            return rows.get(runtimeName);
        }

        @Override
        public int insertBuiltin(String id, String runtimeName, String displayName, String description,
                                 String category, String content, int packageVersion, Instant now) {
            Map<String, Object> row = new HashMap<>();
            row.put("publicId", id);
            row.put("runtimeName", runtimeName);
            row.put("displayName", displayName);
            row.put("description", description);
            row.put("category", category);
            row.put("content", content);
            row.put("version", 1);
            row.put("builtinVersion", packageVersion);
            row.put("builtinRowVersion", 1);
            row.put("enabled", true);
            rows.put(runtimeName, row);
            idToName.put(id, runtimeName);
            files.put(id, new LinkedHashMap<>());
            insertCalls++;
            return 1;
        }

        @Override
        public int updateBuiltin(String id, String displayName, String description, String category,
                                 String content, int packageVersion, Instant now) {
            Map<String, Object> row = rows.get(idToName.get(id));
            int version = ((Number) row.get("version")).intValue();
            row.put("displayName", displayName);
            row.put("description", description);
            row.put("category", category);
            row.put("content", content);
            row.put("builtinVersion", packageVersion);
            row.put("builtinRowVersion", version + 1);
            row.put("version", version + 1);
            updateCalls++;
            return 1;
        }

        @Override
        public List<String> listFilePaths(String skillId) {
            return files.get(skillId).keySet().stream().sorted().toList();
        }

        @Override
        public String findFileContent(String skillId, String path) {
            return files.get(skillId).get(path);
        }

        @Override
        public int deleteFiles(String skillId) {
            files.get(skillId).clear();
            return 1;
        }

        @Override
        public int insertFile(String skillId, String path, String content, Instant now) {
            files.get(skillId).put(path, content);
            return 1;
        }
    }
}
