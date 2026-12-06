package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.PaymentOrderResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.PaymentGateway;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.PaymentOrderRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PaymentOrder;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 支付链路测试：验签、回调幂等、状态机 CAS（pending→paid/closed、paid→refunded）、
 * 筛选统计与金额边界。fakes 的 CAS 语义与 {@code IPaymentOrderDao} SQL 保持一致。
 */
class PaymentCaseImplTest {

    static class FakeOrders implements PaymentOrderRepository {
        final Map<String, PaymentOrder> byId = new LinkedHashMap<>();

        public int insert(PaymentOrder order) {
            byId.put(order.id(), order);
            return 1;
        }

        public PaymentOrder findById(String id) {
            return byId.get(id);
        }

        public PaymentOrder findByGatewayOrderId(String gatewayOrderId) {
            return byId.values().stream()
                    .filter(o -> gatewayOrderId.equals(o.gatewayOrderId()))
                    .findFirst().orElse(null);
        }

        public List<PaymentOrder> listByUser(String userId, int limit, int offset) {
            return byId.values().stream().filter(o -> userId.equals(o.userId())).toList();
        }

        public List<PaymentOrder> findAll(int limit, int offset) {
            return new ArrayList<>(byId.values());
        }

        public int updateStatus(String id, String status, String callbackData,
                                Instant updatedAt, Instant completedAt) {
            PaymentOrder o = byId.get(id);
            if (o == null || !"pending".equals(o.status())) return 0;
            byId.put(id, new PaymentOrder(o.id(), o.userId(), o.amountCents(), o.credits(),
                    o.planId(), status, o.gateway(), o.gatewayOrderId(), o.gatewayPayUrl(),
                    callbackData, o.createdAt(), updatedAt, completedAt));
            return 1;
        }

        public List<PaymentOrder> listFiltered(String gateway, String status,
                                               Instant from, Instant to, int limit, int offset) {
            List<PaymentOrder> all = filtered(gateway, status, from, to);
            int lo = Math.min(offset, all.size());
            return all.subList(lo, Math.min(lo + limit, all.size()));
        }

        public int countFiltered(String gateway, String status, Instant from, Instant to) {
            return filtered(gateway, status, from, to).size();
        }

        private List<PaymentOrder> filtered(String gateway, String status, Instant from, Instant to) {
            return byId.values().stream()
                    .filter(o -> gateway == null || gateway.equals(o.gateway()))
                    .filter(o -> status == null || status.equals(o.status()))
                    .filter(o -> from == null || !o.createdAt().isBefore(from))
                    .filter(o -> to == null || o.createdAt().isBefore(to))
                    .sorted(Comparator.comparing(PaymentOrder::createdAt).reversed())
                    .toList();
        }

        public int markRefunded(String id, Instant now) {
            PaymentOrder o = byId.get(id);
            if (o == null || !"paid".equals(o.status())) return 0;
            byId.put(id, new PaymentOrder(o.id(), o.userId(), o.amountCents(), o.credits(),
                    o.planId(), "refunded", o.gateway(), o.gatewayOrderId(), o.gatewayPayUrl(),
                    o.gatewayCallbackData(), o.createdAt(), now, o.completedAt()));
            return 1;
        }

        public int markClosed(String id, Instant now) {
            PaymentOrder o = byId.get(id);
            if (o == null || !"pending".equals(o.status())) return 0;
            byId.put(id, new PaymentOrder(o.id(), o.userId(), o.amountCents(), o.credits(),
                    o.planId(), "closed", o.gateway(), o.gatewayOrderId(), o.gatewayPayUrl(),
                    o.gatewayCallbackData(), o.createdAt(), now, o.completedAt()));
            return 1;
        }
    }

    static class FakeGateway implements PaymentGateway {
        boolean verify = true;
        boolean configured = true;
        final AtomicInteger created = new AtomicInteger();

        public PaymentOrder createOrder(String userId, int amountCents, int credits, String planId) {
            String oid = "gw" + created.incrementAndGet();
            Instant now = Instant.now();
            return new PaymentOrder(null, userId, amountCents, credits, planId, "pending",
                    "epay", oid, "https://pay.example/" + oid, null, now, now, null);
        }

        public boolean verifyCallback(Map<String, String> params) {
            return verify;
        }

        public String gatewayName() {
            return "epay";
        }

        @Override
        public boolean isConfigured() {
            return configured;
        }
    }

    static class Rig {
        final FakeOrders orders = new FakeOrders();
        final FakeGateway gateway = new FakeGateway();
        final AtomicInteger grants = new AtomicInteger();
        final List<Integer> grantAmounts = new ArrayList<>();
        final List<String> grantRefTypes = new ArrayList<>();
        final List<String> grantRefIds = new ArrayList<>();
        final AtomicInteger assignCalls = new AtomicInteger();
        final Map<String, PlanEntity> plans = new LinkedHashMap<>();
        final PaymentCaseImpl service;

        Rig() {
            CreditCaseImpl credits = new CreditCaseImpl(null, null) {
                @Override
                public void grantForRef(String userId, int amount, String refType, String refId, String note) {
                    grants.incrementAndGet();
                    grantAmounts.add(amount);
                    grantRefTypes.add(refType);
                    grantRefIds.add(refId);
                }
            };
            SubscriptionCaseImpl subscriptions = new SubscriptionCaseImpl(null) {
                @Override
                public PlanEntity findPlan(String planId) {
                    return plans.get(planId);
                }

                @Override
                public void assignPlan(String userId, String planId) {
                    assignCalls.incrementAndGet();
                }
            };
            service = new PaymentCaseImpl(orders, credits, subscriptions, gateway);
        }

        PaymentOrder newPaidOrder() {
            PaymentOrder o = service.createOrder("u1", null, 500, 100);
            service.handleCallback("epay", Map.of(
                    "out_trade_no", o.gatewayOrderId(),
                    "trade_status", "TRADE_SUCCESS",
                    "money", "5.00"));
            return orders.findById(o.id());
        }
    }

    private Rig rig() {
        return new Rig();
    }

    @Test
    void invalidSignatureIsRejectedBeforeOrderLookup() {
        Rig r = rig();
        r.gateway.verify = false;
        ApiProblem p = assertThrows(ApiProblem.class,
                () -> r.service.handleCallback("epay", Map.of("out_trade_no", "gw1")));
        assertEquals(HttpStatus.BAD_REQUEST, p.status());
        assertEquals("INVALID_SIGN", p.code());
        assertEquals(0, r.grants.get());
    }

    @Test
    void unknownGatewayIsRejected() {
        Rig r = rig();
        ApiProblem p = assertThrows(ApiProblem.class,
                () -> r.service.handleCallback("alipay", Map.of()));
        assertEquals("UNKNOWN_GATEWAY", p.code());
    }

    @Test
    void successfulCallbackPaysAndGrantsOnce() {
        Rig r = rig();
        PaymentOrder o = r.service.createOrder("u1", null, 500, 100);
        Map<String, String> params = Map.of(
                "out_trade_no", o.gatewayOrderId(),
                "trade_status", "TRADE_SUCCESS",
                "money", "5.00");

        assertEquals("success", r.service.handleCallback("epay", params));
        assertEquals("paid", r.orders.findById(o.id()).status());
        assertNotNull(r.orders.findById(o.id()).completedAt());
        assertEquals(1, r.grants.get());
        assertEquals(List.of(100), r.grantAmounts);
        assertEquals(List.of("payment_order"), r.grantRefTypes);
        assertEquals(List.of(o.id()), r.grantRefIds);

        // 重复回调：直接返回 success，不重复入账
        assertEquals("success", r.service.handleCallback("epay", params));
        assertEquals(1, r.grants.get());
    }

    @Test
    void planCheckoutAssignsPlanOnPaid() {
        Rig r = rig();
        PlanEntity pro = new PlanEntity();
        pro.setId("pro");
        pro.setPriceCents(2900);
        pro.setCreditsMonthly(1000);
        pro.setEnabled(true);
        r.plans.put("pro", pro);

        PaymentOrder o = r.service.createOrder("u1", "pro", null, null);
        assertEquals(2900, o.amountCents());
        assertEquals(1000, o.credits());

        r.service.handleCallback("epay", Map.of(
                "out_trade_no", o.gatewayOrderId(),
                "trade_status", "TRADE_SUCCESS",
                "money", "29"));
        assertEquals(1, r.grants.get());
        assertEquals(1, r.assignCalls.get());
    }

    @Test
    void amountMismatchOrMissingMoneyRejectsSuccessCallbackWithoutGrant() {
        Rig r = rig();
        PaymentOrder o = r.service.createOrder("u1", null, 500, 100);

        for (Map<String, String> badParams : List.of(
                Map.of("out_trade_no", o.gatewayOrderId(), "trade_status", "TRADE_SUCCESS"),
                Map.of("out_trade_no", o.gatewayOrderId(), "trade_status", "TRADE_SUCCESS", "money", "0.01"),
                Map.of("out_trade_no", o.gatewayOrderId(), "trade_status", "TRADE_SUCCESS", "money", "5.001"),
                Map.of("out_trade_no", o.gatewayOrderId(), "trade_status", "TRADE_SUCCESS", "money", "abc"))) {
            ApiProblem problem = assertThrows(ApiProblem.class,
                    () -> r.service.handleCallback("epay", badParams));
            assertEquals(HttpStatus.BAD_REQUEST, problem.status());
            assertEquals("AMOUNT_MISMATCH", problem.code());
        }
        assertEquals("pending", r.orders.findById(o.id()).status());
        assertEquals(0, r.grants.get());
    }

    @Test
    void disabledPlanAndUnconfiguredGatewayAreRejected() {
        Rig r = rig();
        PlanEntity disabled = new PlanEntity();
        disabled.setId("legacy");
        disabled.setPriceCents(1900);
        disabled.setCreditsMonthly(500);
        disabled.setEnabled(false);
        r.plans.put("legacy", disabled);

        ApiProblem disabledErr = assertThrows(ApiProblem.class,
                () -> r.service.createOrder("u1", "legacy", null, null));
        assertEquals("PLAN_DISABLED", disabledErr.code());

        r.gateway.configured = false;
        ApiProblem gwErr = assertThrows(ApiProblem.class,
                () -> r.service.createOrder("u1", null, 500, 100));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, gwErr.status());
        assertEquals("PAYMENT_GATEWAY_NOT_CONFIGURED", gwErr.code());
    }

    @Test
    void failedTradeMarksFailedWithoutGrant() {
        Rig r = rig();
        PaymentOrder o = r.service.createOrder("u1", null, 500, 100);
        r.service.handleCallback("epay", Map.of(
                "out_trade_no", o.gatewayOrderId(), "trade_status", "TRADE_CLOSED"));
        assertEquals("failed", r.orders.findById(o.id()).status());
        assertEquals(0, r.grants.get());
    }

    @Test
    void callbackForUnknownOrderIsNotFound() {
        Rig r = rig();
        ApiProblem p = assertThrows(ApiProblem.class,
                () -> r.service.handleCallback("epay",
                        Map.of("out_trade_no", "nope", "trade_status", "TRADE_SUCCESS")));
        assertEquals(HttpStatus.NOT_FOUND, p.status());
    }

    @Test
    void closeBlocksPendingOrderFromLaterCallbackGrant() {
        Rig r = rig();
        PaymentOrder o = r.service.createOrder("u1", null, 500, 100);
        r.service.closeOrder(o.id());
        assertEquals("closed", r.orders.findById(o.id()).status());

        // 已关单订单收到延迟回调：CAS 失败 -> 返回 success 但不入账
        assertEquals("success", r.service.handleCallback("epay", Map.of(
                "out_trade_no", o.gatewayOrderId(),
                "trade_status", "TRADE_SUCCESS",
                "money", "5.00")));
        assertEquals("closed", r.orders.findById(o.id()).status());
        assertEquals(0, r.grants.get());
    }

    @Test
    void closeAndRefundAreStateGuarded() {
        Rig r = rig();
        PaymentOrder pending = r.service.createOrder("u1", null, 500, 100);

        // pending 不能标记退款
        ApiProblem p1 = assertThrows(ApiProblem.class, () -> r.service.refundOrder(pending.id()));
        assertEquals(HttpStatus.CONFLICT, p1.status());

        // pending → closed；closed 不能再关
        r.service.closeOrder(pending.id());
        assertEquals(HttpStatus.CONFLICT,
                assertThrows(ApiProblem.class, () -> r.service.closeOrder(pending.id())).status());

        // paid → refunded；refunded 不能重复退款，也不能关单
        PaymentOrder paid = r.newPaidOrder();
        r.service.refundOrder(paid.id());
        assertEquals("refunded", r.orders.findById(paid.id()).status());
        assertEquals(HttpStatus.CONFLICT,
                assertThrows(ApiProblem.class, () -> r.service.refundOrder(paid.id())).status());
        assertEquals(HttpStatus.CONFLICT,
                assertThrows(ApiProblem.class, () -> r.service.closeOrder(paid.id())).status());

        // 不存在的订单
        assertEquals(HttpStatus.NOT_FOUND,
                assertThrows(ApiProblem.class, () -> r.service.refundOrder("pay_none")).status());
    }

    @Test
    void createOrderRejectsBadAmountsAndUnknownPlan() {
        Rig r = rig();
        assertEquals("INVALID_AMOUNT",
                assertThrows(ApiProblem.class,
                        () -> r.service.createOrder("u1", null, 0, 100)).code());
        assertEquals("INVALID_CREDITS",
                assertThrows(ApiProblem.class,
                        () -> r.service.createOrder("u1", null, 500, 0)).code());
        assertEquals("PLAN_NOT_FOUND",
                assertThrows(ApiProblem.class,
                        () -> r.service.createOrder("u1", "nope", null, null)).code());
    }

    @Test
    void filteredListHonorsStatusAndDateWindow() {
        Rig r = rig();
        r.newPaidOrder();
        r.newPaidOrder();
        r.service.createOrder("u1", null, 300, 60); // pending

        assertEquals(3, r.service.countFilteredOrders(null, null, null, null));
        assertEquals(2, r.service.countFilteredOrders(null, "paid", null, null));
        assertEquals(1, r.service.countFilteredOrders(null, "pending", null, null));
        assertEquals(0, r.service.countFilteredOrders("wxpay", null, null, null));

        // 日期窗：未来起点排除全部
        Instant future = Instant.now().plusSeconds(3600);
        assertEquals(0, r.service.countFilteredOrders(null, null, future, null));
        Instant past = Instant.now().minusSeconds(3600);
        assertEquals(3, r.service.countFilteredOrders(null, null, past, null));

        List<PaymentOrderResponseDTO> page =
                r.service.listFilteredOrderResponses(null, "paid", null, null, 1, 10);
        assertEquals(2, page.size());
        assertTrue(page.stream().allMatch(o -> o.status().equals("paid")));
    }
}
