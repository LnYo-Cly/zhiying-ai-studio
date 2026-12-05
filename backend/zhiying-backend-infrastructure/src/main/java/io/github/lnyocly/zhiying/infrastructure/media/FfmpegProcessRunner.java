package io.github.lnyocly.zhiying.infrastructure.media;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/**
 * 统一的 FFmpeg 子进程执行器：使用 JDK 25 虚拟线程并发排空 stdout/stderr 管道，
 * 避免阻塞全局 {@code ForkJoinPool.commonPool()}，并确保超时前不会在调用线程被 stderr 读死锁。
 */
public final class FfmpegProcessRunner {

    private FfmpegProcessRunner() {
    }

    public static RunResult run(List<String> command, Path workDir, Duration timeout) throws Exception {
        ProcessBuilder builder = new ProcessBuilder(command);
        if (workDir != null) {
            builder.directory(workDir.toFile());
        }
        Process process = builder.start();
        try (var drainers = Executors.newThreadPerTaskExecutor(
                Thread.ofVirtual().name("ffmpeg-pipe-", 1).factory())) {
            Future<String> stdout = drainers.submit(() -> readFully(process.getInputStream()));
            Future<String> stderr = drainers.submit(() -> readFully(process.getErrorStream()));
            if (!process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS)) {
                terminateProcessTree(process);
                closeQuietly(process.getInputStream());
                closeQuietly(process.getErrorStream());
                drainers.shutdownNow();
                throw new IllegalStateException("ffmpeg timed out after " + formatTimeout(timeout));
            }
            return new RunResult(process.exitValue(), unwrap(stdout), unwrap(stderr));
        }
    }

    private static void terminateProcessTree(Process process) {
        try {
            process.descendants().forEach(ProcessHandle::destroyForcibly);
        } catch (UnsupportedOperationException ignored) {
        }
        process.destroyForcibly();
        try {
            process.waitFor(2, TimeUnit.SECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        }
    }

    private static String unwrap(Future<String> future) throws Exception {
        try {
            return future.get();
        } catch (ExecutionException e) {
            Throwable cause = e.getCause();
            if (cause instanceof Exception ex) {
                throw ex;
            }
            throw e;
        }
    }

    private static String readFully(InputStream stream) {
        try (stream) {
            return new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "";
        }
    }

    private static void closeQuietly(InputStream stream) {
        try {
            stream.close();
        } catch (IOException ignored) {
        }
    }

    private static String formatTimeout(Duration timeout) {
        long seconds = timeout.toSeconds();
        if (seconds >= 60 && seconds % 60 == 0) {
            return (seconds / 60) + " minutes";
        }
        return seconds > 0 ? seconds + " seconds" : timeout.toMillis() + " ms";
    }

    public record RunResult(int exitCode, String stdout, String stderr) {
    }
}
