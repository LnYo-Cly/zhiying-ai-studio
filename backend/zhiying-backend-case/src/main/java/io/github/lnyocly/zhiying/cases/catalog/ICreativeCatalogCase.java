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

    /** 用户新建风格（kind 仅 style_preset，作者=自己）。 */
    CreativeCatalogItemDTO createMine(SaveCreativeCatalogItemRequestDTO request);

    CreativeCatalogPageDTO listMine(String kind, int page, int pageSize);

    /** 删除自己创建的条目；非作者或不存在 404。 */
    void deleteMine(String id);
}
