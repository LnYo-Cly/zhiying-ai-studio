package io.github.lnyocly.zhiying.infrastructure.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.infrastructure.library.dao.IAssetDao;
import io.github.lnyocly.zhiying.infrastructure.library.dao.IAssetFileDao;
import io.github.lnyocly.zhiying.infrastructure.library.dao.po.AssetFilePO;
import io.github.lnyocly.zhiying.infrastructure.library.dao.po.AssetPO;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AssetBatchRepositoryAdapterTest {

    @Test
    void assetAdapterShortCircuitsEmptyAndDeduplicatesBatchIds() {
        IAssetDao dao = mock(IAssetDao.class);
        AssetRepositoryAdapter adapter = new AssetRepositoryAdapter(dao);

        assertTrue(adapter.findByProjectAndIds("p1", List.of()).isEmpty());
        assertTrue(adapter.findByProjectAndIds("p1", Arrays.asList(null, "", "  ")).isEmpty());
        assertTrue(adapter.findByProjectAndIds(null, List.of("ast_1")).isEmpty());
        verify(dao, never()).listByProjectAndIds(anyString(), anyList());

        Instant now = Instant.parse("2026-12-05T12:00:00Z");
        AssetPO po1 = new AssetPO("ast_1", "p1", "u1", "image", "A1", "active", "[]", "{}",
                null, null, null, now, now);
        AssetPO po2 = new AssetPO("ast_2", "p1", "u1", "image", "A2", "active", "[]", "{}",
                null, null, null, now, now);
        when(dao.listByProjectAndIds("p1", List.of("ast_1", "ast_2"))).thenReturn(List.of(po1, po2));

        Map<String, AssetEntity> result = adapter.findByProjectAndIds("p1",
                Arrays.asList("ast_1", " ", "ast_2", "ast_1", null));

        assertEquals(2, result.size());
        assertEquals("A1", result.get("ast_1").getName());
        assertEquals("A2", result.get("ast_2").getName());
        verify(dao).listByProjectAndIds("p1", List.of("ast_1", "ast_2"));
    }

    @Test
    void assetFileAdapterShortCircuitsEmptyDeduplicatesAndGroupsInOrder() {
        IAssetFileDao dao = mock(IAssetFileDao.class);
        AssetFileRepositoryAdapter adapter = new AssetFileRepositoryAdapter(dao);

        assertTrue(adapter.listByAssets(List.of()).isEmpty());
        assertTrue(adapter.listByAssets(Arrays.asList(null, "  ")).isEmpty());
        verify(dao, never()).listByAssets(anyList());

        Instant t1 = Instant.parse("2026-12-05T12:00:00Z");
        Instant t2 = Instant.parse("2026-12-05T12:01:00Z");
        AssetFilePO f1 = new AssetFilePO("f1", "ast_1", "original", "storage://f1", "h1", 10, "a.png", "image/png", t1);
        f1.setObjectHash("oh1");
        AssetFilePO f2 = new AssetFilePO("f2", "ast_1", "preview", "storage://f2", "h2", 5, "a-p.png", "image/png", t2);
        f2.setObjectHash("oh2");
        AssetFilePO f3 = new AssetFilePO("f3", "ast_2", "original", "storage://f3", "h3", 20, "b.png", "image/png", t1);
        when(dao.listByAssets(List.of("ast_1", "ast_2"))).thenReturn(List.of(f1, f2, f3));

        Map<String, List<AssetFileEntity>> grouped = adapter.listByAssets(
                Arrays.asList("ast_1", "ast_2", "ast_1", null, ""));

        assertEquals(2, grouped.size());
        assertEquals(List.of("f1", "f2"), grouped.get("ast_1").stream().map(AssetFileEntity::getId).toList());
        assertEquals("oh2", grouped.get("ast_1").get(1).getObjectHash());
        assertEquals(List.of("f3"), grouped.get("ast_2").stream().map(AssetFileEntity::getId).toList());
        verify(dao).listByAssets(List.of("ast_1", "ast_2"));
    }
}
