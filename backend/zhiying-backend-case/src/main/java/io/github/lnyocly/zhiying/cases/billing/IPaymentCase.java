package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.CheckoutResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.PaymentOrderResponseDTO;

import java.util.List;
import java.util.Map;

public interface IPaymentCase {
    CheckoutResponseDTO createCheckoutResponse(String userId, String planId, Integer amountCents, Integer credits);

    List<PaymentOrderResponseDTO> listOrderResponses(String userId, int page, int size);

    List<PaymentOrderResponseDTO> listAllOrderResponses(int page, int size);

    String handleCallback(String gateway, Map<String, String> params);
}
