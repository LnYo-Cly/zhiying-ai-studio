package io.github.lnyocly.zhiying.billing.payment;

import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 支付 API。
 *
 * <p>路由设计：
 * <ul>
 *   <li>{@code POST /checkout} —— 需要登录，创建支付订单</li>
 *   <li>{@code GET /orders} —— 需要登录，查询当前用户订单列表</li>
 *   <li>{@code POST /payment/callback/{gateway}} —— 无需登录，由支付网关服务端调用，
 *       通过签名校验保证安全（需要在 SaToken 配置中排除该路径）</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/v1/billing")
public class PaymentController {

    private final CurrentUserService currentUserService;
    private final PaymentService paymentService;

    public PaymentController(CurrentUserService currentUserService,
                             PaymentService paymentService) {
        this.currentUserService = currentUserService;
        this.paymentService = paymentService;
    }

    /**
     * 创建支付订单，返回支付链接。
     *
     * <p>两种模式：
     * <ul>
     *   <li>套餐购买：传 {@code planId}，金额和积分从套餐配置读取</li>
     *   <li>纯积分充值：传 {@code amountCents} + {@code credits}（planId 留空）</li>
     * </ul>
     */
    @PostMapping("/checkout")
    public Map<String, Object> checkout(@RequestBody CheckoutRequest request) {
        String userId = currentUserService.userId();
        PaymentOrder order = paymentService.createOrder(
                userId, request.planId(), request.amountCents(), request.credits());
        return Map.of(
                "orderId", order.id(),
                "payUrl", order.gatewayPayUrl() != null ? order.gatewayPayUrl() : "",
                "amountCents", order.amountCents(),
                "credits", order.credits(),
                "status", order.status()
        );
    }

    /** 当前用户订单列表。 */
    @GetMapping("/orders")
    public List<PaymentOrder> orders(@RequestParam(defaultValue = "1") int page,
                                     @RequestParam(defaultValue = "20") int size) {
        String userId = currentUserService.userId();
        return paymentService.listOrders(userId, page, size);
    }

    /**
     * 支付网关异步回调入口。
     *
     * <p>此端点无需登录验证（需在 SaToken 安全配置中排除），
     * 安全性完全依赖 {@link PaymentService#handleCallback} 中的签名校验。
     * 返回 "success" 字符串（易支付协议要求成功返回 success，否则会重试）。
     */
    @PostMapping("/payment/callback/{gateway}")
    public String paymentCallback(@PathVariable String gateway,
                                  @RequestParam Map<String, String> params) {
        return paymentService.handleCallback(gateway, params);
    }

    /** 下单请求体。 */
    public record CheckoutRequest(
            String planId,        // 套餐 ID（套餐购买模式），可为 null
            Integer amountCents,  // 金额（分），纯充值模式必填
            Integer credits       // 积分数量，纯充值模式必填
    ) {}
}
