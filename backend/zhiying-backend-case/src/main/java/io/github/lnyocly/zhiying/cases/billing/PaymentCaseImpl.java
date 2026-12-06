package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.CheckoutResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.PaymentOrderResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.PaymentGateway;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.PaymentOrderRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PaymentOrder;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 支付服务：创建订单、查询订单列表、处理异步回调。
 *
 * <p>回调处理是核心幂等路径：
 * <ol>
 *   <li>网关签名验证 —— 防止伪造通知</li>
 *   <li>订单状态机推进 —— 仅 pending → paid，重复回调安全</li>
 *   <li>积分发放 —— 通过 {@link CreditCaseImpl#grant} 写入幂等账本</li>
 * </ol>
 */
@Service
public class PaymentCaseImpl implements IPaymentCase {

    private static final Logger log = LoggerFactory.getLogger(PaymentCaseImpl.class);

    private final PaymentOrderRepository orders;
    private final CreditCaseImpl creditService;
    private final SubscriptionCaseImpl subscriptionService;
    private final PaymentGateway paymentGateway;

    public PaymentCaseImpl(PaymentOrderRepository orders,
                          CreditCaseImpl creditService,
                          SubscriptionCaseImpl subscriptionService,
                          PaymentGateway paymentGateway) {
        this.orders = orders;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
        this.paymentGateway = paymentGateway;
    }

    /**
     * 创建支付订单。
     *
     * <p>如果指定了 {@code planId}，则从套餐配置读取金额和积分数量；
     * 否则使用传入的 {@code amountCents} 和 {@code credits}（纯充值场景）。
     *
     * @param userId      用户 ID
     * @param planId      套餐 ID（可为 null，表示纯充值）
     * @param amountCents 金额（分），planId 为 null 时必填
     * @param credits     积分数量，planId 为 null 时必填
     * @return 已创建的订单（含网关支付链接）
     */
    // 外部支付网关下单 HTTP I/O 放在事务外，避免占死数据库连接池；本地 orders.insert 为单条原子写入。
    public PaymentOrder createOrder(String userId, String planId, Integer amountCents, Integer credits) {
        // 从套餐读取金额和积分
        if (planId != null && !planId.isBlank()) {
            PlanEntity plan = subscriptionService.findPlan(planId);
            if (plan == null) {
                throw new ApiProblem(HttpStatus.NOT_FOUND, "PLAN_NOT_FOUND",
                        "未知套餐: " + planId, false);
            }
            if (!plan.isEnabled()) {
                throw new ApiProblem(HttpStatus.BAD_REQUEST, "PLAN_DISABLED",
                        "套餐未启用: " + planId, false);
            }
            amountCents = plan.getPriceCents();
            credits = plan.getCreditsMonthly();
        }

        if (amountCents == null || amountCents <= 0) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_AMOUNT",
                    "支付金额必须大于 0", false);
        }
        if (credits == null || credits <= 0) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_CREDITS",
                    "积分数量必须大于 0", false);
        }
        if (!paymentGateway.isConfigured()) {
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "PAYMENT_GATEWAY_NOT_CONFIGURED",
                    "支付网关尚未配置，暂无法创建订单", false);
        }

        // 调用网关下单
        PaymentOrder gatewayOrder = paymentGateway.createOrder(userId, amountCents, credits, planId);

        // 生成本地订单 ID 并持久化
        String orderId = "pay_" + UUID.randomUUID().toString().replace("-", "");
        Instant now = Instant.now();
        PaymentOrder order = new PaymentOrder(
                orderId,
                userId,
                amountCents,
                credits,
                planId,
                "pending",
                gatewayOrder.gateway(),
                gatewayOrder.gatewayOrderId(),
                gatewayOrder.gatewayPayUrl(),
                null,
                now,
                now,
                null
        );
        orders.insert(order);

        log.info("[Payment] 订单创建 orderId={}, userId={}, amountCents={}, credits={}, planId={}",
                orderId, userId, amountCents, credits, planId);

        return order;
    }

    public CheckoutResponseDTO createCheckoutResponse(String userId, String planId, Integer amountCents, Integer credits) {
        PaymentOrder order = createOrder(userId, planId, amountCents, credits);
        return new CheckoutResponseDTO(
                order.id(),
                order.gatewayPayUrl() == null ? "" : order.gatewayPayUrl(),
                order.amountCents(),
                order.credits(),
                order.status());
    }

    /** 查询用户订单列表（分页）。 */
    public List<PaymentOrder> listOrders(String userId, int page, int size) {
        int limit = Math.min(Math.max(size, 1), 100);
        int offset = Math.max(page - 1, 0) * limit;
        return orders.listByUser(userId, limit, offset);
    }

    public List<PaymentOrderResponseDTO> listOrderResponses(String userId, int page, int size) {
        return listOrders(userId, page, size).stream().map(PaymentCaseImpl::toResponse).toList();
    }

    public List<PaymentOrderResponseDTO> listAllOrderResponses(int page, int size) {
        int limit = Math.min(Math.max(size, 1), 100);
        int offset = Math.max(page - 1, 0) * limit;
        return orders.findAll(limit, offset).stream().map(PaymentCaseImpl::toResponse).toList();
    }

    public List<PaymentOrderResponseDTO> listFilteredOrderResponses(String gateway, String status,
                                                                  Instant from, Instant to,
                                                                  int page, int size) {
        int limit = Math.min(Math.max(size, 1), 100);
        int offset = Math.max(page - 1, 0) * limit;
        return orders.listFiltered(blankToNull(gateway), blankToNull(status), from, to, limit, offset)
                .stream().map(PaymentCaseImpl::toResponse).toList();
    }

    public int countFilteredOrders(String gateway, String status, Instant from, Instant to) {
        return orders.countFiltered(blankToNull(gateway), blankToNull(status), from, to);
    }

    public List<PaymentOrderResponseDTO> listOrdersForExport(String gateway, String status,
                                                           Instant from, Instant to, int limit) {
        return orders.listFiltered(blankToNull(gateway), blankToNull(status), from, to,
                        Math.max(limit, 1), 0)
                .stream().map(PaymentCaseImpl::toResponse).toList();
    }

    @Transactional
    public PaymentOrderResponseDTO closeOrder(String orderId) {
        PaymentOrder order = orders.findById(orderId);
        if (order == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND",
                    "订单不存在: " + orderId, false);
        }
        if (orders.markClosed(orderId, Instant.now()) == 0) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ORDER_STATE_CONFLICT",
                    "仅待支付订单可关单，当前状态: " + order.status(), false);
        }
        log.info("[Payment] 订单已关单 orderId={}", orderId);
        return toResponse(orders.findById(orderId));
    }

    @Transactional
    public PaymentOrderResponseDTO refundOrder(String orderId) {
        PaymentOrder order = orders.findById(orderId);
        if (order == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND",
                    "订单不存在: " + orderId, false);
        }
        if (orders.markRefunded(orderId, Instant.now()) == 0) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ORDER_STATE_CONFLICT",
                    "仅已支付订单可标记退款，当前状态: " + order.status(), false);
        }
        log.info("[Payment] 订单已标记退款 orderId={}（积分扣回需走 admin grant/deduct 另行处理）", orderId);
        return toResponse(orders.findById(orderId));
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static PaymentOrderResponseDTO toResponse(PaymentOrder order) {
        return new PaymentOrderResponseDTO(
                order.id(),
                order.userId(),
                order.amountCents(),
                order.credits(),
                order.planId(),
                order.status(),
                order.gateway(),
                order.gatewayOrderId(),
                order.gatewayPayUrl(),
                order.gatewayCallbackData(),
                order.createdAt(),
                order.updatedAt(),
                order.completedAt());
    }

    /**
     * 处理支付网关异步回调。
     *
     * <p>流程：签名验证 → 查找订单 → 状态机推进 → 发放积分。
     * 整个方法在事务内执行，重复回调幂等安全。
     *
     * @param gateway 网关标识（路径参数）
     * @param params  回调参数
     * @return 回调处理结果描述
     */
    @Transactional
    public String handleCallback(String gateway, Map<String, String> params) {
        // 目前仅支持易支付
        if (!"epay".equals(gateway)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "UNKNOWN_GATEWAY",
                    "不支持的支付网关: " + gateway, false);
        }

        // 1. 签名验证
        if (!paymentGateway.gatewayName().equals(gateway) || !paymentGateway.verifyCallback(params)) {
            log.warn("[Payment] 回调签名校验失败 gateway={}", gateway);
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_SIGN",
                    "回调签名校验失败", false);
        }

        // 2. 通过网关侧订单号查找本地订单
        String gatewayOrderId = params.get("out_trade_no");
        if (gatewayOrderId == null || gatewayOrderId.isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "MISSING_ORDER_ID",
                    "回调缺少订单号参数", false);
        }

        PaymentOrder order = orders.findByGatewayOrderId(gatewayOrderId);
        if (order == null) {
            log.warn("[Payment] 回调对应订单不存在 gatewayOrderId={}", gatewayOrderId);
            throw new ApiProblem(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND",
                    "订单不存在: " + gatewayOrderId, false);
        }

        // 3. 幂等：已支付的订单不重复处理
        if (order.isPaid()) {
            log.info("[Payment] 订单已支付，忽略重复回调 orderId={}", order.id());
            return "success";  // 返回 success 避免网关重试
        }

        // 4. 状态机推进：pending → paid（支付成功回调必须核对实付金额）
        String tradeStatus = params.get("trade_status");
        String callbackData = params.toString();
        Instant now = Instant.now();

        boolean isSuccess = "TRADE_SUCCESS".equals(tradeStatus);
        if (isSuccess && !matchesAmountCents(params.get("money"), order.amountCents())) {
            log.warn("[Payment] 回调金额与订单不一致 orderId={}, expectedCents={}, actualMoney={}",
                    order.id(), order.amountCents(), params.get("money"));
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "AMOUNT_MISMATCH",
                    "回调金额与订单金额不一致", false);
        }
        String newStatus = isSuccess ? "paid" : "failed";

        int updated = orders.updateStatus(order.id(), newStatus, callbackData, now,
                isSuccess ? now : null);
        if (updated == 0) {
            // 并发场景下可能已被其他线程处理
            log.info("[Payment] 订单状态更新无影响（可能已被处理）orderId={}", order.id());
            return "success";
        }

        // 5. 支付成功 → 幂等发放积分
        if (isSuccess) {
            creditService.grantForRef(order.userId(), order.credits(),
                    "payment_order", order.id(), "支付订单 " + order.id());
            log.info("[Payment] 支付成功，积分已发放 orderId={}, userId={}, credits={}",
                    order.id(), order.userId(), order.credits());

            // 如果关联了套餐，自动升级订阅
            if (order.planId() != null && !order.planId().isBlank()) {
                subscriptionService.assignPlan(order.userId(), order.planId());
                log.info("[Payment] 套餐已升级 orderId={}, planId={}", order.id(), order.planId());
            }
        } else {
            log.info("[Payment] 支付失败 orderId={}, tradeStatus={}", order.id(), tradeStatus);
        }

        return "success";
    }

    private static boolean matchesAmountCents(String rawMoney, int expectedCents) {
        if (rawMoney == null || rawMoney.isBlank()) {
            return false;
        }
        try {
            BigDecimal cents = new BigDecimal(rawMoney.trim()).movePointRight(2);
            return cents.compareTo(BigDecimal.valueOf(expectedCents)) == 0;
        } catch (NumberFormatException e) {
            return false;
        }
    }
}
