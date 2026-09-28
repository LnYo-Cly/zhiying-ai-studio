package io.github.lnyocly.zhiying.infrastructure.library.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.VideoPosterPort;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

/**
 * ffmpeg 命令行首帧提取：视频落临时目录后 {@code ffmpeg -i in -frames:v 1} 出 JPEG。
 * 与 {@code FFmpegVideoCompileAdapter} 共用 {@code zhiying.film.ffmpeg-path}——同一台
 * 机器只有一个 ffmpeg 安装，拆出第二个配置键只是制造漂移面。
 */
@Component
public class FFmpegVideoPosterAdapter implements VideoPosterPort {

    private static final Logger log = LoggerFactory.getLogger(FFmpegVideoPosterAdapter.class);
    private static final String INPUT_NAME = "input";
    private static final String OUTPUT_NAME = "poster.jpg";
    private static final long TIMEOUT_SECONDS = 60;

    private final String ffmpegPath;
    /** ponytail: 探测结果缓存到进程生命周期；安装 ffmpeg 后需重启服务。 */
    private volatile Boolean available;

    public FFmpegVideoPosterAdapter(@Value("${zhiying.film.ffmpeg-path:ffmpeg}") String ffmpegPath) {
        this.ffmpegPath = ffmpegPath;
    }

    @Override
    public boolean available() {
        Boolean cached = available;
        if (cached != null) {
            return cached;
        }
        boolean ok;
        try {
            ok = run(List.of(ffmpegPath, "-version"), null).exitCode() == 0;
        } catch (Exception e) {
            ok = false;
        }
        available = ok;
        return ok;
    }

    @Override
    public byte[] extractFirstFrame(byte[] videoBytes) throws Exception {
        if (videoBytes == null || videoBytes.length == 0) {
            throw new IllegalArgumentException("video bytes required");
        }
        Path workDir = Files.createTempDirectory("video-poster-");
        try {
            Path input = workDir.resolve(INPUT_NAME);
            Files.write(input, videoBytes);
            Path output = workDir.resolve(OUTPUT_NAME);
            RunResult result = run(List.of(
                    ffmpegPath, "-y",
                    "-i", INPUT_NAME,
                    "-frames:v", "1",
                    "-q:v", "3",
                    OUTPUT_NAME), workDir);
            if (result.exitCode() != 0 || !Files.isRegularFile(output)) {
                throw new IllegalStateException("ffmpeg poster extraction failed (exit="
                        + result.exitCode() + "): " + tail(result.stderr()));
            }
            return Files.readAllBytes(output);
        } finally {
            deleteRecursively(workDir);
        }
    }

    private RunResult run(List<String> command, Path workDir) throws Exception {
        ProcessBuilder builder = new ProcessBuilder(command);
        if (workDir != null) {
            builder.directory(workDir.toFile());
        }
        Process process = builder.start();
        // stdout 与 stderr 都可能写满管道缓冲，两条流都后台读后再 waitFor。
        CompletableFuture<String> stdout = CompletableFuture.supplyAsync(
                () -> readFully(process.getInputStream()));
        CompletableFuture<String> stderr = CompletableFuture.supplyAsync(
                () -> readFully(process.getErrorStream()));
        if (!process.waitFor(TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
            process.destroyForcibly();
            throw new IllegalStateException("ffmpeg timed out after " + TIMEOUT_SECONDS + " seconds");
        }
        return new RunResult(process.exitValue(), stdout.get(), stderr.get());
    }

    private static String readFully(InputStream stream) {
        try (stream) {
            return new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "";
        }
    }

    /** stderr 末段截断：失败原因（Invalid data / codec 不支持）通常在最后几行。 */
    private static String tail(String stderr) {
        if (stderr == null) {
            return "";
        }
        String trimmed = stderr.trim();
        return trimmed.length() <= 300 ? trimmed : trimmed.substring(trimmed.length() - 300);
    }

    private static void deleteRecursively(Path dir) {
        if (dir == null || !Files.exists(dir)) {
            return;
        }
        try (Stream<Path> stream = Files.walk(dir)) {
            stream.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException ignored) {
                }
            });
        } catch (IOException exception) {
            log.warn("video poster: cannot clean temp dir {}: {}", dir, exception.toString());
        }
    }

    private record RunResult(int exitCode, String stdout, String stderr) {
    }
}
