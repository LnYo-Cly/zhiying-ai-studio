package io.github.lnyocly.zhiying.domain.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import java.util.List;
import java.util.Map;

public interface CreditLedgerRepository {
    int insert(LedgerEntryEntity entry);
    List<LedgerEntryEntity> listByUser(String userId, int limit);
    int countByRef(String refType, String refId);
    LedgerEntryEntity findByRef(String type, String refType, String refId);
    /** ref_id -> 净已扣积分（正数；deduct 为负、refund 为正，全额退款后为 0）。缺失的 ref 不在 map 中。 */
    default Map<String, Long> sumDeductedByRefs(String refType, List<String> refIds) {
        throw new UnsupportedOperationException("sumDeductedByRefs");
    }
}
