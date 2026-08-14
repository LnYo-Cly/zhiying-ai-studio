package io.github.lnyocly.zhiying.infrastructure.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.PaymentOrderRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PaymentOrder;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IPaymentOrderDao;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;

@Repository
public class PaymentOrderRepositoryAdapter implements PaymentOrderRepository {
    private final IPaymentOrderDao dao;
    public PaymentOrderRepositoryAdapter(IPaymentOrderDao dao) { this.dao = dao; }
    public int insert(PaymentOrder order) { return dao.insert(order); }
    public PaymentOrder findById(String id) { return dao.findById(id); }
    public PaymentOrder findByGatewayOrderId(String gatewayOrderId) { return dao.findByGatewayOrderId(gatewayOrderId); }
    public List<PaymentOrder> listByUser(String userId, int limit, int offset) { return dao.listByUser(userId, limit, offset); }
    public List<PaymentOrder> findAll(int limit, int offset) { return dao.findAll(limit, offset); }
    public int updateStatus(String id, String status, String callbackData, Instant updatedAt, Instant completedAt) {
        return dao.updateStatus(id, status, callbackData, updatedAt, completedAt);
    }
}
