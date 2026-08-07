package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import java.util.List;
import java.util.Map;

public interface ModelCatalogRepository {
    List<Map<String, Object>> listEnabled(String modality);
    Map<String, Object> findById(String id);

    default Map<String, Object> findById(String id, String operation) {
        return findById(id);
    }
}
