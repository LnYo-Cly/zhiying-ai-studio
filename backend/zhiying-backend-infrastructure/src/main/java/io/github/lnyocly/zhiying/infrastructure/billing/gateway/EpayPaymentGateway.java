package io.github.lnyocly.zhiying.infrastructure.billing.gateway;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.PaymentGateway;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PaymentOrder;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/**
 * 易支付（彩虹易支付 / Epay）网关适配器。
 *
 * <p>实现标准彩虹易支付协议，通过页面跳转（{@code submit.php}）方式下单，
 * 异步通知（notify_url）中使用 MD5 签名校验防篡改。
 *
 * <ul>
 *   <li>{@link #createOrder} —— 构建支付页面跳转 URL（GET submit.php）</li>
 *   <li>{@link #verifyCallback} —— 校验异步通知中的 sign 字段</li>
 *   <li>{@link #buildSign} —— 按易支付协议拼接参数并做 MD5 签名</li>
 * </ul>
 */
@Component
public class EpayPaymentGateway implements PaymentGateway {

    private static final Logger log = LoggerFactory.getLogger(EpayPaymentGateway.class);

    /** 易支付 API 地址，如 https://pay.trovebox.online */
    private final String apiUrl;

    /** 易支付商户 ID */
    private final String pid;

    /** 易支付商户密钥 */
    private final String apiKey;

    /** 异步通知地址 */
    private final String notifyUrl;

    /** 同步跳转地址 */
    private final String returnUrl;

    @Autowired
    public EpayPaymentGateway(
            @Value("${zhiying.payment.epay.api-url:${ZY_EPAY_API_URL:}}") String apiUrl,
            @Value("${zhiying.payment.epay.pid:${ZY_EPAY_PID:}}") String pid,
            @Value("${zhiying.payment.epay.api-key:${ZY_EPAY_API_KEY:}}") String apiKey,
            @Value("${zhiying.payment.epay.notify-url:${ZY_EPAY_NOTIFY_URL:}}") String notifyUrl,
            @Value("${zhiying.payment.epay.return-url:${ZY_EPAY_RETURN_URL:}}") String returnUrl) {
        this.apiUrl = apiUrl == null ? "" : apiUrl.trim();
        this.pid = pid == null ? "" : pid.trim();
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.notifyUrl = notifyUrl == null ? "" : notifyUrl.trim();
        this.returnUrl = returnUrl == null ? "" : returnUrl.trim();
    }

    @Override
    public boolean isConfigured() {
        return !apiUrl.isBlank() && !pid.isBlank() && !apiKey.isBlank();
    }

    @Override
    public PaymentOrder createOrder(String userId, int amountCents, int credits, String planId) {
        if (!isConfigured()) {
            throw new IllegalStateException("易支付网关未配置完整（apiUrl/pid/apiKey 必填）");
        }
        String orderId = "epay_" + UUID.randomUUID().toString().replace("-", "");
        String money = formatMoney(amountCents);
        String name = "知影积分充值-" + credits + "积分";

        // 1. 组装下单参数（用于签名计算，值为原始未编码值）
        Map<String, String> signParams = new TreeMap<>();
        signParams.put("pid", pid);
        signParams.put("type", "alipay");
        signParams.put("out_trade_no", orderId);
        signParams.put("notify_url", notifyUrl);
        signParams.put("return_url", returnUrl);
        signParams.put("name", name);
        signParams.put("money", money);

        // 2. 计算签名
        String sign = buildSign(signParams, apiKey);

        // 3. 构建支付页面跳转 URL（GET submit.php）
        String payUrl = buildSubmitUrl(signParams, sign);

        log.info("[Epay] 创建订单 userId={}, orderId={}, amountCents={}, payUrl={}",
                userId, orderId, amountCents, payUrl);

        return new PaymentOrder(
                null,              // DB 主键由 PaymentCaseImpl 生成
                userId,
                amountCents,
                credits,
                planId,
                "pending",
                gatewayName(),
                orderId,
                payUrl,
                null,              // 回调数据在回调时填充
                Instant.now(),
                Instant.now(),
                null               // 完成时间在支付成功时填充
        );
    }

    @Override
    public boolean verifyCallback(Map<String, String> params) {
        if (apiKey.isBlank()) {
            log.warn("[Epay] 回调校验拒绝：未配置商户密钥");
            return false;
        }
        if (params == null || params.isEmpty()) {
            return false;
        }
        if (!pid.isBlank() && !pid.equals(params.get("pid"))) {
            log.warn("[Epay] 回调校验拒绝：商户 pid 不匹配");
            return false;
        }
        String sign = params.get("sign");
        if (sign == null || sign.isBlank()) {
            log.warn("[Epay] 回调缺少 sign 字段");
            return false;
        }

        // 用回调的全部参数（buildSign 内部会过滤 sign / sign_type）重新计算签名
        String expectedSign = buildSign(params, apiKey);
        boolean valid = MessageDigest.isEqual(
                sign.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8),
                expectedSign.getBytes(StandardCharsets.UTF_8));
        if (!valid) {
            log.warn("[Epay] 回调签名校验失败 out_trade_no={}", params.get("out_trade_no"));
        }
        return valid;
    }

    @Override
    public String gatewayName() {
        return "epay";
    }

    // ── 内部方法 ──────────────────────────────────────────────

    /**
     * 按易支付协议计算签名。
     *
     * <p>签名规则：
     * <ol>
     *   <li>过滤空值参数以及 {@code sign} / {@code sign_type}</li>
     *   <li>按参数名 ASCII 升序排列</li>
     *   <li>拼接为 {@code k1=v1&k2=v2&...&kN=vN}</li>
     *   <li>末尾直接追加商户密钥（不是 {@code &key=xxx}，是直接拼接）</li>
     *   <li>整体做 MD5，取小写 hex</li>
     * </ol>
     *
     * @param params 参与签名的参数（可包含 sign / sign_type，会被自动过滤）
     * @param key    商户密钥
     * @return MD5 签名（32 位小写 hex）
     */
    private String buildSign(Map<String, String> params, String key) {
        TreeMap<String, String> sorted = new TreeMap<>();
        for (Map.Entry<String, String> entry : params.entrySet()) {
            String k = entry.getKey();
            String v = entry.getValue();
            if ("sign".equals(k) || "sign_type".equals(k)) {
                continue;
            }
            if (v == null || v.isEmpty()) {
                continue;
            }
            sorted.put(k, v);
        }

        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> entry : sorted.entrySet()) {
            if (!sb.isEmpty()) {
                sb.append("&");
            }
            sb.append(entry.getKey()).append("=").append(entry.getValue());
        }
        // 末尾直接追加商户密钥（注意不是 &key=xxx）
        sb.append(key);

        return md5Hex(sb.toString());
    }

    /**
     * 构建 {@code submit.php} 页面跳转 URL。
     * 参数值做 URL 编码，sign 和 sign_type 以明文追加。
     */
    private String buildSubmitUrl(Map<String, String> signParams, String sign) {
        String base = apiUrl.endsWith("/") ? apiUrl.substring(0, apiUrl.length() - 1) : apiUrl;
        StringBuilder sb = new StringBuilder(base).append("/submit.php?");
        boolean first = true;
        for (Map.Entry<String, String> entry : signParams.entrySet()) {
            if (!first) {
                sb.append("&");
            }
            first = false;
            sb.append(entry.getKey()).append("=").append(urlEncode(entry.getValue()));
        }
        sb.append("&sign=").append(sign);
        sb.append("&sign_type=MD5");
        return sb.toString();
    }

    /** 将金额（分）转换为易支付所需的元字符串，保留两位小数（固定 Locale.ROOT 避免逗号小数点）。 */
    private String formatMoney(int amountCents) {
        return String.format(Locale.ROOT, "%.2f", amountCents / 100.0);
    }

    /** MD5 取小写 hex。 */
    private String md5Hex(String input) {
        try {
            byte[] digest = MessageDigest.getInstance("MD5")
                    .digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            throw new IllegalStateException("MD5 签名计算失败", e);
        }
    }

    /** URL 编码（UTF-8）。 */
    private String urlEncode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}
