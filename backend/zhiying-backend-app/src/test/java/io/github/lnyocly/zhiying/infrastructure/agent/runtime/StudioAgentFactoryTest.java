package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.Agent;
import io.github.lnyocly.ai4j.agent.trace.TracePricing;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IModelCatalogDao;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.ModelProtocol;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.StudioLlmProperties;
import org.junit.jupiter.api.Test;

import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StudioAgentFactoryTest {

    @Test
    void agentCacheEvictsLeastRecentlyUsedByokRouteWhenCapExceeded() {
        AtomicLong now = new AtomicLong(100_000L);
        StudioAgentFactory factory = factory(null, 2, now);

        StudioAgentFactory.ProviderRoute routeA = route("model-a", "sk-user-a");
        StudioAgentFactory.ProviderRoute routeB = route("model-b", "sk-user-b");
        StudioAgentFactory.ProviderRoute routeC = route("model-c", "sk-user-c");

        Agent agentA = factory.agentFor(routeA);
        Agent agentB = factory.agentFor(routeB);
        // Touch A so B becomes least recently used
        assertSame(agentA, factory.agentFor(routeA));

        Agent agentC = factory.agentFor(routeC);
        assertEquals(2, factory.cachedAgentCount());
        assertSame(agentA, factory.agentFor(routeA));
        assertSame(agentC, factory.agentFor(routeC));
        // B was evicted and must be rebuilt rather than leaking unbounded entries
        Agent rebuiltB = factory.agentFor(routeB);
        assertNotSame(agentB, rebuiltB);
        assertEquals(2, factory.cachedAgentCount());
    }

    @Test
    void pricingCacheHonorsTtlAndDoesNotPoisonOnTransientDbFailure() {
        IModelCatalogDao catalog = mock(IModelCatalogDao.class);
        AtomicLong now = new AtomicLong(100_000L);
        when(catalog.findMetadataJson("gpt-5"))
                .thenThrow(new RuntimeException("transient db outage"))
                .thenReturn("{\"pricing\":{\"inputPerMillion\":2.5,\"outputPerMillion\":10.0,\"currency\":\"USD\"}}")
                .thenReturn("{\"pricing\":{\"inputPerMillion\":4.0,\"outputPerMillion\":12.0,\"currency\":\"USD\"}}");

        StudioAgentFactory factory = factory(catalog, 4, now);

        // Cold-start transient DB outage returns empty pricing without poisoning cache
        TracePricing failed = factory.resolvePricing("gpt-5");
        assertNull(failed.getInputCostPerMillionTokens());

        // Immediate retry loads v1 pricing
        TracePricing v1 = factory.resolvePricing("gpt-5");
        assertEquals(2.5, v1.getInputCostPerMillionTokens());
        assertEquals(10.0, v1.getOutputCostPerMillionTokens());

        // Within TTL, cached pricing is served without hitting DB again
        now.addAndGet(StudioAgentFactory.PRICING_TTL_MS - 1);
        assertEquals(2.5, factory.resolvePricing("gpt-5").getInputCostPerMillionTokens());
        verify(catalog, times(2)).findMetadataJson("gpt-5");

        // After TTL expires, admin pricing update is picked up automatically
        now.addAndGet(2);
        TracePricing v2 = factory.resolvePricing("gpt-5");
        assertEquals(4.0, v2.getInputCostPerMillionTokens());
        assertEquals(12.0, v2.getOutputCostPerMillionTokens());
        verify(catalog, times(3)).findMetadataJson("gpt-5");
    }

    private static StudioAgentFactory factory(IModelCatalogDao catalog, int maxAgents, AtomicLong now) {
        return new StudioAgentFactory(
                new StudioLlmProperties(), null, new ObjectMapper(), null, catalog, null,
                () -> null, () -> null, () -> null, () -> null, null, null, null,
                maxAgents, now::get);
    }

    private static StudioAgentFactory.ProviderRoute route(String modelId, String apiKey) {
        return new StudioAgentFactory.ProviderRoute(
                "openai", modelId, ModelProtocol.OPENAI_CHAT_COMPLETIONS, "https://api.openai.com/v1/", apiKey);
    }
}
