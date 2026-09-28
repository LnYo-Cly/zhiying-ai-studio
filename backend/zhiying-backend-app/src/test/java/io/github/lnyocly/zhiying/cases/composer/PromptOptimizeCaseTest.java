package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PromptOptimizeCaseTest {

    private final FakeTextProvider provider = new FakeTextProvider();
    private PromptOptimizeCase service;

    @BeforeEach
    void setUp() {
        service = new PromptOptimizeCase(() -> "user-1", provider, new ObjectMapper());
    }

    @Test
    void optimizeParsesStructuredJson() {
        provider.result = """
                {"optimizedPrompt":"黄昏，雨后的天台，少女逆光而立，霓虹反射在积水里",
                 "negativePrompt":"模糊, 低清, 多余肢体",
                 "changes":["补充了光线与氛围","明确了景别"],
                 "assumptions":["默认电影感写实风"],
                 "variants":["变体一","变体二","变体三"]}
                """;
        PromptOptimizeCase.OptimizeResult result = service.optimize(
                new PromptOptimizeCase.OptimizeRequest("一个女孩在天台", "refine", "seedance-2", "video", null, List.of()));

        assertEquals("黄昏，雨后的天台，少女逆光而立，霓虹反射在积水里", result.optimizedPrompt());
        assertEquals("模糊, 低清, 多余肢体", result.negativePrompt());
        assertEquals(2, result.changes().size());
        assertEquals(1, result.assumptions().size());
        assertEquals(2, result.variants().size()); // 契约上限 2，多余截断
        assertEquals("gpt-5.6-sol", result.modelId());
        assertEquals(1, provider.calls.get());
    }

    @Test
    void optimizeUsesRequestedModel() {
        provider.result = "{\"optimizedPrompt\":\"x\"}";
        service.optimize(new PromptOptimizeCase.OptimizeRequest(
                "一段雨戏", "expand", null, null, "agnes-2.5-flash", List.of()));
        assertEquals("agnes-2.5-flash", provider.lastModel);
    }

    @Test
    void optimizeStripsJsonFenceAndProse() {
        provider.result = "以下是优化结果：\n```json\n{\"optimizedPrompt\":\"围栏内结果\"}\n```\n希望有帮助。";
        PromptOptimizeCase.OptimizeResult result = service.optimize(
                new PromptOptimizeCase.OptimizeRequest("x", "refine", null, null, null, List.of()));
        assertEquals("围栏内结果", result.optimizedPrompt());
    }

    @Test
    void optimizeFallsBackToRawTextWhenNotJson() {
        provider.result = "一段没有 JSON 的纯文本优化结果";
        PromptOptimizeCase.OptimizeResult result = service.optimize(
                new PromptOptimizeCase.OptimizeRequest("x", "refine", null, null, null, List.of()));
        assertEquals("一段没有 JSON 的纯文本优化结果", result.optimizedPrompt());
        assertTrue(result.changes().isEmpty());
    }

    @Test
    void optimizeKeepsOriginalWhenOptimizedFieldMissing() {
        provider.result = "{\"changes\":[\"什么都没给\"]}";
        PromptOptimizeCase.OptimizeResult result = service.optimize(
                new PromptOptimizeCase.OptimizeRequest("原始提示词", "refine", null, null, null, List.of()));
        assertEquals("原始提示词", result.optimizedPrompt());
    }

    @Test
    void optimizeRejectsBlankPrompt() {
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.optimize(
                new PromptOptimizeCase.OptimizeRequest("   ", "refine", null, null, null, List.of())));
        assertEquals(400, problem.status().value());
        assertEquals(0, provider.calls.get());
    }

    @Test
    void optimizeRejectsUnknownMode() {
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.optimize(
                new PromptOptimizeCase.OptimizeRequest("x", "explode", null, null, null, List.of())));
        assertEquals(400, problem.status().value());
    }

    @Test
    void referenceModeRequiresConnectedReferences() {
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.optimize(
                new PromptOptimizeCase.OptimizeRequest("x", "reference", null, null, null, List.of())));
        assertEquals(400, problem.status().value());
        assertEquals(0, provider.calls.get());
    }

    @Test
    void referenceModeListsOnlySubmittedReferences() {
        provider.result = "{\"optimizedPrompt\":\"x\"}";
        service.optimize(new PromptOptimizeCase.OptimizeRequest(
                "让角色跑起来", "reference", null, "video", null,
                List.of(new PromptOptimizeCase.OptimizeReference("image", "主角定妆照", "reference", 2),
                        new PromptOptimizeCase.OptimizeReference("video", "运镜样片", "reference", 1))));

        String userText = provider.lastUserText;
        assertTrue(userText.contains("第2项（image）：主角定妆照"));
        assertTrue(userText.contains("第1项（video）：运镜样片"));
        assertTrue(userText.contains("让角色跑起来"));
    }

    @Test
    void providerFailurePropagatesAsApiProblem() {
        provider.failure = new TextGenerationPort.ProviderException("provider_timeout", "文本服务响应超时。", true);
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.optimize(
                new PromptOptimizeCase.OptimizeRequest("x", "refine", null, null, null, List.of())));
        assertEquals(502, problem.status().value());
        assertTrue(problem.retryable());
    }

    @Test
    void unconfiguredModelRejected() {
        provider.configured = false;
        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.optimize(
                new PromptOptimizeCase.OptimizeRequest("x", "refine", null, null, null, List.of())));
        assertEquals(422, problem.status().value());
        assertEquals(0, provider.calls.get());
    }

    @Test
    void systemPromptDeclaresJsonContract() {
        provider.result = "{\"optimizedPrompt\":\"x\"}";
        service.optimize(new PromptOptimizeCase.OptimizeRequest("x", "refine", null, null, null, List.of()));
        String system = provider.lastHistory.get(0).get("content");
        assertTrue(system.contains("optimizedPrompt"));
        assertTrue(system.contains("negativePrompt"));
        assertTrue(system.contains("variants"));
    }

    private static final class FakeTextProvider implements TextGenerationPort {
        private final AtomicInteger calls = new AtomicInteger();
        private ProviderException failure;
        private String result = "{}";
        private boolean configured = true;
        private String lastModel;
        private String lastUserText;
        private List<Map<String, String>> lastHistory = List.of();

        public boolean isConfigured(String modelId, String operation) { return configured; }
        public String defaultModelId() { return "gpt-5.6-sol"; }

        public ChatResult chat(String userId, String modelId, String userText,
                               List<Map<String, String>> history) throws Exception {
            calls.incrementAndGet();
            lastModel = modelId;
            lastUserText = userText;
            lastHistory = history;
            if (failure != null) throw failure;
            return new ChatResult(result, "specai", modelId, "openai_chat_completions", 2, 3, true);
        }
    }
}
