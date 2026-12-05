package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.model.ThinkingLevel;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentModelPreferenceDao;
import org.junit.jupiter.api.Test;

import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AgentModelPreferenceRepositoryAdapterTest {

    @Test
    void cachePurgesExpiredEntriesAndStaysBoundedUnderHighCardinality() {
        IAgentModelPreferenceDao dao = mock(IAgentModelPreferenceDao.class);
        when(dao.findThinkingLevel("u1", "m1")).thenReturn("high");
        when(dao.findThinkingLevel("u2", "m1")).thenReturn("low");
        when(dao.findThinkingLevel("u3", "m1")).thenReturn("medium");
        when(dao.findThinkingLevel("u4", "m1")).thenReturn("high");

        AtomicLong now = new AtomicLong(100_000L);
        AgentModelPreferenceRepositoryAdapter adapter = new AgentModelPreferenceRepositoryAdapter(dao, 3, now::get);

        assertEquals(ThinkingLevel.HIGH, adapter.find("u1", "m1"));
        assertEquals(ThinkingLevel.LOW, adapter.find("u2", "m1"));
        assertEquals(ThinkingLevel.MEDIUM, adapter.find("u3", "m1"));
        assertEquals(3, adapter.cacheSize());

        // Cached hit within TTL does not query DAO again
        assertEquals(ThinkingLevel.HIGH, adapter.find("u1", "m1"));
        verify(dao, times(1)).findThinkingLevel("u1", "m1");

        // Advance past TTL and insert a 4th key -> expired keys are purged first
        now.addAndGet(AgentModelPreferenceRepositoryAdapter.TTL_MILLIS + 1);
        assertEquals(ThinkingLevel.HIGH, adapter.find("u4", "m1"));
        assertEquals(1, adapter.cacheSize());

        // Fill with live keys beyond capacity -> stays strictly bounded <= maxEntries
        adapter.save("u1", "m1", ThinkingLevel.LOW);
        adapter.save("u2", "m1", ThinkingLevel.HIGH);
        adapter.save("u3", "m1", ThinkingLevel.MEDIUM);
        assertTrue(adapter.cacheSize() <= 3, "cacheSize must remain bounded, got " + adapter.cacheSize());
        assertEquals(ThinkingLevel.MEDIUM, adapter.find("u3", "m1"));
    }
}
