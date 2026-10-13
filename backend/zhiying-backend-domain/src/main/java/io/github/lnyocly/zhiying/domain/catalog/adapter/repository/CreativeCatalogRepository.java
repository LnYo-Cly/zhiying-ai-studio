package io.github.lnyocly.zhiying.domain.catalog.adapter.repository;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public interface CreativeCatalogRepository {
    record Item(
            String id,
            String kind,
            String name,
            String previewUri,
            String promptPayloadJson,
            String authorId,
            String authorName,
            boolean commercial,
            String tagsJson,
            int sortRank,
            long usageCount,
            String status,
            String modelConstraintsJson,
            boolean favorited
    ) {}

    List<Item> list(String kind, String q, String tag, boolean favoritesOnly, String userId, int limit, int offset);

    long count(String kind, String q, String tag, boolean favoritesOnly, String userId);

    Item find(String id, String userId);

    List<Item> recent(String kind, String userId, int limit);

    void addFavorite(String userId, String itemId, Instant now);

    void removeFavorite(String userId, String itemId);

    boolean recordUsage(String id, String userId, String itemId, String submissionId, String nodeId, Instant now);

    void upsert(Item item, Instant now);

    List<Item> listMine(String kind, String userId, int limit, int offset);

    long countMine(String kind, String userId);

    /** 删除自己创建的条目；非作者或不存在返回 0。 */
    int deleteMine(String id, String userId);
}
