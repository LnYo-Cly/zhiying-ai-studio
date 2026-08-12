package io.github.lnyocly.zhiying.domain.billing.model.entity;

import java.time.Instant;

/**
 * 支付订单领域模型。
 *
 * <p>记录一笔订单从创建到完成的全生命周期。{@code status} 字段驱动状态机：
 * <pre>
 *   pending → paid（支付成功，积分已发放）
 *   pending → failed（支付失败 / 签名校验未通过）
 *   pending → cancelled（用户主动取消）
 *   paid    → refunded（退款）
 * </pre>
 *
 * @param id                 订单 ID（zy_pay_ 前缀 + UUID）
 * @param userId             用户 ID
 * @param amountCents        金额（分）
 * @param credits            对应积分数量
 * @param planId             关联套餐 ID（充值可为 null）
 * @param status             订单状态
 * @param gateway            网关标识（epay / alipay / wxpay …）
 * @param gatewayOrderId     网关侧订单号
 * @param gatewayPayUrl      网关返回的支付链接
 * @param gatewayCallbackData 异步回调原始数据（JSON 文本）
 * @param createdAt          创建时间
 * @param updatedAt          最后更新时间
 * @param completedAt        完成（支付成功）时间
 */
public record PaymentOrder(
        String id,
        String userId,
        int amountCents,
        int credits,
        String planId,
        String status,
        String gateway,
        String gatewayOrderId,
        String gatewayPayUrl,
        String gatewayCallbackData,
        Instant createdAt,
        Instant updatedAt,
        Instant completedAt
) {
    /** 订单是否已支付（幂等回调判断用）。 */
    public boolean isPaid() {
        return "paid".equals(status);
    }

    /** 订单是否仍处于待支付状态。 */
    public boolean isPending() {
        return "pending".equals(status);
    }
}
