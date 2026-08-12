package io.github.lnyocly.zhiying.infrastructure.library.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetDeliverySigner;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;

@Component
public class HmacAssetDeliverySigner implements AssetDeliverySigner {
    private static final String HMAC_SHA256 = "HmacSHA256";
    private final SecretKeySpec key;

    public HmacAssetDeliverySigner(
            @Value("${zhiying.storage.delivery-signing-key:${ZY_ASSET_DELIVERY_SIGNING_KEY:}}") String secret
    ) {
        String effective = secret == null || secret.isBlank()
                ? "zhiying-dev-delivery-key-CHANGE-ME"
                : secret;
        this.key = new SecretKeySpec(effective.getBytes(StandardCharsets.UTF_8), HMAC_SHA256);
    }

    @Override
    public String sign(
            String projectId,
            String assetId,
            String fileId,
            String ownerUserId,
            long expiresEpochSecond
    ) {
        try {
            Mac mac = Mac.getInstance(HMAC_SHA256);
            mac.init(key);
            return Base64.getUrlEncoder().withoutPadding().encodeToString(
                    mac.doFinal(payload(projectId, assetId, fileId, ownerUserId, expiresEpochSecond))
            );
        } catch (Exception exception) {
            throw new IllegalStateException("asset delivery signing failed", exception);
        }
    }

    @Override
    public boolean verify(
            String projectId,
            String assetId,
            String fileId,
            String ownerUserId,
            long expiresEpochSecond,
            String signature
    ) {
        if (signature == null || signature.isBlank()) {
            return false;
        }
        byte[] expected = sign(projectId, assetId, fileId, ownerUserId, expiresEpochSecond)
                .getBytes(StandardCharsets.US_ASCII);
        byte[] actual = signature.getBytes(StandardCharsets.US_ASCII);
        return MessageDigest.isEqual(expected, actual);
    }

    private byte[] payload(
            String projectId,
            String assetId,
            String fileId,
            String ownerUserId,
            long expiresEpochSecond
    ) {
        return String.join("\n", projectId, assetId, fileId, ownerUserId, Long.toString(expiresEpochSecond))
                .getBytes(StandardCharsets.UTF_8);
    }
}
