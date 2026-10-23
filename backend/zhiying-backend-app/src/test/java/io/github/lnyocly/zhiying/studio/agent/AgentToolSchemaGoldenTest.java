package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * 锁住对模型公开的工具面：任何 schema/描述变化都必须同步更新 golden，评审才能在 diff 里看到模型看到的变化。
 * 更新：{@code mvn test -f backend/pom.xml -Dtest=AgentToolSchemaGoldenTest -DupdateGolden=true}。
 */
class AgentToolSchemaGoldenTest {

    private static final Path GOLDEN = Path.of("src/test/resources/agent/agent-tools.golden.json");

    @Test
    void advertisedToolSpecsMatchGolden() throws Exception {
        String actual = new ObjectMapper()
                .enable(SerializationFeature.INDENT_OUTPUT)
                .enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
                .writeValueAsString(HostStudioToolExecutor.allToolSpecs())
                .replace("\r\n", "\n") + "\n";
        if (Boolean.getBoolean("updateGolden")) {
            Files.createDirectories(GOLDEN.getParent());
            Files.writeString(GOLDEN, actual, StandardCharsets.UTF_8);
        }
        String golden = Files.readString(GOLDEN, StandardCharsets.UTF_8).replace("\r\n", "\n");
        assertEquals(golden, actual, "agent tool schema drifted from " + GOLDEN + "; rerun with -DupdateGolden=true and review the diff");
    }
}
