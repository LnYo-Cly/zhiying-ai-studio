package io.github.lnyocly.zhiying.infrastructure.music.adapter.port;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.lnyocly.ai4j.config.SunoConfig;
import io.github.lnyocly.ai4j.platform.suno.music.SunoMusicService;
import io.github.lnyocly.ai4j.platform.suno.music.entity.SunoFetchResponse;
import io.github.lnyocly.ai4j.platform.suno.music.entity.SunoMusicRequest;
import io.github.lnyocly.ai4j.platform.suno.music.entity.SunoSubmitResponse;
import io.github.lnyocly.ai4j.platform.suno.music.entity.SunoTask;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.music.adapter.port.MusicGenerationPort;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Locale;

/**
 * 音乐生成（Suno，经 OpenAI 兼容中转）。渠道实例优先：suno-music 渠道（V61 独立
 * 身份，不复用已停用的 chatfire 通用渠道）运营配好后直接用其 baseUrl/apiKey；
 * 无 DB 渠道时回落 env（链路先通，key 运营后配）。
 */
@Component
public class SunoMusicPortAdapter implements MusicGenerationPort {

    private static final String MUSIC_INSTANCE = "suno-music";

    private final SunoMusicService musicService;
    private final ProviderResolver providerResolver;

    @Value("${zhiying.generation.providers.chatfire.base-url:${ZY_GEN_CHATFIRE_BASE_URL:https://api.chatfire.cn/}}")
    private String chatfireBaseUrl;

    @Value("${zhiying.generation.providers.chatfire.api-key:${ZY_GEN_CHATFIRE_API_KEY:}}")
    private String chatfireApiKey;

    public SunoMusicPortAdapter(ProviderResolver providerResolver) {
        this.providerResolver = providerResolver;
        Configuration configuration = new Configuration();
        configuration.setSunoConfig(new SunoConfig());
        this.musicService = new SunoMusicService(configuration);
    }

    @Override
    public boolean isConfigured() {
        return resolve(null) != null;
    }

    @Override
    public String submit(MusicSubmission submission, String userId) throws Exception {
        Credentials credentials = requireCredentials(userId);
        SunoMusicRequest request = SunoMusicRequest.builder()
                .prompt(submission.prompt())
                .tags(submission.tags())
                .title(submission.title())
                .gptDescriptionPrompt(submission.gptDescriptionPrompt())
                .makeInstrumental(submission.makeInstrumental())
                .negativeTags(submission.negativeTags())
                .mv(submission.mv())
                .build();
        SunoSubmitResponse response = musicService.submitMusic(credentials.baseUrl(), credentials.apiKey(), request);
        if (response == null || !response.isSuccess() || response.getData() == null || response.getData().isBlank()) {
            throw new IllegalStateException("suno submit failed: "
                    + (response == null ? "empty response" : response.getMessage()));
        }
        return response.getData();
    }

    @Override
    public MusicTaskSnapshot poll(String providerTaskId, String userId) throws Exception {
        Credentials credentials = requireCredentials(userId);
        SunoFetchResponse response = musicService.fetch(credentials.baseUrl(), credentials.apiKey(), providerTaskId);
        if (response == null || response.getData() == null) {
            return new MusicTaskSnapshot("running", null, null);
        }
        SunoTask task = response.getData();
        String status = normalize(task.getStatus());
        if ("failed".equals(status)) {
            return new MusicTaskSnapshot("failed", null, task.getFailReason());
        }
        if ("success".equals(status)) {
            return new MusicTaskSnapshot("success", firstAudioUrl(task.getData()), null);
        }
        return new MusicTaskSnapshot("running", null, null);
    }

    /** SunoTask.data 为歌曲数组，取首个可用的音频地址。 */
    static String firstAudioUrl(JsonNode data) {
        if (data == null) return null;
        JsonNode array = data.isArray() ? data : null;
        int size = array == null ? 0 : array.size();
        for (int i = 0; i < Math.max(1, size); i++) {
            JsonNode song = array == null ? data : array.get(i);
            if (song == null || !song.isObject()) continue;
            for (String field : new String[]{"audio_url", "source_audio_url", "url"}) {
                String url = song.path(field).asText("");
                if (!url.isBlank()) return url;
            }
        }
        return null;
    }

    private static String normalize(String status) {
        if (status == null) return "running";
        return switch (status.toLowerCase(Locale.ROOT)) {
            case "success", "succeeded", "complete", "completed" -> "success";
            case "failure", "failed", "error" -> "failed";
            default -> "running";
        };
    }

    private Credentials requireCredentials(String userId) {
        Credentials credentials = resolve(userId);
        if (credentials == null) {
            throw new IllegalStateException("suno channel is not configured");
        }
        return credentials;
    }

    private Credentials resolve(String userId) {
        if (providerResolver != null) {
            ProviderResolver.Lookup lookup = providerResolver.lookup(MUSIC_INSTANCE, userId);
            ProviderResolver.ResolvedProvider provider = lookup.usableOrNull();
            if (provider != null) {
                return new Credentials(provider.baseUrl(), provider.apiKey());
            }
            if (!lookup.allowsEnvFallback()) {
                return null;
            }
        }
        if (chatfireApiKey != null && !chatfireApiKey.isBlank()
                && chatfireBaseUrl != null && !chatfireBaseUrl.isBlank()) {
            return new Credentials(chatfireBaseUrl, chatfireApiKey);
        }
        return null;
    }

    private record Credentials(String baseUrl, String apiKey) {
    }
}
