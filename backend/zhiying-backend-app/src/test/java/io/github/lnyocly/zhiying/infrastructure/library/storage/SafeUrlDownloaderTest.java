package io.github.lnyocly.zhiying.infrastructure.library.storage;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SafeUrlDownloaderTest {

    @Test
    void blocksInternalAddressClasses() throws Exception {
        for (String ip : new String[]{
                "127.0.0.1", "0.0.0.0", "10.1.2.3", "172.16.0.1", "192.168.1.1",
                "169.254.169.254", "100.64.0.1", "224.0.0.1", "::1", "::", "fe80::1", "fc00::1", "fd12::1",
                "::ffff:127.0.0.1", "::ffff:10.0.0.1"}) {
            assertTrue(SafeUrlDownloader.isBlockedAddress(InetAddress.getByName(ip)), ip);
        }
        for (String ip : new String[]{"93.184.216.34", "8.8.8.8", "2606:4700::1111"}) {
            assertFalse(SafeUrlDownloader.isBlockedAddress(InetAddress.getByName(ip)), ip);
        }
    }

    @Test
    void rejectsUnsafeUrlsBeforeConnecting() {
        SafeUrlDownloader downloader = new SafeUrlDownloader();
        for (String url : new String[]{
                "http://127.0.0.1/a.mp4", "http://localhost:8080/x", "http://169.254.169.254/latest/meta-data/",
                "http://[::1]/a", "file:///etc/passwd", "ftp://example.com/a", "http:///nohost", "not a url"}) {
            assertThrows(IllegalStateException.class, () -> downloader.download(url), url);
        }
    }

    @Test
    void errorMessageDoesNotLeakSignedQuery() {
        IllegalStateException error = assertThrows(IllegalStateException.class,
                () -> new SafeUrlDownloader().download("http://127.0.0.1/v.mp4?signature=secret-token"));
        assertFalse(error.getMessage().contains("secret-token"), error.getMessage());
    }

    @Test
    void enforcesSizeLimitAndRejectsRedirects() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        byte[] small = "hello".getBytes(StandardCharsets.UTF_8);
        server.createContext("/small", exchange -> {
            exchange.getResponseHeaders().add("Content-Type", "video/mp4; charset=binary");
            exchange.sendResponseHeaders(200, small.length);
            exchange.getResponseBody().write(small);
            exchange.close();
        });
        server.createContext("/big", exchange -> {
            exchange.sendResponseHeaders(200, 0); // chunked：无 Content-Length，只能靠读上限拦
            exchange.getResponseBody().write(new byte[64]);
            exchange.close();
        });
        server.createContext("/redirect", exchange -> {
            exchange.getResponseHeaders().add("Location", "http://169.254.169.254/");
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        server.start();
        try {
            // 测试专用：放行回环以便本地起服务，其余校验照旧。
            SafeUrlDownloader downloader = new SafeUrlDownloader(16, address -> false);
            String base = "http://127.0.0.1:" + server.getAddress().getPort();
            SafeUrlDownloader.Downloaded ok = downloader.download(base + "/small");
            assertArrayEquals(small, ok.bytes());
            assertEquals("video/mp4", ok.contentType());
            assertThrows(IllegalStateException.class, () -> downloader.download(base + "/big"));
            assertThrows(IllegalStateException.class, () -> downloader.download(base + "/redirect"));
        } finally {
            server.stop(0);
        }
    }
}
