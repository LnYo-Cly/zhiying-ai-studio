package io.github.lnyocly.zhiying;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(properties = {
        "spring.flyway.enabled=false",
        "zhiying.composer.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1"
})
class ZhiyingBackendApplicationSmokeTest {

    @Test
    void contextLoads() {
    }
}
