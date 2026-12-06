package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.ProviderCredentialTestResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SaveUserProviderCredentialRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.TestProviderCredentialRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.UserProviderCredentialResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderConnectivityProbe;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderConnectivityProbe.ProbeResult;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.PlatformRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.ProviderRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;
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
    private final ProviderRepository providers;
    private final ProviderSecretCipher crypto;
    private final ProviderConnectivityProbe connectivityProbe;
    private final CurrentUserPort currentUser;
    private final IEntitlementCase entitlements;

    public UserProviderCredentialCaseImpl(UserProviderCredentialRepository credentials,
                                          PlatformRepository platforms,
                                          ProviderRepository providers,
                                          ProviderSecretCipher crypto,
                                          ProviderConnectivityProbe connectivityProbe,
                                          CurrentUserPort currentUser,
                                          IEntitlementCase entitlements) {
        this.credentials = credentials;
        this.platforms = platforms;
        this.providers = providers;
        this.crypto = crypto;
        this.connectivityProbe = connectivityProbe;
        this.currentUser = currentUser;
        this.entitlements = entitlements;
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
        // entitlements-v1：BYOK 写门面整体受 byok_enabled 门控（save/test/delete 统一拒绝）。
        entitlements.requireEntitlement(userId, EntitlementFlag.BYOK_ENABLED);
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
    public ProviderCredentialTestResponseDTO test(String platformCode, TestProviderCredentialRequestDTO request) {
        String userId = currentUser.userId();
        entitlements.requireEntitlement(userId, EntitlementFlag.BYOK_ENABLED);
        Platform platform = requirePlatform(platformCode);
        UserProviderCredential stored = credentials.find(userId, platform.platformCode()).orElse(null);

        String apiKey = request != null && request.apiKey() != null && !request.apiKey().isBlank()
                ? request.apiKey().trim() : null;
        if (apiKey == null) {
            if (stored == null) {
                throw new ApiProblem(HttpStatus.BAD_REQUEST, "credential_not_configured",
                        "请先填写 API Key 或保存凭据后再测试", false);
            }
            apiKey = crypto.decrypt(stored.secretCiphertext());
            if (apiKey == null || apiKey.isBlank()) {
                throw new ApiProblem(HttpStatus.BAD_REQUEST, "credential_unusable",
                        "已存凭据无法解密，请重新填写 API Key", false);
            }
        }

        String baseUrl = normalizeBaseUrl(request == null ? null : request.baseUrl());
        if (baseUrl == null && stored != null) {
            baseUrl = stored.baseUrl();
        }
        if (baseUrl == null) {
            baseUrl = providers.listEnabled().stream()
                    .filter(provider -> platform.platformCode().equals(provider.getPlatformCode()))
                    .map(io.github.lnyocly.zhiying.domain.billing.model.entity.ProviderEntity::getBaseUrl)
                    .filter(url -> url != null && !url.isBlank())
                    .findFirst().orElse(null);
        }
        if (baseUrl == null) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "base_url_required",
                    "该平台无默认地址，请填写 Base URL", false);
        }

        ProbeResult result = connectivityProbe.probe(platform.protocol(), baseUrl, apiKey);
        return new ProviderCredentialTestResponseDTO(
                result.status().name().toLowerCase(java.util.Locale.ROOT), result.message(), result.latencyMs());
    }

    @Override
    public boolean delete(String platformCode) {
        String userId = currentUser.userId();
        entitlements.requireEntitlement(userId, EntitlementFlag.BYOK_ENABLED);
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
        try {
            java.net.URI uri = java.net.URI.create(trimmed);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(java.util.Locale.ROOT);
            if ((!"http".equals(scheme) && !"https".equals(scheme))
                    || uri.getHost() == null || uri.getHost().isBlank()) {
                throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_base_url",
                        "baseUrl 必须是有效的 http(s) 地址", false);
            }
        } catch (IllegalArgumentException exception) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_base_url",
                    "baseUrl 必须是有效的 http(s) 地址", false);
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
