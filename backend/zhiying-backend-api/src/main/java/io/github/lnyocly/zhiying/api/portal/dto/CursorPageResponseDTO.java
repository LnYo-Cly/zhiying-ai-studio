package io.github.lnyocly.zhiying.api.portal.dto;

import java.util.List;

public record CursorPageResponseDTO<T>(
        List<T> items,
        String nextCursor,
        boolean hasMore
) {
    public CursorPageResponseDTO {
        items = items == null ? List.of() : List.copyOf(items);
    }
}
