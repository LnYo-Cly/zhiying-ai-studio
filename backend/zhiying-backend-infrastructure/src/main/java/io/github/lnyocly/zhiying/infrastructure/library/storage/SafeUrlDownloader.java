package io.github.lnyocly.zhiying.infrastructure.library.storage;

import java.io.InputStream;
import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;
import java.util.function.Predicate;

/**
 * 下载外部（模型供应商返回的）结果 URL 的唯一出口，两个存储实现共用。
 * 拦截：非 http(s)、解析到回环/私网/链路本地（含云元数据）/CGNAT/组播/ULA 的主机、
 * 超过大小上限的响应体；不跟随重定向（3xx 视为失败，跳转目标无法再校验）。
 * 错误信息只带主机名，不带可能含签名的查询串。
 *
 * ponytail: 先解析校验再由 HttpClient 自行连接，存在 DNS 重绑定窗口；JDK 17 无法注入
 * 解析器固定 IP，升级到 JDK 18+ 后用 InetAddressResolverProvider 收口，或改走 K14 的 SafeEgressClient。
 */
public class SafeUrlDownloader {

    /** 单个结果文件上限：整段读入内存，超出即拒绝。 */
    public static final long DEFAULT_MAX_BYTES = 512L * 1024 * 1024;

    public record Downloaded(byte[] bytes, String contentType) {
    }

    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();
    private final long maxBytes;
    private final Predicate<InetAddress> blocked;

    public SafeUrlDownloader() {
        this(DEFAULT_MAX_BYTES, SafeUrlDownloader::isBlockedAddress);
    }

    SafeUrlDownloader(long maxBytes, Predicate<InetAddress> blocked) {
        this.maxBytes = maxBytes;
        this.blocked = blocked;
    }

    public Downloaded download(String sourceUrl) throws Exception {
        URI uri = requireSafeUri(sourceUrl);
        HttpRequest request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(120)).GET().build();
        HttpResponse<InputStream> response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
        try (InputStream body = response.body()) {
            int status = response.statusCode();
            if (status < 200 || status >= 300) {
                throw new IllegalStateException("download failed HTTP " + status + " from " + uri.getHost());
            }
            long declared = response.headers().firstValueAsLong("content-length").orElse(-1);
            if (declared > maxBytes) {
                throw new IllegalStateException("download too large (" + declared + " bytes) from " + uri.getHost());
            }
            byte[] bytes = body.readNBytes((int) Math.min(Integer.MAX_VALUE - 8, maxBytes + 1));
            if (bytes.length > maxBytes) {
                throw new IllegalStateException("download exceeds " + maxBytes + " bytes from " + uri.getHost());
            }
            if (bytes.length == 0) {
                throw new IllegalStateException("download returned empty body from " + uri.getHost());
            }
            String contentType = response.headers().firstValue("content-type").orElse(null);
            if (contentType != null && contentType.contains(";")) {
                contentType = contentType.substring(0, contentType.indexOf(';')).trim();
            }
            return new Downloaded(bytes, contentType);
        }
    }

    private URI requireSafeUri(String sourceUrl) {
        URI uri;
        try {
            uri = URI.create(sourceUrl);
        } catch (IllegalArgumentException | NullPointerException exception) {
            throw new IllegalStateException("download url invalid");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) {
            throw new IllegalStateException("download scheme not allowed: " + scheme);
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new IllegalStateException("download url has no host");
        }
        InetAddress[] addresses;
        try {
            addresses = InetAddress.getAllByName(host);
        } catch (Exception exception) {
            throw new IllegalStateException("download host unresolvable: " + host);
        }
        for (InetAddress address : addresses) {
            if (blocked.test(address)) {
                throw new IllegalStateException("download host resolves to a non-public address: " + host);
            }
        }
        return uri;
    }

    /** 非公网地址：回环、任意、链路本地（169.254/16 含云元数据）、私网、组播、CGNAT 100.64/10、0/8、IPv6 ULA fc00::/7。 */
    public static boolean isBlockedAddress(InetAddress address) {
        if (address instanceof Inet6Address v6) {
            byte[] b = v6.getAddress();
            if (isIpv4Mapped(b)) {
                try {
                    return isBlockedAddress(InetAddress.getByAddress(new byte[]{b[12], b[13], b[14], b[15]}));
                } catch (Exception exception) {
                    return true;
                }
            }
            if ((b[0] & 0xfe) == 0xfc) return true;
        }
        if (address.isLoopbackAddress() || address.isAnyLocalAddress() || address.isLinkLocalAddress()
                || address.isSiteLocalAddress() || address.isMulticastAddress()) {
            return true;
        }
        if (address instanceof Inet4Address) {
            byte[] b = address.getAddress();
            int first = b[0] & 0xff;
            int second = b[1] & 0xff;
            return first == 0 || (first == 100 && second >= 64 && second <= 127);
        }
        return false;
    }

    private static boolean isIpv4Mapped(byte[] b) {
        for (int i = 0; i < 10; i++) {
            if (b[i] != 0) return false;
        }
        return (b[10] & 0xff) == 0xff && (b[11] & 0xff) == 0xff;
    }
}
