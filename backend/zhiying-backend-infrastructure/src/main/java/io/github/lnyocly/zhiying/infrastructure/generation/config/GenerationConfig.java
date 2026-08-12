package io.github.lnyocly.zhiying.infrastructure.generation.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Scheduling is harmless when the poller is off: it is @ConditionalOnProperty. */
@Configuration
@EnableConfigurationProperties(GenerationProviderProperties.class)
@EnableScheduling
public class GenerationConfig {
}
