package io.github.lnyocly.zhiying.infrastructure.media;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.time.Duration;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FfmpegProcessRunnerTest {

    @TempDir
    Path tempDir;

    @Test
    void capturesStdoutAndStderrWithoutBlockingCommonPool() throws Exception {
        List<String> command = isWindows()
                ? List.of("cmd", "/c", "echo hello-out & echo hello-err 1>&2")
                : List.of("sh", "-c", "echo hello-out; echo hello-err >&2");

        FfmpegProcessRunner.RunResult result =
                FfmpegProcessRunner.run(command, tempDir, Duration.ofSeconds(5));

        assertEquals(0, result.exitCode());
        assertTrue(result.stdout().contains("hello-out"));
        assertTrue(result.stderr().contains("hello-err"));
    }

    @Test
    void enforcesTimeoutEvenWhenSubprocessKeepsStderrOpen() {
        List<String> command = isWindows()
                ? List.of("cmd", "/c", "echo pending 1>&2 & ping -n 10 127.0.0.1 >nul")
                : List.of("sh", "-c", "echo pending >&2; sleep 10");

        long startNanos = System.nanoTime();
        IllegalStateException timeout = assertThrows(IllegalStateException.class,
                () -> FfmpegProcessRunner.run(command, tempDir, Duration.ofMillis(300)));
        long elapsedMillis = Duration.ofNanos(System.nanoTime() - startNanos).toMillis();

        assertTrue(timeout.getMessage().contains("timed out"), timeout.getMessage());
        assertTrue(elapsedMillis < 4_000, "timeout should abort promptly, elapsed=" + elapsedMillis + "ms");
    }

    private static boolean isWindows() {
        return System.getProperty("os.name", "").toLowerCase().contains("win");
    }
}
