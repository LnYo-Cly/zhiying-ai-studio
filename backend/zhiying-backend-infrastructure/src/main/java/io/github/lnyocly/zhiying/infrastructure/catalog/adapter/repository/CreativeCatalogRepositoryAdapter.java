package io.github.lnyocly.zhiying.infrastructure.catalog.adapter.repository;

import io.github.lnyocly.zhiying.domain.catalog.adapter.repository.CreativeCatalogRepository;
import io.github.lnyocly.zhiying.infrastructure.catalog.dao.ICreativeCatalogDao;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Repository
public class CreativeCatalogRepositoryAdapter implements CreativeCatalogRepository {
    private final ICreativeCatalogDao dao;

    public CreativeCatalogRepositoryAdapter(ICreativeCatalogDao dao) {
        this.dao = dao;
    }

    @Override
    public List<Item> list(String kind, String q, String tag, boolean favoritesOnly, String userId, int limit, int offset) {
        return dao.list(kind, q, tag, favoritesOnly, userId, limit, offset).stream().map(this::map).toList();
    }

    @Override
    public long count(String kind, String q, String tag, boolean favoritesOnly, String userId) {
        return dao.count(kind, q, tag, favoritesOnly, userId);
    }

    @Override
    public Item find(String id, String userId) {
        Map<String, Object> row = dao.find(id, userId);
        return row == null ? null : map(row);
    }

    @Override
    public List<Item> recent(String kind, String userId, int limit) {
        return dao.recent(kind, userId, limit).stream().map(this::map).toList();
    }

    @Override
    public void addFavorite(String userId, String itemId, Instant now) {
        dao.addFavorite(userId, itemId, now);
    }

    @Override
    public void removeFavorite(String userId, String itemId) {
        dao.removeFavorite(userId, itemId);
    }

    @Override
    @Transactional
    public boolean recordUsage(String id, String userId, String itemId, String submissionId, String nodeId, Instant now) {
        int inserted = dao.insertUsage(id, userId, itemId, submissionId, nodeId, now);
        if (inserted == 1) dao.bumpUsage(itemId, now);
        return inserted == 1;
    }

    @Override
    public void upsert(Item item, Instant now) {
        dao.upsert(
                item.id(), item.kind(), item.name(), item.previewUri(), item.promptPayloadJson(),
                item.authorId(), item.authorName(), item.commercial(), item.tagsJson(), item.sortRank(),
                item.usageCount(), item.status(), item.modelConstraintsJson(), now
        );
    }

    @Override
    public List<Item> listMine(String kind, String userId, int limit, int offset) {
        return dao.listMine(kind, userId, limit, offset).stream().map(this::map).toList();
    }

    @Override
    public long countMine(String kind, String userId) {
        return dao.countMine(kind, userId);
    }

    @Override
    public int deleteMine(String id, String userId) {
        return dao.deleteMine(id, userId);
    }

    private Item map(Map<String, Object> row) {
        return new Item(
                str(row.get("id")),
                str(row.get("kind")),
                str(row.get("name")),
                str(row.get("previewUri")),
                str(row.get("promptPayloadJson")),
                str(row.get("authorId")),
                str(row.get("authorName")),
                bool(row.get("commercial")),
                str(row.get("tagsJson")),
                num(row.get("sortRank"), 0),
                num(row.get("usageCount"), 0L),
                str(row.get("status")),
                str(row.get("modelConstraintsJson")),
                bool(row.get("favorited"))
        );
    }

    private static String str(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static boolean bool(Object value) {
        if (value instanceof Boolean b) return b;
        return "t".equalsIgnoreCase(String.valueOf(value)) || "true".equalsIgnoreCase(String.valueOf(value));
    }

    private static int num(Object value, int fallback) {
        if (value instanceof Number n) return n.intValue();
        try { return value == null ? fallback : Integer.parseInt(String.valueOf(value)); } catch (Exception e) { return fallback; }
    }

    private static long num(Object value, long fallback) {
        if (value instanceof Number n) return n.longValue();
        try { return value == null ? fallback : Long.parseLong(String.valueOf(value)); } catch (Exception e) { return fallback; }
    }
}
