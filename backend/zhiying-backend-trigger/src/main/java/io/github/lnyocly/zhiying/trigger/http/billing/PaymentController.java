package io.github.lnyocly.zhiying.trigger.http.billing;

import io.github.lnyocly.zhiying.api.billing.dto.CheckoutRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.CheckoutResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.PaymentOrderResponseDTO;
import io.github.lnyocly.zhiying.cases.billing.IPaymentCase;
import io.github.lnyocly.zhiying.cases.identity.IIdentityCase;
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

    private final IIdentityCase identityCase;
    private final IPaymentCase paymentService;

    public PaymentController(IIdentityCase identityCase,
                             IPaymentCase paymentService) {
        this.identityCase = identityCase;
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
    public CheckoutResponseDTO checkout(@RequestBody CheckoutRequestDTO request) {
        return paymentService.createCheckoutResponse(
                identityCase.currentUserId(), request.planId(), request.amountCents(), request.credits());
    }

    /** 当前用户订单列表。 */
    @GetMapping("/orders")
    public List<PaymentOrderResponseDTO> orders(@RequestParam(defaultValue = "1") int page,
                                                @RequestParam(defaultValue = "20") int size) {
        return paymentService.listOrderResponses(identityCase.currentUserId(), page, size);
    }

    /**
     * 支付网关异步回调入口。
     *
     * <p>此端点无需登录验证（需在 SaToken 安全配置中排除），
     * 安全性完全依赖 {@link IPaymentCase#handleCallback} 中的签名校验。
     * 返回 "success" 字符串（易支付协议要求成功返回 success，否则会重试）。
     */
    @PostMapping("/payment/callback/{gateway}")
    public String paymentCallback(@PathVariable String gateway,
                                  @RequestParam Map<String, String> params) {
        return paymentService.handleCallback(gateway, params);
    }

}
