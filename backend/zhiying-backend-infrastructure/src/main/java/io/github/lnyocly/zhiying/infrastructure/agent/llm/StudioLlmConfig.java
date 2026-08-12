package io.github.lnyocly.zhiying.infrastructure.agent.llm;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(StudioLlmProperties.class)
public class StudioLlmConfig {
}
