package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.LedgerEntryResponseDTO;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;

import java.util.List;

public interface ICreditCase {
    int balance(String userId);

    List<LedgerEntryEntity> history(String userId, int limit);

    List<LedgerEntryResponseDTO> historyResponses(String userId, int limit);

    void onboardNewUser(String userId, ISubscriptionCase subscriptionCase);

    void provision(String userId);

    int freeze(String userId, int amount, String refType, String refId);

    boolean tryFreeze(String userId, int amount, String refType, String refId);

    void settle(String userId, int amount, String refType, String refId);

    void refund(String userId, int amount, String refType, String refId);

    boolean deduct(String userId, int amount, String refType, String refId);

    void grant(String userId, int amount, String note);

    void grantForRef(String userId, int amount, String refType, String refId, String note);

    void grantMonthly(String userId, int amount, String planId);
}
