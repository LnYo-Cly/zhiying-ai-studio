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
    List<PaymentOrder> listFiltered(String gateway, String status, Instant from, Instant to,
                                    int limit, int offset);
    int countFiltered(String gateway, String status, Instant from, Instant to);
    /** paid → refunded（CAS）。0 表示订单非 paid，不允许标记退款。 */
    int markRefunded(String id, Instant now);
    /** pending → closed（CAS）。0 表示订单非 pending，不允许关单。 */
    int markClosed(String id, Instant now);
}
