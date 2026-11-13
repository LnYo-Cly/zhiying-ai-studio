package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentProjectMemoryRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

/**
 * Y3-PR3 / G6：软删记忆的 30 天物理清理（设计 §4.5）。
 *
 * <p>接入仓内既有的 Spring {@code @Scheduled} 机制（{@code GenerationConfig} 已开
 * {@code @EnableScheduling}），不新建调度框架。默认每天 03:20 跑一次；只清
 * {@code deleted_at < now-30d} 的行，软删后 30 天内仍可被后续清理追溯。
 */
@Component
public class AgentProjectMemoryPurgeJob {

    private static final Logger LOG = LoggerFactory.getLogger(AgentProjectMemoryPurgeJob.class);

    static final int RETENTION_DAYS = 30;

    private final AgentProjectMemoryRepository memories;

    public AgentProjectMemoryPurgeJob(AgentProjectMemoryRepository memories) {
        this.memories = memories;
    }

    @Scheduled(cron = "${zhiying.agent.memory.purge-cron:0 20 3 * * *}")
    public void purge() {
        Instant cutoff = Instant.now().minus(RETENTION_DAYS, ChronoUnit.DAYS);
        int removed = memories.purgeDeletedBefore(cutoff);
        if (removed > 0) {
            LOG.info("agent project memory purge removed {} rows deleted before {}", removed, cutoff);
        }
    }
}
