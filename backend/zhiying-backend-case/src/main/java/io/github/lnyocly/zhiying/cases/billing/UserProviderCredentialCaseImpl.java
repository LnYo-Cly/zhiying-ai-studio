package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.SaveUserProviderCredentialRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.UserProviderCredentialResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.PlatformRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.billing.model.Platform;
import io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class UserProviderCredentialCaseImpl implements IUserProviderCredentialCase {

    private final UserProviderCredentialRepository credentials;
    private final PlatformRepository platforms;
    private final ProviderSecretCipher crypto;
    private final CurrentUserPort currentUser;

    public UserProviderCredentialCaseImpl(UserProviderCredentialRepository credentials,
                                          PlatformRepository platforms,
                                          ProviderSecretCipher crypto,
                                          CurrentUserPort currentUser) {
        this.credentials = credentials;
        this.platforms = platforms;
        this.crypto = crypto;
        this.currentUser = currentUser;
    }

    @Override
    public List<UserProviderCredentialResponseDTO> listCredentials() {
        String userId = currentUser.userId();
        Map<String, UserProviderCredential> byPlatform = credentials.listByOwner(userId).stream()
                .collect(Collectors.toMap(UserProviderCredential::platformCode, Function.identity()));
        return platforms.listEnabled().stream()
                .map(platform -> toResponse(platform, byPlatform.get(platform.platformCode())))
                .toList();
    }

    @Override
    public UserProviderCredentialResponseDTO save(SaveUserProviderCredentialRequestDTO request) {
        String userId = currentUser.userId();
        Platform platform = requirePlatform(request == null ? null : request.platformCode());
        String apiKey = request.apiKey() == null ? null : request.apiKey().trim();
        String baseUrl = normalizeBaseUrl(request.baseUrl());
        UserProviderCredential existing = credentials.find(userId, platform.platformCode()).orElse(null);

        String cipher;
        String last4;
        if (apiKey != null && !apiKey.isBlank()) {
            cipher = crypto.encrypt(apiKey);
            last4 = apiKey.substring(Math.max(0, apiKey.length() - 4));
        } else if (existing != null) {
            cipher = existing.secretCiphertext();
            last4 = existing.secretLast4();
        } else {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "credential_api_key_required",
                    "新凭据必须提供 API Key", false);
        }
        boolean enabled = request.enabled() == null
                ? (existing == null || existing.enabled())
                : request.enabled();
        Instant now = Instant.now();
        UserProviderCredential stored = credentials.save(new UserProviderCredential(
                existing == null ? "uc_" + UUID.randomUUID() : existing.credentialId(),
                userId, platform.platformCode(), baseUrl, cipher, last4, enabled,
                existing == null ? now : existing.createdAt(), now));
        return toResponse(platform, stored);
    }

    @Override
    public boolean delete(String platformCode) {
        String userId = currentUser.userId();
        requirePlatform(platformCode);
        return credentials.delete(userId, platformCode.trim().toLowerCase(java.util.Locale.ROOT));
    }

    private Platform requirePlatform(String platformCode) {
        if (platformCode == null || platformCode.isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "platformCode 不能为空", false);
        }
        String code = platformCode.trim().toLowerCase(java.util.Locale.ROOT);
        Platform platform = platforms.findByCode(code).orElse(null);
        if (platform == null || !platform.enabled()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "platform_not_available",
                    "平台不存在或已停用：" + code, false);
        }
        return platform;
    }

    private static String normalizeBaseUrl(String baseUrl) {
        if (baseUrl == null || baseUrl.isBlank()) return null;
        String trimmed = baseUrl.trim();
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_base_url",
                    "baseUrl 必须是 http(s) 地址", false);
        }
        return trimmed;
    }

    private static UserProviderCredentialResponseDTO toResponse(Platform platform,
                                                              UserProviderCredential credential) {
        return new UserProviderCredentialResponseDTO(
                platform.platformCode(), platform.displayName(),
                credential != null,
                credential != null && credential.enabled(),
                credential == null ? null : credential.baseUrl(),
                credential == null ? null : credential.secretLast4(),
                credential == null ? null : credential.updatedAt());
    }
}
