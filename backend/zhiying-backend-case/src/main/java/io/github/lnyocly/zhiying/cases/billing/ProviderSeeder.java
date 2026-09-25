package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.ProviderRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.ProviderEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Seeds ai_provider from environment variables on first boot (when the table is empty).
 * After that, providers are managed via the admin API — env vars are only the bootstrap path.
 *
 * <p>The keys read here mirror the names in application.yml and .env.example, so no new config
 * surface is introduced. Once seeded, changing a provider does not need a restart.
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
        List<ProviderEntity> existing = providers.listAll();
        if (existing.isEmpty()) {
            seedAllFromEnv();
        } else {
            log.info("provider seeder: {} provider(s) already in DB, skipping env seed", existing.size());
        }
        // Grok is seeded independently of the empty-table bootstrap: V32 registers the
        // instance and models, but the credential is operator config and must arrive from
        // env (or Admin) and be stored encrypted before any Grok call can resolve.
        ensureCredential("grok", "Grok 官方网关", "ZY_LLM_GROK_BASE_URL", "ZY_LLM_GROK_API_KEY", 10);
        // Same for MiniMax video (V39 registers instance + models): the video key is
        // separate from any chat key, so it gets its own env pair.
        ensureCredential("minimax-video", "MiniMax Hailuo 视频", "ZY_MINIMAX_VIDEO_BASE_URL", "ZY_MINIMAX_VIDEO_API_KEY", 20, "video");
        ensureCredential("notoken-seedance", "Seedance (notoken)", "ZY_SEEDANCE_VIDEO_BASE_URL", "ZY_SEEDANCE_VIDEO_API_KEY", 21, "video");
        // Agnes：一把 key 同时服务 video/image/text 三种模态（purpose=general 兜底所有模态路由）。
        ensureCredential("agnes", "Agnes AI", "ZY_AGNES_BASE_URL", "ZY_AGNES_API_KEY", 22);
        // SiliconFlow ASR（V57 登记 platform=siliconflow + 实例）：转写走 ai_provider 治理，
        // 运行时经 ProviderResolver 解析 + BYOK 叠加。读 zhiying.asr.* 属性而非裸 env 名，
        // 保持与旧适配器相同的取值面（env 与 yml 覆盖都命中）。
        ensureCredential("siliconflow-asr", "SiliconFlow ASR 转写",
                "zhiying.asr.base-url", "zhiying.asr.api-key", 23, "audio");
    }

    private void seedAllFromEnv() {
        Map<String, String[]> seeds = new LinkedHashMap<>();
        // [displayName, baseUrlEnv, apiKeyEnv]
        seeds.put("minimax", new String[]{"MiniMax", "ZY_LLM_MINIMAX_BASE_URL", "ZY_LLM_MINIMAX_API_KEY"});
        seeds.put("glm", new String[]{"智谱 GLM", "ZY_LLM_GLM_BASE_URL", "ZY_LLM_GLM_API_KEY"});
        seeds.put("openai", new String[]{"OpenAI 中转", "ZY_LLM_OPENAI_BASE_URL", "ZY_LLM_OPENAI_API_KEY"});
        seeds.put("chatfire", new String[]{"Chatfire 视频", "ZY_GEN_CHATFIRE_BASE_URL", "ZY_GEN_CHATFIRE_API_KEY"});
        seeds.put("happyapi", new String[]{"HappyAPI 视频", "ZY_GEN_HAPPYAPI_BASE_URL", "ZY_GEN_HAPPYAPI_API_KEY"});
        seeds.put("happyapi-image", new String[]{"HappyAPI 画图", "ZY_GEN_IMAGE_BASE_URL", "ZY_GEN_IMAGE_API_KEY"});

        int seeded = 0;
        int order = 0;
        for (Map.Entry<String, String[]> entry : seeds.entrySet()) {
            String id = entry.getKey();
            String displayName = entry.getValue()[0];
            String baseUrl = env.getProperty(entry.getValue()[1], "");
            String apiKey = env.getProperty(entry.getValue()[2], "");

            if ("openai".equals(id)) {
                baseUrl = firstNonBlank(baseUrl, env.getProperty("SPEC_AI_BASE_URL", ""));
                apiKey = firstNonBlank(apiKey, env.getProperty("SPEC_AI_API_KEY", ""));
            }

            if (baseUrl.isBlank() || apiKey.isBlank()) {
                log.info("provider seeder: skipping {} (missing {} or {})", id, entry.getValue()[1], entry.getValue()[2]);
                continue;
            }
            providerService.save(id, platformCode(id),
                    displayName, baseUrl, apiKey, "default", "general", true, order++);
            seeded++;
        }
        if (seeded > 0) {
            log.info("provider seeder: seeded {} provider(s) from env", seeded);
            providerService.invalidateCache();
        }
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

    private static String firstNonBlank(String primary, String fallback) {
        return primary != null && !primary.isBlank() ? primary : fallback;
    }

    private static String platformCode(String providerId) {
        return switch (providerId) {
            case "openai", "chatfire", "happyapi", "happyapi-image", "grok", "agnes" -> "openai";
            case "minimax-video" -> "minimax";
            case "notoken-seedance" -> "doubao";
            case "siliconflow-asr" -> "siliconflow";
            default -> providerId;
        };
    }
}
