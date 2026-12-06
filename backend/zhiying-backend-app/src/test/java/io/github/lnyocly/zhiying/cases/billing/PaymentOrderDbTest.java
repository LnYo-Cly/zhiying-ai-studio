package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.CheckoutRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.CheckoutResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.PaymentOrderResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.identity.IIdentityCase;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.PaymentOrderRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PaymentOrder;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.trigger.http.billing.PaymentController;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

import java.lang.reflect.Proxy;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 支付订单 SQL 契约与公开下单入口测试：
 * 验证 V79 补齐 closed 状态约束与 gateway_order_id 唯一索引，以及 PaymentController 不接受客户端自报价格。
 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class PaymentOrderDbTest {

    private static final String OWNER = "usr_pay_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);

    @Autowired
    PaymentOrderRepository orders;

    @Autowired
    UserRepository users;

    @Autowired
    JdbcTemplate jdbc;

    @AfterEach
    void cleanup() {
        jdbc.update("delete from billing_payment_order where user_id = ?", OWNER);
        jdbc.update("delete from identity_user where id = ?", OWNER);
    }

    @Test
    void markClosedSucceedsAgainstRealCheckConstraintAndGatewayOrderIdIsUnique() {
        Instant now = Instant.now();
        users.insert(new UserEntity(OWNER, OWNER + "@test.io", OWNER + "@test.io",
                "payment owner", "active", now, now));

        String orderId = "pay_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        String gatewayOrderId = "epay_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        orders.insert(new PaymentOrder(
                orderId, OWNER, 2900, 1000, "basic", "pending",
                "epay", gatewayOrderId, "https://pay.example/submit.php", null, now, now, null));

        assertEquals(1, orders.markClosed(orderId, Instant.now()));
        assertEquals("closed", orders.findById(orderId).status());

        String dupOrderId = "pay_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        assertThrows(DataIntegrityViolationException.class, () -> orders.insert(new PaymentOrder(
                dupOrderId, OWNER, 2900, 1000, "basic", "pending",
                "epay", gatewayOrderId, "https://pay.example/submit.php", null, now, now, null)));
    }

    @Test
    void checkoutRequiresPlanIdAndIgnoresClientAmountAndCredits() throws NoSuchMethodException {
        IIdentityCase identity = (IIdentityCase) Proxy.newProxyInstance(
                IIdentityCase.class.getClassLoader(),
                new Class<?>[]{IIdentityCase.class},
                (proxy, method, args) -> "currentUserId".equals(method.getName()) ? "u1" : null);
        AtomicReference<String> capturedPlan = new AtomicReference<>();
        AtomicReference<Integer> capturedAmount = new AtomicReference<>(999);
        AtomicReference<Integer> capturedCredits = new AtomicReference<>(999);
        IPaymentCase paymentCase = new IPaymentCase() {
            public CheckoutResponseDTO createCheckoutResponse(String userId, String planId, Integer amountCents, Integer credits) {
                capturedPlan.set(planId);
                capturedAmount.set(amountCents);
                capturedCredits.set(credits);
                return new CheckoutResponseDTO("pay_1", "https://pay.example", 2900, 1000, "pending");
            }
            public List<PaymentOrderResponseDTO> listOrderResponses(String userId, int page, int size) { return List.of(); }
            public List<PaymentOrderResponseDTO> listAllOrderResponses(int page, int size) { return List.of(); }
            public List<PaymentOrderResponseDTO> listFilteredOrderResponses(String g, String s, Instant f, Instant t, int p, int sz) { return List.of(); }
            public int countFilteredOrders(String g, String s, Instant f, Instant t) { return 0; }
            public List<PaymentOrderResponseDTO> listOrdersForExport(String g, String s, Instant f, Instant t, int l) { return List.of(); }
            public PaymentOrderResponseDTO closeOrder(String orderId) { return null; }
            public PaymentOrderResponseDTO refundOrder(String orderId) { return null; }
            public String handleCallback(String gateway, Map<String, String> params) { return "success"; }
        };

        PaymentController controller = new PaymentController(identity, paymentCase);
        ApiProblem missingPlan = assertThrows(ApiProblem.class,
                () -> controller.checkout(new CheckoutRequestDTO(null, 1, 999999)));
        assertEquals(HttpStatus.BAD_REQUEST, missingPlan.status());
        assertEquals("PLAN_REQUIRED", missingPlan.code());

        controller.checkout(new CheckoutRequestDTO(" basic ", 1, 999999));
        assertEquals("basic", capturedPlan.get());
        assertNull(capturedAmount.get());
        assertNull(capturedCredits.get());

        RequestMapping mapping = PaymentController.class
                .getMethod("paymentCallback", String.class, Map.class)
                .getAnnotation(RequestMapping.class);
        List<RequestMethod> methods = List.of(mapping.method());
        assertTrue(methods.contains(RequestMethod.GET));
        assertTrue(methods.contains(RequestMethod.POST));
    }
}
