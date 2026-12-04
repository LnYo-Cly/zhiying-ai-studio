package io.github.lnyocly.zhiying;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.autoconfigure.http.HttpMessageConvertersAutoConfiguration;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.autoconfigure.task.TaskExecutionAutoConfiguration;
import org.springframework.boot.autoconfigure.task.TaskSchedulingAutoConfiguration;
import org.springframework.boot.autoconfigure.web.embedded.EmbeddedWebServerFactoryCustomizerAutoConfiguration;
import org.springframework.boot.autoconfigure.web.servlet.DispatcherServletAutoConfiguration;
import org.springframework.boot.autoconfigure.web.servlet.ServletWebServerFactoryAutoConfiguration;
import org.springframework.boot.autoconfigure.web.servlet.WebMvcAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.task.AsyncTaskExecutor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Verifies JDK 25 runtime + {@code spring.threads.virtual.enabled=true} from {@code application.yml}:
 * embedded Tomcat request handling and Spring's {@code applicationTaskExecutor} execute on virtual
 * threads while Tomcat's NIO Acceptor/Poller platform threads remain present (assumed by container smoke).
 */
@SpringBootTest(
        classes = {VirtualThreadsRuntimeTest.ProbeConfig.class, VirtualThreadsRuntimeTest.ProbeController.class},
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT
)
class VirtualThreadsRuntimeTest {

    @Autowired
    private Environment environment;

    @Autowired
    @Qualifier("applicationTaskExecutor")
    private AsyncTaskExecutor applicationTaskExecutor;

    @Autowired
    private TestRestTemplate restTemplate;

    @Test
    void runsOnJdk25WithVirtualThreadsEnabledByDefault() {
        assertTrue(Runtime.version().feature() >= 25,
                "Expected JDK 25+, got " + Runtime.version());
        assertEquals(Boolean.TRUE,
                environment.getProperty("spring.threads.virtual.enabled", Boolean.class),
                "application.yml must default spring.threads.virtual.enabled to true");
    }

    @Test
    void springTaskExecutorDispatchesOnVirtualThread() throws Exception {
        Boolean virtual = applicationTaskExecutor
                .submitCompletable(() -> Thread.currentThread().isVirtual())
                .get(5, TimeUnit.SECONDS);
        assertEquals(Boolean.TRUE, virtual, "applicationTaskExecutor should run on a virtual thread");
    }

    @Test
    @SuppressWarnings("unchecked")
    void embeddedTomcatHandlesRequestsOnVirtualThreadWhileKeepingNioPlatformThreads() {
        Map<String, Object> body = restTemplate.getForObject("/__vt-probe", Map.class);
        assertNotNull(body);
        assertEquals(Boolean.TRUE, body.get("virtual"),
                "Tomcat request handler should run on a virtual thread, got: " + body);

        boolean hasTomcatNioPlatformThread = Thread.getAllStackTraces().keySet().stream()
                .map(Thread::getName)
                .anyMatch(name -> name.startsWith("http-nio-"));
        assertTrue(hasTomcatNioPlatformThread,
                "Expected Tomcat http-nio-* Acceptor/Poller platform threads to remain present");
    }

    @Configuration(proxyBeanMethods = false)
    @ImportAutoConfiguration({
            ServletWebServerFactoryAutoConfiguration.class,
            EmbeddedWebServerFactoryCustomizerAutoConfiguration.class,
            DispatcherServletAutoConfiguration.class,
            WebMvcAutoConfiguration.class,
            JacksonAutoConfiguration.class,
            HttpMessageConvertersAutoConfiguration.class,
            TaskExecutionAutoConfiguration.class,
            TaskSchedulingAutoConfiguration.class
    })
    static class ProbeConfig {
    }

    @RestController
    static class ProbeController {
        @GetMapping("/__vt-probe")
        Map<String, Object> probe() {
            Thread current = Thread.currentThread();
            return Map.of(
                    "virtual", current.isVirtual(),
                    "name", current.getName()
            );
        }
    }
}
