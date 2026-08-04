package io.github.lnyocly.zhiying.domain.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.model.entity.ProviderEntity;
import java.time.Instant;
import java.util.List;

public interface ProviderRepository {
    List<ProviderEntity> listEnabled();
    List<ProviderEntity> listAll();
    ProviderEntity findById(String id);
    int upsert(String id, String displayName, String baseUrl, String apiKeyCipher,
               boolean enabled, int sortOrder, Instant now);
    int deleteById(String id);
}
