package io.github.lnyocly.zhiying.domain.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.model.entity.PaymentOrder;

import java.util.Map;

/**
 * 支付网关抽象接口。
 *
 * <p>不同支付渠道（易支付、支付宝、微信支付）实现此接口，
 * 由 Case 层在运行时选择具体实现。
 */
public interface PaymentGateway {

    /**
     * 向网关发起下单请求，返回带有支付链接的订单对象。
     *
     * @param userId      用户 ID
     * @param amountCents 金额（分）
     * @param credits     对应积分数量
     * @param planId      关联套餐 ID（纯充值可为 null）
     * @return 已填充网关侧信息（orderId、payUrl）的订单
     */
    PaymentOrder createOrder(String userId, int amountCents, int credits, String planId);

    /**
     * 验证异步回调签名，防止伪造通知。
     *
     * @param params 网关回调的全部参数（key=value）
     * @return true 签名合法；false 签名校验失败
     */
    boolean verifyCallback(Map<String, String> params);

    /** 网关标识（epay / alipay / wxpay …），用于回调路由。 */
    String gatewayName();

    /** 网关凭据与地址是否已配置完整，默认视为可用。 */
    default boolean isConfigured() {
        return true;
    }
}
