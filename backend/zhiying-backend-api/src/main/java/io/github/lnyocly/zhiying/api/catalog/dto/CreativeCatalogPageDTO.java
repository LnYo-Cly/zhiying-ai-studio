package io.github.lnyocly.zhiying.api.catalog.dto;

import java.util.List;

public record CreativeCatalogPageDTO(
        List<CreativeCatalogItemDTO> items,
        int page,
        int pageSize,
        long total
) {
}
