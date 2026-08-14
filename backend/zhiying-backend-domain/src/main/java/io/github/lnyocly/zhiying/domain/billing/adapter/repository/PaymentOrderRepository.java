package io.github.lnyocly.zhiying.domain.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.model.entity.PaymentOrder;
import java.time.Instant;
import java.util.List;

public interface PaymentOrderRepository {
    int insert(PaymentOrder order);
    PaymentOrder findById(String id);
    PaymentOrder findByGatewayOrderId(String gatewayOrderId);
    List<PaymentOrder> listByUser(String userId, int limit, int offset);
    List<PaymentOrder> findAll(int limit, int offset);
    int updateStatus(String id, String status, String callbackData, Instant updatedAt, Instant completedAt);
}
