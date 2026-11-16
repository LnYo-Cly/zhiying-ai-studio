package io.github.lnyocly.zhiying.infrastructure.identity.oidc;

import com.nimbusds.jose.JWSVerifier;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.IdTokenVerifier;
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenClaims;
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenExpectations;
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenInvalidException;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Set;

/**
 * ID Token 验签与 claim 校验（设计 §3.4，裁决 #7/#16）。
 * <p>只接受 RS256/PS256/ES256，并可按提供方收窄；显式拒绝 `none` 与全部 `HS*`（防算法混淆）。
 * 任一校验失败统一抛 {@link OidcIdTokenInvalidException}（对外 401），不区分具体原因。
 */
@Component
public class NimbusIdTokenVerifier implements IdTokenVerifier {

    private static final Set<String> ACCEPTED_ALGS = Set.of("RS256", "PS256", "ES256");
    private static final int MAX_SUBJECT_LENGTH = 255;

    private final OidcDiscoveryCache discovery;

    public NimbusIdTokenVerifier(OidcDiscoveryCache discovery) {
        this.discovery = discovery;
    }

    @Override
    public OidcIdTokenClaims verify(String idToken, OidcIdTokenExpectations expectations) {
        if (idToken == null || idToken.isBlank()) {
            throw invalid("missing id token");
        }
        SignedJWT jwt;
        try {
            jwt = SignedJWT.parse(idToken);
        } catch (Exception unparseable) {
            throw invalid("unparseable id token");
        }
        String alg = jwt.getHeader().getAlgorithm() == null ? "" : jwt.getHeader().getAlgorithm().getName();
        if (!ACCEPTED_ALGS.contains(alg)) {
            throw invalid("algorithm not accepted: " + alg);
        }
        if (expectations.allowedAlgs() != null && !expectations.allowedAlgs().isEmpty()
                && !expectations.allowedAlgs().contains(alg)) {
            throw invalid("algorithm narrowed out by provider: " + alg);
        }
        verifySignature(jwt, alg, expectations.issuer());
        JWTClaimsSet claims = claims(jwt);
        validateClaims(claims, expectations);
        return new OidcIdTokenClaims(
                claims.getSubject(),
                stringClaim(claims, "email"),
                booleanClaim(claims, "email_verified"),
                stringClaim(claims, "name"));
    }

    private void verifySignature(SignedJWT jwt, String alg, String issuer) {
        JWK key = discovery.signingKey(issuer, jwt.getHeader().getKeyID());
        try {
            JWSVerifier verifier = "ES256".equals(alg)
                    ? new ECDSAVerifier(key.toECKey())
                    : new RSASSAVerifier(key.toRSAKey());
            if (!jwt.verify(verifier)) {
                throw invalid("signature mismatch");
            }
        } catch (OidcIdTokenInvalidException invalid) {
            throw invalid;
        } catch (Exception unusableKey) {
            throw invalid("signing key unusable for " + alg);
        }
    }

    private void validateClaims(JWTClaimsSet claims, OidcIdTokenExpectations expectations) {
        if (!expectations.issuer().equals(claims.getIssuer())) {
            throw invalid("issuer mismatch");
        }
        List<String> audience = claims.getAudience();
        if (audience == null || !audience.contains(expectations.clientId())) {
            throw invalid("audience does not contain client_id");
        }
        String authorizedParty = stringClaim(claims, "azp");
        if (authorizedParty != null && !authorizedParty.equals(expectations.clientId())) {
            throw invalid("azp mismatch");
        }
        Instant now = Instant.now();
        long skew = expectations.clockSkewSeconds();
        Date expiration = claims.getExpirationTime();
        if (expiration == null || !expiration.toInstant().isAfter(now.minusSeconds(skew))) {
            throw invalid("expired");
        }
        Date issuedAt = claims.getIssueTime();
        if (issuedAt != null && issuedAt.toInstant().isAfter(now.plusSeconds(skew))) {
            throw invalid("issued in the future");
        }
        Date notBefore = claims.getNotBeforeTime();
        if (notBefore != null && notBefore.toInstant().isAfter(now.plusSeconds(skew))) {
            throw invalid("not yet valid");
        }
        String nonce = stringClaim(claims, "nonce");
        if (nonce == null || !MessageDigest.isEqual(
                nonce.getBytes(StandardCharsets.UTF_8), expectations.nonce().getBytes(StandardCharsets.UTF_8))) {
            throw invalid("nonce mismatch");
        }
        String subject = claims.getSubject();
        if (subject == null || subject.isBlank() || subject.length() > MAX_SUBJECT_LENGTH) {
            throw invalid("subject invalid");
        }
    }

    private static JWTClaimsSet claims(SignedJWT jwt) {
        try {
            return jwt.getJWTClaimsSet();
        } catch (Exception malformed) {
            throw invalid("unreadable claims");
        }
    }

    private static String stringClaim(JWTClaimsSet claims, String name) {
        try {
            return claims.getStringClaim(name);
        } catch (Exception notAString) {
            throw invalid("claim " + name + " is not a string");
        }
    }

    private static Boolean booleanClaim(JWTClaimsSet claims, String name) {
        try {
            return claims.getBooleanClaim(name);
        } catch (Exception notABoolean) {
            throw invalid("claim " + name + " is not a boolean");
        }
    }

    private static OidcIdTokenInvalidException invalid(String reason) {
        return new OidcIdTokenInvalidException(reason);
    }
}
