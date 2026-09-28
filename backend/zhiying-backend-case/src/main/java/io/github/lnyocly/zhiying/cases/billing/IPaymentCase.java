package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.CheckoutResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.PaymentOrderResponseDTO;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public interface IPaymentCase {
    CheckoutResponseDTO createCheckoutResponse(String userId, String planId, Integer amountCents, Integer credits);

    List<PaymentOrderResponseDTO> listOrderResponses(String userId, int page, int size);

    List<PaymentOrderResponseDTO> listAllOrderResponses(int page, int size);

    /** 管理台对账：渠道/状态/创建日期区间筛选（均可空）。 */
    List<PaymentOrderResponseDTO> listFilteredOrderResponses(String gateway, String status,
                                                           Instant from, Instant to,
                                                           int page, int size);

    /** 与 {@link #listFilteredOrderResponses} 同条件的总数，用于分页与导出截断判断。 */
    int countFilteredOrders(String gateway, String status, Instant from, Instant to);

    /** 导出对账行（上限由调用方显式传入）。 */
    List<PaymentOrderResponseDTO> listOrdersForExport(String gateway, String status,
                                                      Instant from, Instant to, int limit);

    /** 关单：pending → closed。非 pending 抛 CONFLICT。 */
    PaymentOrderResponseDTO closeOrder(String orderId);

    /** 退款标记：paid → refunded。仅状态标记；积分扣回由 admin 补录接口另行处理。 */
    PaymentOrderResponseDTO refundOrder(String orderId);

    String handleCallback(String gateway, Map<String, String> params);
}
