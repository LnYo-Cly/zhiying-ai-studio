package io.github.lnyocly.zhiying.billing.payment;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * 易支付（Epay）网关适配器 —— 骨架实现。
 *
 * <p>当前版本不发起真实 HTTP 请求，仅生成 mock 支付链接和签名占位。
 * 接入真实易支付时需要实现以下 TODO：
 * <ul>
 *   <li>{@link #buildSign} —— 按易支付协议拼接参数并做 MD5 签名</li>
 *   <li>{@link #createOrder} —— 向易支付 API 发送下单请求，解析返回的支付链接</li>
 *   <li>{@link #verifyCallback} —— 校验异步通知中的 sign 字段</li>
 * </ul>
 */
@Component
public class EpayPaymentGateway implements PaymentGateway {

    private static final Logger log = LoggerFactory.getLogger(EpayPaymentGateway.class);

    /** 易支付商户密钥 */
    @Value("${zhiying.payment.epay.api-key:${ZY_EPAY_API_KEY:}}")
    private String apiKey;

    /** 易支付 API 地址 */
    @Value("${zhiying.payment.epay.api-url:${ZY_EPAY_API_URL:}}")
    private String apiUrl;

    /** 异步通知地址 */
    @Value("${zhiying.payment.epay.notify-url:${ZY_EPAY_NOTIFY_URL:}}")
    private String notifyUrl;

    @Override
    public PaymentOrder createOrder(String userId, int amountCents, int credits, String planId) {
        String orderId = "epay_" + UUID.randomUUID().toString().replace("-", "");

        // TODO: 向易支付 API 发送下单请求（mapi.php），解析返回的 codeurl / payurl
        //  当前返回 mock 支付链接，供前端联调使用
        String mockPayUrl = buildMockPayUrl(orderId, amountCents);

        log.info("[Epay] 创建订单 userId={}, orderId={}, amountCents={}（mock 模式，未发起真实请求）",
                userId, orderId, amountCents);

        return new PaymentOrder(
                null,              // DB 主键由 PaymentService 生成
                userId,
                amountCents,
                credits,
                planId,
                "pending",
                gatewayName(),
                orderId,
                mockPayUrl,
                null,              // 回调数据在回调时填充
                Instant.now(),
                Instant.now(),
                null               // 完成时间在支付成功时填充
        );
    }

    @Override
    public boolean verifyCallback(Map<String, String> params) {
        // TODO: 按易支付协议校验 sign
        //  1. 取出 sign 参数，从 map 中移除
        //  2. 对剩余参数按 key 升序排列，拼接为 key=value&key=value
        //  3. 追加商户密钥，做 MD5 比对
        String sign = params.get("sign");
        if (sign == null || sign.isBlank()) {
            log.warn("[Epay] 回调缺少 sign 字段");
            return false;
        }

        String expectedSign = buildSign(params);
        boolean valid = sign.equals(expectedSign);
        if (!valid) {
            log.warn("[Epay] 回调签名校验失败");
        }
        return valid;
    }

    @Override
    public String gatewayName() {
        return "epay";
    }

    // ── 内部方法 ──────────────────────────────────────────────

    /**
     * 按易支付协议计算签名（骨架）。
     *
     * <p>易支付签名规则：对参与签名的参数按 key 升序排列，
     * 拼接为 {@code k1=v1&k2=v2}，末尾拼接商户密钥，整体做 MD5（小写）。
     *
     * <p>TODO: 当前返回固定占位值。接入真实易支付时需实现 MD5 逻辑。
     */
    private String buildSign(Map<String, String> params) {
        // TODO: 实现真实的 MD5 签名
        // StringBuilder sb = new StringBuilder();
        // params.entrySet().stream()
        //     .filter(e -> !"sign".equals(e.getKey()) && !e.getValue().isBlank())
        //     .sorted(Map.Entry.comparingByKey())
        //     .forEach(e -> sb.append(e.getKey()).append("=").append(e.getValue()).append("&"));
        // sb.append(apiKey);
        // return DigestUtils.md5Hex(sb.toString());
        return "mock_sign_placeholder";
    }

    /** 生成 mock 支付链接，供前端联调。 */
    private String buildMockPayUrl(String orderId, int amountCents) {
        String base = apiUrl.isBlank() ? "https://mock-epay.example.com" : apiUrl;
        return base + "/pay.php?out_trade_no=" + orderId + "&money=" + (amountCents / 100.0);
    }
}
