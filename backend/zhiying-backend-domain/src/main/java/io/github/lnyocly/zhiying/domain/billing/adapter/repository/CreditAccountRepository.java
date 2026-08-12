package io.github.lnyocly.zhiying.domain.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import java.time.Instant;
import java.util.List;

public interface CreditAccountRepository {
    CreditAccountEntity findById(String userId);

    /**
     * Transaction-scoped account read. Database adapters override this with
     * SELECT ... FOR UPDATE; in-memory implementations can use findById.
     */
    default CreditAccountEntity findByIdForUpdate(String userId) {
        return findById(userId);
    }

    int upsert(String userId, int balance, int frozen, Instant now);
    int freeze(String userId, int amount, Instant now);
    int settle(String userId, int amount, Instant now);
    int refund(String userId, int amount, Instant now);
    int deduct(String userId, int amount, Instant now);
    int grant(String userId, int amount, Instant now);
    List<CreditAccountEntity> listAll();
}
