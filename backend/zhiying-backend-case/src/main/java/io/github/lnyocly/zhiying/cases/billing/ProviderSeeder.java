package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.ProviderRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.ProviderEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Ensures credentials for migration-registered provider instances when env supplies a key.
 * Provider instances and models are registered by Flyway migrations; after that, providers
 * are managed via the admin API — env vars are only the credential bootstrap path.
 *
 * <p>V60 narrows the service to agnes as the only external generation channel; the audio
 * infrastructure channels (local-tts, siliconflow-asr, suno-music per V61) stay enabled. Only those credentials
 * are ensured here — re-seeding retired channels (grok/minimax-video/notoken-seedance and
 * the legacy env seed set) would resurrect instances that V60 disabled.
 */
@Component
public class ProviderSeeder implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(ProviderSeeder.class);

    private final ProviderRepository providers;
    private final ProviderCaseImpl providerService;
    private final Environment env;

    public ProviderSeeder(ProviderRepository providers, ProviderCaseImpl providerService, Environment env) {
        this.providers = providers;
        this.providerService = providerService;
        this.env = env;
    }

    @Override
    public void run(String... args) {
        // Agnes：一把 key 同时服务 video/image/text 三种模态（purpose=general 兜底所有模态路由）。
        ensureCredential("agnes", "Agnes AI", "ZY_AGNES_BASE_URL", "ZY_AGNES_API_KEY", 22);
        // Suno 音乐渠道（V61 独立实例，不复用已停用的 chatfire 通用渠道——它仍被
        // Video/Image 适配器 lookup，重开会复活旧渠道）。上游同一中转，凭据复用
        // ZY_GEN_CHATFIRE_* env，运营配置零迁移。
        ensureCredential("suno-music", "Suno 音乐渠道", "ZY_GEN_CHATFIRE_BASE_URL", "ZY_GEN_CHATFIRE_API_KEY", 24, "audio");
        // SiliconFlow ASR（V57 登记 platform=siliconflow + 实例）：转写走 ai_provider 治理，
        // 运行时经 ProviderResolver 解析 + BYOK 叠加。读 zhiying.asr.* 属性而非裸 env 名，
        // 保持与旧适配器相同的取值面（env 与 yml 覆盖都命中）。
        ensureCredential("siliconflow-asr", "SiliconFlow ASR 转写",
                "zhiying.asr.base-url", "zhiying.asr.api-key", 23, "audio");
    }

    /**
     * Store the credential for one instance when env supplies a key. The key is encrypted
     * by {@code ProviderCaseImpl.save}; nothing plaintext is logged or persisted.
     */
    private void ensureCredential(String id, String displayName, String baseUrlEnv, String apiKeyEnv, int order) {
        ensureCredential(id, displayName, baseUrlEnv, apiKeyEnv, order, "general");
    }

    private void ensureCredential(String id, String displayName, String baseUrlEnv, String apiKeyEnv, int order, String purpose) {
        String apiKey = env.getProperty(apiKeyEnv, "");
        if (apiKey.isBlank()) {
            log.info("provider seeder: {} credential not set ({} missing); configure it in Admin", id, apiKeyEnv);
            return;
        }
        String baseUrl = env.getProperty(baseUrlEnv, "");
        if (baseUrl.isBlank()) {
            ProviderEntity current = providers.listAll().stream()
                    .filter(provider -> id.equals(provider.getId()))
                    .findFirst()
                    .orElse(null);
            baseUrl = current == null ? "" : current.getBaseUrl();
        }
        if (baseUrl.isBlank()) {
            log.warn("provider seeder: {} has no base url ({} missing and no DB row)", id, baseUrlEnv);
            return;
        }
        providerService.save(id, platformCode(id), displayName, baseUrl, apiKey, "default", purpose, true, order);
        providerService.invalidateCache();
        log.info("provider seeder: {} credential stored from {}", id, apiKeyEnv);
    }

    private static String platformCode(String providerId) {
        return switch (providerId) {
            case "agnes" -> "openai";
            case "suno-music" -> "suno";
            case "siliconflow-asr" -> "siliconflow";
            default -> providerId;
        };
    }
}
