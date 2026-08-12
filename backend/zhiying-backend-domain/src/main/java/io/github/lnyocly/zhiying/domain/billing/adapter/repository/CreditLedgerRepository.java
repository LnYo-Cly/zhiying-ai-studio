package io.github.lnyocly.zhiying.domain.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import java.util.List;

public interface CreditLedgerRepository {
    int insert(LedgerEntryEntity entry);
    List<LedgerEntryEntity> listByUser(String userId, int limit);
    int countByRef(String refType, String refId);
    LedgerEntryEntity findByRef(String type, String refType, String refId);
}
