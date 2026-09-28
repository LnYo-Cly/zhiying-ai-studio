package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.billing.ByokCatalogScope;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import org.springframework.http.HttpStatus;

import java.util.Map;
import java.util.Set;

/**
 * BYOK 常驻条目的消费侧 fail-closed 守卫：条目以「凭据存在性」常驻
 * （catalogScope=user），但 credentialReady=false（凭据缺失/停用）时，
 * 会话开启、消息发送、批准生成一律拒绝——绝不静默回落平台凭据计费。
 */
final class StudioAgentByokGuard {

    private StudioAgentByokGuard() {
    }

    static void requireReady(String userId, String modelId,
                             ModelCatalogRepository modelCatalog,
                             UserProviderCredentialRepository userCredentials) {
        if (modelId == null || modelId.isBlank() || userCredentials == null) return;
        Set<String> configured = userCredentials.configuredPlatformCodes(userId);
        if (configured.isEmpty()) return;
        Map<String, Set<String>> routePlatforms = modelCatalog.enabledRoutePlatformCodes();
        if (!ByokCatalogScope.resident(modelId, routePlatforms, configured)
                || ByokCatalogScope.userScoped(modelId, routePlatforms,
                userCredentials.enabledPlatformCodes(userId))) {
            return;
        }
        throw new ApiProblem(HttpStatus.BAD_REQUEST, "MODEL_CREDENTIAL_REQUIRED",
                "model requires a configured and enabled platform credential: " + modelId, false);
    }
}
