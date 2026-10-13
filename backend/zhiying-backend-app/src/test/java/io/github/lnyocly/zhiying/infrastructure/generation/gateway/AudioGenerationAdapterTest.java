package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import io.github.lnyocly.ai4j.platform.openai.audio.entity.TextToSpeech;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.Transcription;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.TranscriptionResponse;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.Translation;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.TranslationResponse;
import io.github.lnyocly.ai4j.service.IAudioService;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** TTS 网关适配：url 模式合成 → 渠道回 URL → 环回地址改写 → storeFromUrl 转存。 */
class AudioGenerationAdapterTest {

    @Test
    void synthesizeStoresUrlResultAndRewritesLoopbackHost() throws Exception {
        // 渠道媒体地址回环（127.0.0.1:8879）但渠道实例 base 是公网 host → 改写后转存
        FakeAudioService audioService = new FakeAudioService("http://127.0.0.1:8879/files/a.mp3");
        FakeResolver resolver = new FakeResolver("https://tts.example/");
        FakeStorage storage = new FakeStorage();
        AudioGenerationAdapter adapter = new AudioGenerationAdapter(storage, resolver, null, audioService);

        StorageService.StoredFile stored = adapter.synthesize("user-1", "project-1", "local-chatterbox",
                "旁白", "narrator", "https://pub.example/ref.wav");

        assertEquals("https://tts.example/", audioService.lastBaseUrl); // 渠道实例 baseUrl/apiKey 注入
        assertEquals("local", audioService.lastApiKey);
        assertEquals("local-chatterbox", audioService.lastRequest.getModel());
        assertEquals("旁白", audioService.lastRequest.getInput());
        assertEquals("url", audioService.lastRequest.getResponseFormat());
        assertEquals("narrator", audioService.lastRequest.getVoice());
        assertEquals("https://pub.example/ref.wav", audioService.lastRequest.getPromptAudioUrl());
        assertEquals("https://tts.example/files/a.mp3", storage.lastUrl);
        assertEquals("project-1", storage.lastProjectId);
        assertEquals("audio", storage.lastKind);
        assertEquals("storage://project-1/audio/a.mp3", stored.storageUri());
    }

    @Test
    void unconfiguredProviderFailsClosed() {
        AudioGenerationAdapter adapter = new AudioGenerationAdapter(
                new FakeStorage(), new FakeResolver(null), null, new FakeAudioService("x"));
        try {
            adapter.synthesize("user-1", "p", "local-chatterbox", "t", null, null);
            throw new AssertionError("expected failure");
        } catch (Exception expected) {
            assertEquals("audio provider is not configured", expected.getMessage());
        }
    }

    @Test
    void byokChannelFailureIsAttributedToUserCredential() {
        // 用户密钥渠道耗尽后，抛出消息必须归因到「你的密钥」而非平台故障
        FakeResolver resolver = new FakeResolver("https://tts.example/");
        resolver.owner = "user:user-1";
        AudioGenerationAdapter adapter = new AudioGenerationAdapter(
                new FakeStorage(), resolver, null, new FakeAudioService(null));

        try {
            adapter.synthesize("user-1", "p", "local-chatterbox", "t", null, null);
            throw new AssertionError("expected failure");
        } catch (Exception expected) {
            assertTrue(expected.getMessage().startsWith("你的密钥（"));
            assertTrue(expected.getMessage().contains("boom"));
        }
    }

    private static final class FakeAudioService implements IAudioService {
        private final String url;
        private String lastBaseUrl;
        private String lastApiKey;
        private TextToSpeech lastRequest;

        private FakeAudioService(String url) { this.url = url; }

        public String textToSpeechUrl(String baseUrl, String apiKey, TextToSpeech textToSpeech) {
            this.lastBaseUrl = baseUrl;
            this.lastApiKey = apiKey;
            this.lastRequest = textToSpeech;
            if (url == null) throw new IllegalStateException("boom");
            return url;
        }

        public String textToSpeechUrl(TextToSpeech textToSpeech) { return textToSpeechUrl(null, null, textToSpeech); }
        public InputStream textToSpeech(String baseUrl, String apiKey, TextToSpeech textToSpeech) { throw new UnsupportedOperationException(); }
        public InputStream textToSpeech(TextToSpeech textToSpeech) { throw new UnsupportedOperationException(); }
        public TranscriptionResponse transcription(String baseUrl, String apiKey, Transcription transcription) { throw new UnsupportedOperationException(); }
        public TranscriptionResponse transcription(Transcription transcription) { throw new UnsupportedOperationException(); }
        public TranslationResponse translation(String baseUrl, String apiKey, Translation translation) { throw new UnsupportedOperationException(); }
        public TranslationResponse translation(Translation translation) { throw new UnsupportedOperationException(); }
    }

    private static final class FakeResolver implements ProviderResolver {
        private final String baseUrl;
        private String owner = "platform";
        private FakeResolver(String baseUrl) { this.baseUrl = baseUrl; }

        public ResolvedProvider resolve(String providerId) { return null; }

        @Override
        public List<ResolvedProvider> resolveAllFor(String modelId, String modality, String operation,
                                                    String credentialPurpose) {
            return baseUrl == null ? List.of() : List.of(
                    new ResolvedProvider("local-tts", "openai", baseUrl, "local", "本地 TTS", owner));
        }
    }

    private static final class FakeStorage implements StorageService {

        /** 测试替身:默认视为对象存在,保持既有去重行为;需要模拟缺失时覆写本方法。 */
        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        private String lastUrl;
        private String lastProjectId;
        private String lastKind;

        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            throw new UnsupportedOperationException();
        }
        public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) {
            this.lastProjectId = projectId;
            this.lastKind = kind;
            this.lastUrl = sourceUrl;
            return new StoredFile("storage://" + projectId + "/" + kind + "/a.mp3", "sha", 1024, "a.mp3", "audio/mpeg");
        }
        public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) {
            throw new UnsupportedOperationException();
        }
        public StoredContent read(String storageUri) { throw new UnsupportedOperationException(); }
        public void delete(String storageUri) { }
    }
}
