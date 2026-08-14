package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.operations.dto.FeatureFlagResponseDTO;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Slf4j
@Service
public class FeatureFlagCaseImpl implements IFeatureFlagCase {

    public static final String REGISTRATION = "registration.enabled";
    public static final String AUTH_LOGIN = "auth.login.enabled";
    public static final String ASSET_WRITE = "asset.write.enabled";
    public static final String GENERATION_API = "generation.api.enabled";

    private static final List<String> KNOWN_KEYS = List.of(
            REGISTRATION, AUTH_LOGIN, ASSET_WRITE, GENERATION_API
    );

    private final FeatureFlagRepository flags;
    private final Map<String, Boolean> defaults;

    public FeatureFlagCaseImpl(
            FeatureFlagRepository flags,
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
        Boolean override = flags.findOverride(key);
        return override == null ? defaults.getOrDefault(key, false) : override;
    }

    @Override
    public List<FeatureFlagResponseDTO> listKnownFlags() {
        Map<String, FeatureFlagEntity> byKey = new LinkedHashMap<>();
        for (FeatureFlagEntity row : flags.listAll()) {
            byKey.put(row.getKey(), row);
        }
        List<FeatureFlagResponseDTO> result = new ArrayList<>();
        for (String key : KNOWN_KEYS) {
            result.add(toResponse(key, byKey.get(key)));
        }
        return result;
    }

    @Override
    public FeatureFlagResponseDTO upsert(String key, boolean enabled, String updatedBy) {
        if (key == null || key.isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_flag_key", "feature flag key 不能为空", false);
        }
        String normalized = key.trim();
        if (!KNOWN_KEYS.contains(normalized)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "unknown_flag_key",
                    "仅支持已知 kill switch: " + String.join(", ", KNOWN_KEYS), false);
        }
        Instant now = Instant.now();
        flags.upsert(normalized, enabled, updatedBy, now);
        log.info("feature flag upsert key={} enabled={} by={}", normalized, enabled, updatedBy);
        return toResponse(normalized, flags.findByKey(normalized));
    }

    private FeatureFlagResponseDTO toResponse(String key, FeatureFlagEntity row) {
        boolean envDefault = defaults.getOrDefault(key, false);
        if (row == null) {
            return new FeatureFlagResponseDTO(key, envDefault, false, envDefault, null, null);
        }
        return new FeatureFlagResponseDTO(
                key,
                row.isEnabled(),
                true,
                envDefault,
                row.getUpdatedBy(),
                row.getUpdatedAt()
        );
    }
}
