package io.github.lnyocly.zhiying.infrastructure.identity.oidc;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenInvalidException;
import io.github.lnyocly.zhiying.domain.identity.model.OidcProviderMetadata;
import io.github.lnyocly.zhiying.domain.identity.model.OidcUnavailableException;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

/**
 * discovery 与 JWKS 的进程内缓存（裁决 #16，TTL 10 分钟），多实例各自懒加载、不共享。
 * <p>kid 未命中时在 per-provider 锁内**只重取一次**；管理端保存/停用提供方时 {@link #invalidate} 主动失效。
 * discovery 文档里的 issuer 必须与库里配置逐字相等，否则整体判定配置错误（§3.4 第 1 条）。
 */
@Component
public class OidcDiscoveryCache {

    private static final Duration TTL = Duration.ofMinutes(10);

    private record CachedMetadata(OidcProviderMetadata metadata, Instant fetchedAt) {
    }

    private record CachedJwks(JWKSet keys, Instant fetchedAt) {
    }

    private final Map<String, CachedMetadata> metadataCache = new ConcurrentHashMap<>();
    private final Map<String, CachedJwks> jwksCache = new ConcurrentHashMap<>();
    private final Map<String, ReentrantLock> locks = new ConcurrentHashMap<>();
    private final OidcHttpClient http;
    private final ObjectMapper mapper;

    public OidcDiscoveryCache(OidcHttpClient http, ObjectMapper mapper) {
        this.http = http;
        this.mapper = mapper;
    }

    public OidcProviderMetadata metadata(String issuer) {
        CachedMetadata cached = metadataCache.get(issuer);
        if (cached != null && fresh(cached.fetchedAt())) {
            return cached.metadata();
        }
        ReentrantLock lock = locks.computeIfAbsent(issuer, ignored -> new ReentrantLock());
        lock.lock();
        try {
            CachedMetadata current = metadataCache.get(issuer);
            if (current != null && fresh(current.fetchedAt())) {
                return current.metadata();
            }
            OidcProviderMetadata metadata = fetchMetadata(issuer);
            metadataCache.put(issuer, new CachedMetadata(metadata, Instant.now()));
            return metadata;
        } finally {
            lock.unlock();
        }
    }

    /**
     * 按 kid 取验签公钥。冷启动/过期与 kid 未命中均走 per-issuer 单飞锁；仍不命中 → 401（`OidcIdTokenInvalidException`）。
     */
    public JWK signingKey(String issuer, String kid) {
        CachedJwks cached = currentJwks(issuer);
        JWK key = select(cached.keys(), kid);
        if (key != null) {
            return key;
        }
        ReentrantLock lock = locks.computeIfAbsent(issuer, ignored -> new ReentrantLock());
        lock.lock();
        try {
            CachedJwks current = jwksCache.get(issuer);
            if (current == null || current == cached) {
                // 单飞：拿到锁时还没有别的线程刷新过（或刚被 invalidate），才真正重取一次
                current = fetchJwks(issuer);
                jwksCache.put(issuer, current);
            }
            JWK refreshed = select(current.keys(), kid);
            if (refreshed == null) {
                throw new OidcIdTokenInvalidException("no signing key for kid");
            }
            return refreshed;
        } finally {
            lock.unlock();
        }
    }

    private CachedJwks currentJwks(String issuer) {
        CachedJwks cached = jwksCache.get(issuer);
        if (cached != null && fresh(cached.fetchedAt())) {
            return cached;
        }
        ReentrantLock lock = locks.computeIfAbsent(issuer, ignored -> new ReentrantLock());
        lock.lock();
        try {
            CachedJwks current = jwksCache.get(issuer);
            if (current != null && fresh(current.fetchedAt())) {
                return current;
            }
            CachedJwks fetched = fetchJwks(issuer);
            jwksCache.put(issuer, fetched);
            return fetched;
        } finally {
            lock.unlock();
        }
    }

    public void invalidate(String issuer) {
        if (issuer == null) {
            return;
        }
        metadataCache.remove(issuer);
        jwksCache.remove(issuer);
    }

    private OidcProviderMetadata fetchMetadata(String issuer) {
        OidcHttpClient.Response response = http.get(issuer + "/.well-known/openid-configuration",
                Map.of("Accept", "application/json"));
        if (response.status() != 200) {
            throw new OidcUnavailableException("discovery failed HTTP " + response.status());
        }
        JsonNode document;
        try {
            document = mapper.readTree(response.body());
        } catch (Exception malformed) {
            throw new OidcUnavailableException("discovery document is not JSON", malformed);
        }
        String documentIssuer = text(document, "issuer");
        if (!issuer.equals(documentIssuer)) {
            throw new OidcUnavailableException("discovery issuer does not match configured issuer");
        }
        String authorizationEndpoint = required(document, "authorization_endpoint");
        // 浏览器会被送到这里：同样必须是 https（回环例外与 fetch 一致）
        http.requireAllowed(authorizationEndpoint);
        List<String> algs = new ArrayList<>();
        JsonNode algNode = document.get("id_token_signing_alg_values_supported");
        if (algNode != null && algNode.isArray()) {
            algNode.forEach(node -> algs.add(node.asText()));
        }
        return new OidcProviderMetadata(
                documentIssuer,
                authorizationEndpoint,
                required(document, "token_endpoint"),
                required(document, "jwks_uri"),
                text(document, "userinfo_endpoint"),
                List.copyOf(algs));
    }

    private CachedJwks fetchJwks(String issuer) {
        String jwksUri = metadata(issuer).jwksUri();
        OidcHttpClient.Response response = http.get(jwksUri, Map.of("Accept", "application/json"));
        if (response.status() != 200) {
            throw new OidcUnavailableException("jwks fetch failed HTTP " + response.status());
        }
        try {
            return new CachedJwks(JWKSet.parse(response.body()), Instant.now());
        } catch (Exception malformed) {
            throw new OidcUnavailableException("jwks document is not a JWK set", malformed);
        }
    }

    private static JWK select(JWKSet keys, String kid) {
        if (kid != null && !kid.isBlank()) {
            return keys.getKeyByKeyId(kid);
        }
        List<JWK> all = keys.getKeys();
        return all.size() == 1 ? all.get(0) : null;
    }

    private static boolean fresh(Instant fetchedAt) {
        return fetchedAt.plus(TTL).isAfter(Instant.now());
    }

    private static String required(JsonNode document, String field) {
        String value = text(document, field);
        if (value == null || value.isBlank()) {
            throw new OidcUnavailableException("discovery document is missing " + field);
        }
        return value;
    }

    private static String text(JsonNode document, String field) {
        JsonNode node = document.get(field);
        return node == null || node.isNull() ? null : node.asText();
    }
}
