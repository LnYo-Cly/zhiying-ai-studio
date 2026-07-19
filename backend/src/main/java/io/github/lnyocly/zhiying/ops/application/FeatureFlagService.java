package io.github.lnyocly.zhiying.ops.application;

import io.github.lnyocly.zhiying.ops.persistence.FeatureFlagMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.Map;

@Service
public class FeatureFlagService {

    public static final String REGISTRATION = "registration.enabled";
    public static final String AUTH_LOGIN = "auth.login.enabled";
    public static final String ASSET_WRITE = "asset.write.enabled";
    public static final String GENERATION_API = "generation.api.enabled";

    private final FeatureFlagMapper flags;
    private final Map<String, Boolean> defaults;

    public FeatureFlagService(
            FeatureFlagMapper flags,
            @Value("${zhiying.flags.registration-enabled:true}") boolean registrationEnabled,
            @Value("${zhiying.flags.auth-login-enabled:true}") boolean authLoginEnabled,
            @Value("${zhiying.flags.asset-write-enabled:true}") boolean assetWriteEnabled,
            @Value("${zhiying.flags.generation-api-enabled:false}") boolean generationApiEnabled
    ) {
        this.flags = flags;
        this.defaults = Map.of(
                REGISTRATION, registrationEnabled,
                AUTH_LOGIN, authLoginEnabled,
                ASSET_WRITE, assetWriteEnabled,
                GENERATION_API, generationApiEnabled
        );
    }

    public boolean enabled(String key) {
        Boolean override = flags.findEnabled(key);
        return override == null ? defaults.getOrDefault(key, false) : override;
    }
}
