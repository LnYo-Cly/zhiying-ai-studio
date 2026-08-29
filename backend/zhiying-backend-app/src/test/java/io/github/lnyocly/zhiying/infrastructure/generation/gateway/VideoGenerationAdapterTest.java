package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.platform.openai.video.entity.VideoCreateRequest;
import io.github.lnyocly.ai4j.platform.openai.video.entity.VideoResponse;
import io.github.lnyocly.ai4j.service.IVideoService;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import org.junit.jupiter.api.Test;

import java.io.InputStream;

import static io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus.SUCCEEDED;
import static org.junit.jupiter.api.Assertions.assertEquals;

/** 视频网关路由：实例 id → ai4j 方言；MiniMax 目录 id → 上游 model 名。 */
class VideoGenerationAdapterTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void minimaxRoutesToDialectAndMapsUpstreamModel() throws Exception {
        FakeVideoService minimax = new FakeVideoService("mmx-task-1");
        VideoGenerationAdapter adapter = adapter("minimax-video", "https://api.minimax.chat",
                "sk-cp-test", new FakeVideoService("openai"), new FakeVideoService("grok"), minimax);

        String taskId = adapter.submit(task("minimax-hailuo-2.3"));

        assertEquals("mmx-task-1", taskId);
        assertEquals("https://api.minimax.chat", minimax.lastBaseUrl);
        assertEquals("sk-cp-test", minimax.lastApiKey);
        assertEquals("MiniMax-Hailuo-2.3", minimax.lastRequest.getModel());
        assertEquals("镜头提示词", minimax.lastRequest.getPrompt());
        assertEquals("https://pub.example/first-frame.png", minimax.lastRequest.getInputImage());
    }

    @Test
    void minimaxPollMapsSucceededAndCarriesVideoUrl() throws Exception {
        FakeVideoService minimax = new FakeVideoService("mmx-task-1");
        minimax.nextStatus = "succeeded";
        minimax.nextVideoUrl = "https://api.minimax.chat/files/retrieve?file_id=f1&Signature=x";
        VideoGenerationAdapter adapter = adapter("minimax-video", "https://api.minimax.chat",
                "sk-cp-test", new FakeVideoService("openai"), new FakeVideoService("grok"), minimax);

        VideoGenerationAdapter.ProviderTaskStatus status =
                adapter.poll(taskWithProviderId("minimax-hailuo-2.3", "mmx-task-1"));

        assertEquals("succeeded", status.status());
        assertEquals(minimax.nextVideoUrl, status.videoUrl());
        assertEquals(SUCCEEDED, VideoGenerationAdapter.mapStatus(status.status()));
    }

    @Test
    void grokRoutingUnaffected() throws Exception {
        FakeVideoService grok = new FakeVideoService("grok-req-1");
        VideoGenerationAdapter adapter = adapter("grok", "http://grok.example/", "gk",
                new FakeVideoService("openai"), grok, new FakeVideoService("minimax"));

        assertEquals("grok-req-1", adapter.submit(task("grok-imagine-video")));
        assertEquals("grok-imagine-video", grok.lastRequest.getModel()); // 目录 id 原样透传
    }

    private VideoGenerationAdapter adapter(String instanceId, String baseUrl, String apiKey,
                                           IVideoService openAi, IVideoService grok, IVideoService minimax) {
        return new VideoGenerationAdapter(objectMapper, new FakeResolver(instanceId, baseUrl, apiKey),
                openAi, grok, minimax);
    }

    private static GenerationTask task(String model) {
        return taskWithProviderId(model, null);
    }

    private static GenerationTask taskWithProviderId(String model, String providerTaskId) {
        String payload = "{\"referencePackage\":{\"shot\":{\"prompt\":\"镜头提示词\"},"
                + "\"references\":[{\"url\":\"https://pub.example/first-frame.png\",\"refType\":\"first_frame\"}]}}";
        return new GenerationTask("task-1", "project-1", "shot-1", model, 1,
                "idem-1", null, payload, null, providerTaskId, null, null, null, null, null);
    }

    private record FakeResolver(String instanceId, String baseUrl, String apiKey) implements ProviderResolver {
        @Override
        public ResolvedProvider resolve(String providerId) {
            return null;
        }

        @Override
        public ResolvedProvider resolveFor(String modelId, String modality, String operation, String credentialPurpose) {
            return new ResolvedProvider(instanceId, "openai", baseUrl, apiKey, instanceId);
        }
    }

    private static final class FakeVideoService implements IVideoService {
        private final String taskId;
        String nextStatus = "processing";
        String nextVideoUrl = "https://down.example/v.mp4";
        String lastBaseUrl;
        String lastApiKey;
        VideoCreateRequest lastRequest;

        private FakeVideoService(String taskId) {
            this.taskId = taskId;
        }

        public VideoResponse create(String baseUrl, String apiKey, VideoCreateRequest request) {
            this.lastBaseUrl = baseUrl;
            this.lastApiKey = apiKey;
            this.lastRequest = request;
            VideoResponse response = new VideoResponse();
            response.setId(taskId);
            return response;
        }

        public VideoResponse create(VideoCreateRequest request) { return create(null, null, request); }

        public VideoResponse retrieve(String baseUrl, String apiKey, String taskId) {
            this.lastBaseUrl = baseUrl;
            this.lastApiKey = apiKey;
            VideoResponse response = new VideoResponse();
            response.setId(taskId);
            response.setStatus(nextStatus);
            response.setVideoUrl(nextVideoUrl);
            return response;
        }

        public VideoResponse retrieve(String taskId) { return retrieve(null, null, taskId); }
        public InputStream content(String baseUrl, String apiKey, String fileId) { throw new UnsupportedOperationException(); }
        public InputStream content(String fileId) { throw new UnsupportedOperationException(); }
        public VideoResponse remix(String baseUrl, String apiKey, String taskId, String prompt) { throw new UnsupportedOperationException(); }
        public VideoResponse remix(String taskId, String prompt) { throw new UnsupportedOperationException(); }
    }
}
