package io.github.lnyocly.zhiying.infrastructure.identity.oidc;

import io.github.lnyocly.zhiying.domain.identity.model.OidcUnavailableException;
import io.github.lnyocly.zhiying.infrastructure.library.storage.SafeUrlDownloader;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.InputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import java.util.StringJoiner;

/**
 * OIDC 四个出站点（discovery / jwks / token / userinfo）的唯一出口（§6.5、§6.6）。
 * <p>每次 fetch 前都过一遍 {@link SafeUrlDownloader#isBlockedAddress}：解析出的全部 A/AAAA 都要合法，
 * 任一落在回环/私网/链路本地（含云元数据）/CGNAT/组播/ULA 就拒绝。不跟随重定向，响应体上限 256KB，
 * 连接 5s / 读取 10s。只允许 https，回环地址仅在 {@code zhiying.auth.oidc.allow-insecure-issuer=true}
 * 时允许 http——生产默认值不放松。
 * <p>ponytail: 与 SafeUrlDownloader 同一已知缺口——先解析校验、再由 HttpClient 自行连接，
 * 存在 DNS 重绑定窗口；JDK 17 无法注入解析器固定 IP，这里不假装已经解决。
 */
@Component
public class OidcHttpClient {

    /** discovery / JWKS / token / userinfo 都远小于此。 */
    public static final int MAX_BODY_BYTES = 256 * 1024;

    public record Response(int status, String body) {
    }

    private final boolean allowInsecureIssuer;
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    public OidcHttpClient(@Value("${zhiying.auth.oidc.allow-insecure-issuer:false}") boolean allowInsecureIssuer) {
        this.allowInsecureIssuer = allowInsecureIssuer;
    }

    public Response get(String url, Map<String, String> headers) {
        HttpRequest.Builder builder = request(url);
        headers.forEach(builder::header);
        return send(builder.GET().build());
    }

    public Response postForm(String url, Map<String, String> form) {
        StringJoiner body = new StringJoiner("&");
        form.forEach((key, value) -> body.add(encode(key) + "=" + encode(value)));
        return send(request(url)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8))
                .build());
    }

    /** 供 discovery 校验文档里给出的跳转目标（authorization_endpoint 不会被本服务请求）。 */
    void requireAllowed(String url) {
        requireSafeUri(url);
    }

    private HttpRequest.Builder request(String url) {
        URI uri = requireSafeUri(url);
        return HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10));
    }

    private Response send(HttpRequest request) {
        try {
            HttpResponse<InputStream> response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
            try (InputStream body = response.body()) {
                byte[] bytes = body.readNBytes(MAX_BODY_BYTES + 1);
                if (bytes.length > MAX_BODY_BYTES) {
                    throw new OidcUnavailableException("oidc response exceeds " + MAX_BODY_BYTES + " bytes");
                }
                return new Response(response.statusCode(), new String(bytes, StandardCharsets.UTF_8));
            }
        } catch (OidcUnavailableException unavailable) {
            throw unavailable;
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new OidcUnavailableException("oidc request interrupted", interrupted);
        } catch (Exception failure) {
            throw new OidcUnavailableException("oidc request failed: " + request.uri().getHost(), failure);
        }
    }

    private URI requireSafeUri(String url) {
        URI uri;
        try {
            uri = URI.create(url == null ? "" : url);
        } catch (IllegalArgumentException invalid) {
            throw new OidcUnavailableException("oidc url invalid");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) {
            throw new OidcUnavailableException("oidc url scheme not allowed: " + scheme);
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new OidcUnavailableException("oidc url has no host");
        }
        InetAddress[] addresses;
        try {
            addresses = InetAddress.getAllByName(host);
        } catch (Exception unresolvable) {
            throw new OidcUnavailableException("oidc host unresolvable: " + host);
        }
        for (InetAddress address : addresses) {
            if (!allowed(address)) {
                throw new OidcUnavailableException("oidc host resolves to a non-public address: " + host);
            }
        }
        if (scheme.equals("http") && !(allowInsecureIssuer && allLoopback(addresses))) {
            throw new OidcUnavailableException("oidc url must use https");
        }
        return uri;
    }

    private boolean allowed(InetAddress address) {
        if (SafeUrlDownloader.isBlockedAddress(address)) {
            // 唯一例外：显式打开开发开关后放行回环地址（本地 IdP 调试）
            return allowInsecureIssuer && address.isLoopbackAddress();
        }
        return true;
    }

    private static boolean allLoopback(InetAddress[] addresses) {
        for (InetAddress address : addresses) {
            if (!address.isLoopbackAddress()) {
                return false;
            }
        }
        return addresses.length > 0;
    }

    private static String encode(String value) {
        return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
    }
}
