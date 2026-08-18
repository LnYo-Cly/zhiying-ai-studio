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

    static final class FakeCatalog implements CreativeCatalogRepository {
        final AtomicBoolean favorited = new AtomicBoolean();
        final AtomicBoolean usageRecorded = new AtomicBoolean();
        final Item seed = new Item("fx1", "effect", "故障", "#0ea5e9", "{}", "official", "知影官方",
                true, "[\"科幻\"]", 10, 1, "active", null, false);

        @Override public List<Item> list(String kind, String q, String tag, boolean favoritesOnly, String userId, int limit, int offset) {
            return List.of(seed);
        }
        @Override public long count(String kind, String q, String tag, boolean favoritesOnly, String userId) { return 1; }
        @Override public Item find(String id, String userId) { return seed.id().equals(id) ? seed : null; }
        @Override public List<Item> recent(String kind, String userId, int limit) { return List.of(seed); }
        @Override public void addFavorite(String userId, String itemId, Instant now) { favorited.set(true); }
        @Override public void removeFavorite(String userId, String itemId) { favorited.set(false); }
        @Override public boolean recordUsage(String id, String userId, String itemId, String submissionId, String nodeId, Instant now) {
            usageRecorded.set(true); return true;
        }
        @Override public void upsert(Item item, Instant now) { /* no-op */ }
    }
}
