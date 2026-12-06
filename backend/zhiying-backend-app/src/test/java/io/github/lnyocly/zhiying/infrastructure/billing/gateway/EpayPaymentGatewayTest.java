package io.github.lnyocly.zhiying.infrastructure.billing.gateway;

import io.github.lnyocly.zhiying.domain.billing.model.entity.PaymentOrder;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class EpayPaymentGatewayTest {

    @Test
    void blankApiKeyRejectsEvenMatchingEmptyKeySignature() {
        EpayPaymentGateway gateway = new EpayPaymentGateway(
                "https://pay.example", "1001", "", "https://app.example/notify", "https://app.example/return");
        assertFalse(gateway.isConfigured());

        Map<String, String> forged = sign(Map.of(
                "pid", "1001",
                "out_trade_no", "epay_1",
                "trade_status", "TRADE_SUCCESS",
                "money", "29.00"), "");
        assertFalse(gateway.verifyCallback(forged));
        assertThrows(IllegalStateException.class, () -> gateway.createOrder("u1", 2900, 1000, "basic"));
    }

    @Test
    void verifiesSignatureAndPidAndRejectsTampering() {
        EpayPaymentGateway gateway = new EpayPaymentGateway(
                "https://pay.example/", "1001", "secret-key", "https://app.example/notify", "https://app.example/return");
        assertTrue(gateway.isConfigured());

        Map<String, String> valid = sign(Map.of(
                "pid", "1001",
                "out_trade_no", "epay_2",
                "trade_status", "TRADE_SUCCESS",
                "money", "29.00"), "secret-key");
        assertTrue(gateway.verifyCallback(valid));

        Map<String, String> wrongPid = sign(Map.of(
                "pid", "9999",
                "out_trade_no", "epay_2",
                "trade_status", "TRADE_SUCCESS",
                "money", "29.00"), "secret-key");
        assertFalse(gateway.verifyCallback(wrongPid));

        Map<String, String> tamperedMoney = new LinkedHashMap<>(valid);
        tamperedMoney.put("money", "0.01");
        assertFalse(gateway.verifyCallback(tamperedMoney));
    }

    @Test
    void createOrderUsesDotDecimalRegardlessOfDefaultLocale() {
        Locale previous = Locale.getDefault();
        try {
            Locale.setDefault(Locale.GERMANY);
            EpayPaymentGateway gateway = new EpayPaymentGateway(
                    "https://pay.example/", "1001", "secret-key",
                    "https://app.example/notify", "https://app.example/return");
            PaymentOrder order = gateway.createOrder("u1", 2990, 1000, "basic");
            assertEquals("epay", order.gateway());
            assertTrue(order.gatewayPayUrl().startsWith("https://pay.example/submit.php?"));
            assertTrue(order.gatewayPayUrl().contains("money=29.90"));
            assertFalse(order.gatewayPayUrl().contains("money=29%2C90"));
        } finally {
            Locale.setDefault(previous);
        }
    }

    private static Map<String, String> sign(Map<String, String> params, String key) {
        TreeMap<String, String> sorted = new TreeMap<>(params);
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> entry : sorted.entrySet()) {
            if (!sb.isEmpty()) sb.append('&');
            sb.append(entry.getKey()).append('=').append(entry.getValue());
        }
        sb.append(key);
        try {
            String hex = HexFormat.of().formatHex(
                    MessageDigest.getInstance("MD5").digest(sb.toString().getBytes(StandardCharsets.UTF_8)));
            Map<String, String> out = new LinkedHashMap<>(params);
            out.put("sign", hex);
            out.put("sign_type", "MD5");
            return out;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
