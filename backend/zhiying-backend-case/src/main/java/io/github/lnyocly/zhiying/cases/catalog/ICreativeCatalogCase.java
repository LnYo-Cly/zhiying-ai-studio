package io.github.lnyocly.zhiying.cases.catalog;

import io.github.lnyocly.zhiying.api.catalog.dto.CreativeCatalogItemDTO;
import io.github.lnyocly.zhiying.api.catalog.dto.CreativeCatalogPageDTO;
import io.github.lnyocly.zhiying.api.catalog.dto.CreativeCatalogUsageRequestDTO;
import io.github.lnyocly.zhiying.api.catalog.dto.SaveCreativeCatalogItemRequestDTO;

import java.util.List;

public interface ICreativeCatalogCase {
    CreativeCatalogPageDTO list(String kind, String q, String tag, boolean mine, int page, int pageSize);

    CreativeCatalogItemDTO get(String id);

    List<CreativeCatalogItemDTO> recent(String kind, int limit);

    void favorite(String id);

    void unfavorite(String id);

    void reportUsage(String id, CreativeCatalogUsageRequestDTO request);

    CreativeCatalogItemDTO adminSave(SaveCreativeCatalogItemRequestDTO request);
}
