package io.github.lnyocly.zhiying.cases.catalog;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.catalog.dto.CreativeCatalogUsageRequestDTO;
import io.github.lnyocly.zhiying.domain.catalog.adapter.repository.CreativeCatalogRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CreativeCatalogCaseTest {
    @Test
    void listAndFavoriteRoundTrip() {
        FakeCatalog repo = new FakeCatalog();
        CreativeCatalogCaseImpl useCase = new CreativeCatalogCaseImpl(repo, () -> "usr_1", new ObjectMapper());
        var page = useCase.list("effect", null, null, false, 1, 10);
        assertEquals(1, page.items().size());
        assertEquals("fx1", page.items().get(0).id());
        useCase.favorite("fx1");
        assertTrue(repo.favorited.get());
        useCase.reportUsage("fx1", new CreativeCatalogUsageRequestDTO("sub_1", "node_1"));
        assertTrue(repo.usageRecorded.get());
    }

    @Test
    void createMineListMineDeleteMineRoundTrip() {
        FakeCatalog repo = new FakeCatalog();
        CreativeCatalogCaseImpl useCase = new CreativeCatalogCaseImpl(repo, () -> "usr_1", new ObjectMapper());
        var created = useCase.createMine(new io.github.lnyocly.zhiying.api.catalog.dto.SaveCreativeCatalogItemRequestDTO(
                null, "style_preset", "东方志怪", null,
                new ObjectMapper().createObjectNode().put("prompt", "工笔暗彩"),
                null, null, java.util.List.of("仙侠"), null, null, null));
        assertEquals("style_preset", created.kind());
        assertEquals("东方志怪", created.name());
        assertEquals("usr_1", created.authorId());
        var page = useCase.listMine("style_preset", 1, 24);
        assertEquals(1, page.total());
        useCase.deleteMine("fx1");
        org.junit.jupiter.api.Assertions.assertThrows(io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                () -> useCase.deleteMine("missing"));
    }

    @Test
    void createMineRejectsNonStyleKindAndBlankName() {
        FakeCatalog repo = new FakeCatalog();
        CreativeCatalogCaseImpl useCase = new CreativeCatalogCaseImpl(repo, () -> "usr_1", new ObjectMapper());
        org.junit.jupiter.api.Assertions.assertThrows(io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                () -> useCase.createMine(new io.github.lnyocly.zhiying.api.catalog.dto.SaveCreativeCatalogItemRequestDTO(
                        null, "effect", "x", null, null, null, null, null, null, null, null)));
        org.junit.jupiter.api.Assertions.assertThrows(io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                () -> useCase.createMine(new io.github.lnyocly.zhiying.api.catalog.dto.SaveCreativeCatalogItemRequestDTO(
                        null, "style_preset", "  ", null, null, null, null, null, null, null, null)));
    }

    @Test
    void adminSaveAcceptsWorkbenchToolPayload() {
        FakeCatalog repo = new FakeCatalog();
        CreativeCatalogCaseImpl useCase = new CreativeCatalogCaseImpl(repo, () -> "usr_1", new ObjectMapper());
        var saved = useCase.adminSave(new io.github.lnyocly.zhiying.api.catalog.dto.SaveCreativeCatalogItemRequestDTO(
                "cat_wb_new", "workbench_tool", "一键净底", null, workbenchPayload(),
                null, null, null, null, null, null));
        assertEquals("workbench_tool", saved.kind());
        assertEquals("remove the background", saved.promptPayload().get("promptTemplate"));
        assertEquals("cat_wb_new", saved.id());
    }

    @Test
    void adminSaveRejectsMalformedWorkbenchPayloadAndNamesField() {
        FakeCatalog repo = new FakeCatalog();
        CreativeCatalogCaseImpl useCase = new CreativeCatalogCaseImpl(repo, () -> "usr_1", new ObjectMapper());
        var missingTemplate = workbenchPayload();
        missingTemplate.remove("promptTemplate");
        assertInvalidField(useCase, missingTemplate, "promptTemplate");

        var badMedia = workbenchPayload();
        ((com.fasterxml.jackson.databind.node.ObjectNode) badMedia.get("inputContract").get("slots").get(0))
                .putArray("mediaTypes").add("pdf");
        assertInvalidField(useCase, badMedia, "inputContract.slots[0].mediaTypes");

        var requiredZero = workbenchPayload();
        ((com.fasterxml.jackson.databind.node.ObjectNode) requiredZero.get("inputContract").get("slots").get(0))
                .put("minCount", 0);
        assertInvalidField(useCase, requiredZero, "inputContract.slots[0].minCount");

        var duplicateKey = workbenchPayload();
        var extraSlot = ((com.fasterxml.jackson.databind.node.ObjectNode) workbenchPayload()
                .get("inputContract").get("slots").get(0)).deepCopy();
        ((com.fasterxml.jackson.databind.node.ArrayNode) duplicateKey.get("inputContract").get("slots")).add(extraSlot);
        assertInvalidField(useCase, duplicateKey, "inputContract.slots[1].key");
    }

    @Test
    void getFavoriteAndUsageRejectHiddenAndOtherUsersPrivatePresets() {
        FakeCatalog repo = new FakeCatalog();
        repo.store.put("cat_hidden", new CreativeCatalogRepository.Item(
                "cat_hidden", "effect", "隐藏项", null, "{}", "official", "知影官方",
                true, "[]", 10, 0, "hidden", null, false));
        repo.store.put("cat_other", new CreativeCatalogRepository.Item(
                "cat_other", "style_preset", "他人风格", null, "{}", "usr_other", "usr_other",
                false, "[]", 100, 0, "active", null, false));
        repo.store.put("cat_mine", new CreativeCatalogRepository.Item(
                "cat_mine", "style_preset", "我的风格", null, "{}", "usr_1", "usr_1",
                false, "[]", 100, 0, "active", null, false));

        CreativeCatalogCaseImpl useCase = new CreativeCatalogCaseImpl(repo, () -> "usr_1", new ObjectMapper());
        for (String blockedId : List.of("cat_hidden", "cat_other")) {
            var getErr = org.junit.jupiter.api.Assertions.assertThrows(
                    io.github.lnyocly.zhiying.api.error.ApiProblem.class, () -> useCase.get(blockedId));
            assertEquals(org.springframework.http.HttpStatus.NOT_FOUND, getErr.status());
            var favErr = org.junit.jupiter.api.Assertions.assertThrows(
                    io.github.lnyocly.zhiying.api.error.ApiProblem.class, () -> useCase.favorite(blockedId));
            assertEquals(org.springframework.http.HttpStatus.NOT_FOUND, favErr.status());
            var useErr = org.junit.jupiter.api.Assertions.assertThrows(
                    io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                    () -> useCase.reportUsage(blockedId, new CreativeCatalogUsageRequestDTO("sub_1", "node_1")));
            assertEquals(org.springframework.http.HttpStatus.NOT_FOUND, useErr.status());
        }
        assertEquals("cat_mine", useCase.get("cat_mine").id());
        useCase.favorite("cat_mine");
        assertTrue(repo.favorited.get());
        useCase.reportUsage("cat_mine", null);
        assertTrue(repo.usageRecorded.get());
    }

    @Test
    void adminSaveRejectsNullOrBlankName() {
        FakeCatalog repo = new FakeCatalog();
        CreativeCatalogCaseImpl useCase = new CreativeCatalogCaseImpl(repo, () -> "usr_1", new ObjectMapper());
        for (String badName : new String[]{null, "   "}) {
            var err = org.junit.jupiter.api.Assertions.assertThrows(
                    io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                    () -> useCase.adminSave(new io.github.lnyocly.zhiying.api.catalog.dto.SaveCreativeCatalogItemRequestDTO(
                            "cat_bad", "effect", badName, null, null, null, null, null, null, null, null)));
            assertEquals(org.springframework.http.HttpStatus.BAD_REQUEST, err.status());
            assertEquals("INVALID_NAME", err.code());
        }
    }

    @Test
    void extremePageNumberDoesNotOverflowAndBlankDeleteReturnsNotFound() {
        FakeCatalog repo = new FakeCatalog();
        CreativeCatalogCaseImpl useCase = new CreativeCatalogCaseImpl(repo, () -> "usr_1", new ObjectMapper());
        var page = useCase.list(null, null, null, false, Integer.MAX_VALUE, 20);
        assertTrue(page.items().isEmpty());
        assertEquals(1L, page.total());
        var mine = useCase.listMine(null, Integer.MAX_VALUE, 20);
        assertTrue(mine.items().isEmpty());
        assertEquals(1L, mine.total());
        var err = org.junit.jupiter.api.Assertions.assertThrows(
                io.github.lnyocly.zhiying.api.error.ApiProblem.class, () -> useCase.deleteMine("   "));
        assertEquals(org.springframework.http.HttpStatus.NOT_FOUND, err.status());
    }

    private static void assertInvalidField(CreativeCatalogCaseImpl useCase,
                                           com.fasterxml.jackson.databind.node.ObjectNode payload,
                                           String field) {
        var problem = org.junit.jupiter.api.Assertions.assertThrows(
                io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                () -> useCase.adminSave(new io.github.lnyocly.zhiying.api.catalog.dto.SaveCreativeCatalogItemRequestDTO(
                        "cat_wb_bad", "workbench_tool", "坏工具", null, payload,
                        null, null, null, null, null, null)));
        assertEquals(org.springframework.http.HttpStatus.BAD_REQUEST, problem.status());
        assertEquals("INVALID_PROMPT_PAYLOAD", problem.code());
        assertTrue(problem.getMessage().contains(field), "message 应指出字段 " + field + "，实际: " + problem.getMessage());
    }

    private static com.fasterxml.jackson.databind.node.ObjectNode workbenchPayload() {
        var payload = new ObjectMapper().createObjectNode();
        payload.put("promptTemplate", "remove the background");
        var contract = payload.putObject("inputContract");
        contract.put("promptRequired", true);
        var slot = contract.putArray("slots").addObject();
        slot.put("key", "subject").put("name", "主体图");
        slot.putArray("mediaTypes").add("image");
        slot.put("minCount", 1).put("maxCount", 1).put("required", true);
        return payload;
    }

    static final class FakeCatalog implements CreativeCatalogRepository {
        final AtomicBoolean favorited = new AtomicBoolean();
        final AtomicBoolean usageRecorded = new AtomicBoolean();
        final java.util.Map<String, Item> store = new java.util.HashMap<>();
        final Item seed = new Item("fx1", "effect", "故障", "#0ea5e9", "{}", "official", "知影官方",
                true, "[\"科幻\"]", 10, 1, "active", null, false);

        @Override public List<Item> list(String kind, String q, String tag, boolean favoritesOnly, String userId, int limit, int offset) {
            return List.of(seed);
        }
        @Override public long count(String kind, String q, String tag, boolean favoritesOnly, String userId) { return 1; }
        @Override public Item find(String id, String userId) {
            if (store.containsKey(id)) return store.get(id);
            return seed.id().equals(id) ? seed : null;
        }
        @Override public List<Item> recent(String kind, String userId, int limit) { return List.of(seed); }
        @Override public void addFavorite(String userId, String itemId, Instant now) { favorited.set(true); }
        @Override public void removeFavorite(String userId, String itemId) { favorited.set(false); }
        @Override public boolean recordUsage(String id, String userId, String itemId, String submissionId, String nodeId, Instant now) {
            usageRecorded.set(true); return true;
        }
        @Override public void upsert(Item item, Instant now) { store.put(item.id(), item); }
        @Override public List<Item> listMine(String kind, String userId, int limit, int offset) { return List.of(seed); }
        @Override public long countMine(String kind, String userId) { return 1; }
        @Override public int deleteMine(String id, String userId) { return seed.id().equals(id) ? 1 : 0; }
    }
}
