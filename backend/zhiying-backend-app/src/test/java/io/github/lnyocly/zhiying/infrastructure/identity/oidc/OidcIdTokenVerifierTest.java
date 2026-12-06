package io.github.lnyocly.zhiying.infrastructure.identity.oidc;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.PlainJWT;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenClaims;
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenExpectations;
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenInvalidException;
import io.github.lnyocly.zhiying.domain.identity.model.OidcUnavailableException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Y6-PR1 负向用例 3–8、10（设计 §8「测试基座」）：进程内 mock issuer，密钥现场生成，
 * 不提交密钥文件、不依赖外网。
 */
class OidcIdTokenVerifierTest {

    private static final String CLIENT_ID = "zhiying-test-client";
    private static final String KID = "kid-1";
    private static final String EC_KID = "kid-ec";

    private final ObjectMapper mapper = new ObjectMapper();
    private final AtomicInteger discoveryRequests = new AtomicInteger();
    private final AtomicInteger jwksRequests = new AtomicInteger();
    private HttpServer server;
    private String issuer;
    private RSAPublicKey publicKey;
    private RSAPrivateKey privateKey;
    private ECPrivateKey ecPrivateKey;
    private ECPublicKey ecPublicKey;
    private String jwksJson;
    private String advertisedJwksUri;

    @BeforeEach
    void startIssuer() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        KeyPair pair = generator.generateKeyPair();
        publicKey = (RSAPublicKey) pair.getPublic();
        privateKey = (RSAPrivateKey) pair.getPrivate();

        KeyPairGenerator ecGenerator = KeyPairGenerator.getInstance("EC");
        ecGenerator.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair ecPair = ecGenerator.generateKeyPair();
        ecPublicKey = (ECPublicKey) ecPair.getPublic();
        ecPrivateKey = (ECPrivateKey) ecPair.getPrivate();

        jwksJson = new JWKSet(List.of(
                new RSAKey.Builder(publicKey).keyID(KID).build(),
                new ECKey.Builder(Curve.P_256, ecPublicKey).keyID(EC_KID).build())).toString();

        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        String base = "http://127.0.0.1:" + server.getAddress().getPort();
        issuer = base;
        advertisedJwksUri = base + "/jwks";
        server.createContext("/.well-known/openid-configuration", exchange -> {
            discoveryRequests.incrementAndGet();
            String body = """
                    {"issuer":"%s","authorization_endpoint":"%s/authorize","token_endpoint":"%s/token",
                     "jwks_uri":"%s","userinfo_endpoint":"%s/userinfo",
                     "id_token_signing_alg_values_supported":["RS256","PS256","ES256"]}
                    """.formatted(issuer, base, base, advertisedJwksUri, base);
            respond(exchange, body);
        });
        server.createContext("/jwks", exchange -> {
            jwksRequests.incrementAndGet();
            respond(exchange, jwksJson);
        });
        server.start();
    }

    @AfterEach
    void stopIssuer() {
        server.stop(0);
    }

    @Test
    void acceptsValidTokenAndReturnsClaims() {
        OidcIdTokenClaims claims = verifier().verify(token(KID, claims(Instant.now())), expectations("nonce-1"));

        assertEquals("subject-1", claims.subject());
        assertEquals("creator@example.test", claims.email());
        assertEquals(Boolean.TRUE, claims.emailVerified());
    }

    /** 算法白名单的正向面：PS256 与 ES256 都必须真的验得过（否则白名单只是口号）。 */
    @Test
    void acceptsPs256AndEs256() throws Exception {
        SignedJWT pss = new SignedJWT(
                new JWSHeader.Builder(JWSAlgorithm.PS256).keyID(KID).type(JOSEObjectType.JWT).build(),
                claims(Instant.now()));
        pss.sign(new RSASSASigner(new RSAKey.Builder(publicKey).privateKey(privateKey).keyID(KID).build(), true));
        assertEquals("subject-1", verifier().verify(pss.serialize(), expectations("nonce-1")).subject());

        SignedJWT ecdsa = new SignedJWT(
                new JWSHeader.Builder(JWSAlgorithm.ES256).keyID(EC_KID).type(JOSEObjectType.JWT).build(),
                claims(Instant.now()));
        ecdsa.sign(new ECDSASigner(new ECKey.Builder(Curve.P_256, ecPublicKey).privateKey(ecPrivateKey).keyID(EC_KID).build()));
        assertEquals("subject-1", verifier().verify(ecdsa.serialize(), expectations("nonce-1")).subject());
    }

    /** 用例 3：nonce 不匹配 → 401 信号。 */
    @Test
    void rejectsNonceMismatch() {
        assertThrows(OidcIdTokenInvalidException.class,
                () -> verifier().verify(token(KID, claims(Instant.now())), expectations("other-nonce")));
    }

    /** 用例 4：iss 与库里的 issuer 不等 → 401 信号。 */
    @Test
    void rejectsIssuerMismatch() {
        // 签名密钥仍来自库里配置的 issuer（期望值），但 token 自称的 iss 是另一家
        JWTClaimsSet claims = builder(Instant.now()).issuer("https://other-issuer.example").build();
        assertThrows(OidcIdTokenInvalidException.class,
                () -> verifier().verify(token(KID, claims), expectations("nonce-1")));
    }

    /** 用例 5：aud 不含 client_id → 401 信号。 */
    @Test
    void rejectsAudienceWithoutClientId() {
        JWTClaimsSet claims = builder(Instant.now())
                .audience("someone-else").build();
        assertThrows(OidcIdTokenInvalidException.class,
                () -> verifier().verify(token(KID, claims), expectations("nonce-1")));
    }

    /** 用例 5：azp 与 client_id 不符 → 401 信号。 */
    @Test
    void rejectsAuthorizedPartyMismatch() {
        JWTClaimsSet claims = builder(Instant.now())
                .audience(CLIENT_ID).claim("azp", "other-client").build();
        assertThrows(OidcIdTokenInvalidException.class,
                () -> verifier().verify(token(KID, claims), expectations("nonce-1")));
    }

    /** 用例 6：exp 超出 120s 偏差 → 401；刚过期 30s 仍通过（偏差生效）。 */
    @Test
    void enforcesClockSkewWindow() {
        Instant now = Instant.now();
        JWTClaimsSet expiredLongAgo = builder(now)
                .expirationTime(Date.from(now.minusSeconds(180))).build();
        assertThrows(OidcIdTokenInvalidException.class,
                () -> verifier().verify(token(KID, expiredLongAgo), expectations("nonce-1")));

        JWTClaimsSet expiredJustNow = builder(now)
                .expirationTime(Date.from(now.minusSeconds(30))).build();
        assertEquals("subject-1",
                verifier().verify(token(KID, expiredJustNow), expectations("nonce-1")).subject());
    }

    /** 用例 7：HS256（用公钥当 HMAC 密钥的经典混淆）→ 401 信号。 */
    @Test
    void rejectsHmacAlgorithm() throws Exception {
        SignedJWT jwt = new SignedJWT(
                new JWSHeader.Builder(JWSAlgorithm.HS256).keyID(KID).type(JOSEObjectType.JWT).build(),
                claims(Instant.now()));
        jwt.sign(new MACSigner("a-32-byte-secret-key-for-hs256!!".getBytes(StandardCharsets.UTF_8)));
        assertThrows(OidcIdTokenInvalidException.class,
                () -> verifier().verify(jwt.serialize(), expectations("nonce-1")));
    }

    /** 用例 7：alg=none → 401 信号。 */
    @Test
    void rejectsUnsecuredToken() {
        String unsecured = new PlainJWT(claims(Instant.now())).serialize();
        assertThrows(OidcIdTokenInvalidException.class,
                () -> verifier().verify(unsecured, expectations("nonce-1")));
    }

    /** 用例 8：discovery 把 jwks_uri 指向云元数据地址 → 守卫拒绝，不产生任何出站请求。 */
    @Test
    void rejectsJwksUriPointingAtCloudMetadata() {
        advertisedJwksUri = "http://169.254.169.254/latest/meta-data/";
        OidcUnavailableException rejected = assertThrows(OidcUnavailableException.class,
                () -> verifier().verify(token(KID, claims(Instant.now())), expectations("nonce-1")));
        assertTrue(rejected.getMessage().contains("non-public address"), rejected.getMessage());
        assertEquals(0, jwksRequests.get());
    }

    /** 用例 10：kid 未命中 → 只重取一次，仍不命中 → 401 信号。 */
    @Test
    void refetchesJwksExactlyOnceOnKidMiss() {
        assertEquals(0, jwksRequests.get());
        assertThrows(OidcIdTokenInvalidException.class,
                () -> verifier().verify(token("kid-unknown", claims(Instant.now())), expectations("nonce-1")));
        // 首次取用一次 + kid 未命中重取一次 = 恰好 2 次
        assertEquals(2, jwksRequests.get());
    }

    /** 用例 8（开关关闭路径）：回环地址在 allow-insecure-issuer=false 时被拒，且不发出请求。 */
    @Test
    void rejectsLoopbackWhenInsecureSwitchIsOff() {
        OidcHttpClient guarded = new OidcHttpClient(false);
        OidcUnavailableException rejected = assertThrows(OidcUnavailableException.class,
                () -> guarded.get("http://127.0.0.1:" + server.getAddress().getPort() + "/jwks", java.util.Map.of()));
        assertTrue(rejected.getMessage().contains("non-public address"), rejected.getMessage());
        assertEquals(0, jwksRequests.get());
    }

    /** 冷启动高并发登录：per-issuer 单飞锁合并 discovery 与 JWKS 请求，各只发 1 次 HTTP。 */
    @Test
    void coldStartConcurrentVerificationCoalescesDiscoveryAndJwks() throws Exception {
        NimbusIdTokenVerifier shared = verifier();
        String signed = token(KID, claims(Instant.now()));
        OidcIdTokenExpectations expected = expectations("nonce-1");
        int threads = 8;
        java.util.concurrent.CountDownLatch ready = new java.util.concurrent.CountDownLatch(threads);
        java.util.concurrent.CountDownLatch start = new java.util.concurrent.CountDownLatch(1);
        try (var pool = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
            List<java.util.concurrent.Future<String>> futures = new java.util.ArrayList<>(threads);
            for (int i = 0; i < threads; i++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await();
                    return shared.verify(signed, expected).subject();
                }));
            }
            ready.await();
            start.countDown();
            for (var future : futures) {
                assertEquals("subject-1", future.get());
            }
        }
        assertEquals(1, discoveryRequests.get());
        assertEquals(1, jwksRequests.get());
    }

    private NimbusIdTokenVerifier verifier() {
        return new NimbusIdTokenVerifier(new OidcDiscoveryCache(new OidcHttpClient(true), mapper));
    }

    private OidcIdTokenExpectations expectations(String nonce) {
        return new OidcIdTokenExpectations(issuer, CLIENT_ID, nonce, List.of("RS256", "PS256", "ES256"), 120);
    }

    private JWTClaimsSet claims(Instant now) {
        return builder(now).build();
    }

    private JWTClaimsSet.Builder builder(Instant now) {
        return new JWTClaimsSet.Builder()
                .issuer(issuer)
                .subject("subject-1")
                .audience(CLIENT_ID)
                .claim("nonce", "nonce-1")
                .claim("email", "creator@example.test")
                .claim("email_verified", true)
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plusSeconds(300)));
    }

    private String token(String kid, JWTClaimsSet claims) {
        try {
            SignedJWT jwt = new SignedJWT(
                    new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(kid).type(JOSEObjectType.JWT).build(),
                    claims);
            jwt.sign(new RSASSASigner(new RSAKey.Builder(publicKey).privateKey(privateKey).keyID(KID).build()));
            return jwt.serialize();
        } catch (Exception failure) {
            throw new IllegalStateException(failure);
        }
    }

    private static void respond(com.sun.net.httpserver.HttpExchange exchange, String body) throws java.io.IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }
}
