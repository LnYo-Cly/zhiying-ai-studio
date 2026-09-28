package io.github.lnyocly.zhiying.infrastructure.library.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.AudioExtractPort;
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
 * ffmpeg 音轨抽取：媒体字节落临时目录后 {@code ffmpeg -i in -vn -ac 1 -ar 16000 -f wav}
 * 出 16kHz mono wav（ASR 供应商通用输入；audio 资产同管线顺带规整格式）。
 * 与 {@code FFmpegVideoCompileAdapter}/{@code FFmpegVideoPosterAdapter} 共用
 * {@code zhiying.film.ffmpeg-path}——同一台机器只有一个 ffmpeg 安装。
 */
@Component
public class FFmpegAudioExtractAdapter implements AudioExtractPort {

    private static final Logger log = LoggerFactory.getLogger(FFmpegAudioExtractAdapter.class);
    private static final String INPUT_NAME = "input";
    private static final String OUTPUT_NAME = "audio.wav";
    /** 契约 transcription-v1：POST 同步执行超时 120s，抽轨是该窗口内的第一段。 */
    private static final long TIMEOUT_SECONDS = 120;

    private final String ffmpegPath;
    /** ponytail: 探测结果缓存到进程生命周期；安装 ffmpeg 后需重启服务。 */
    private volatile Boolean available;

    public FFmpegAudioExtractAdapter(@Value("${zhiying.film.ffmpeg-path:ffmpeg}") String ffmpegPath) {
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
    public byte[] extract(byte[] mediaBytes) throws Exception {
        if (mediaBytes == null || mediaBytes.length == 0) {
            throw new IllegalArgumentException("media bytes required");
        }
        Path workDir = Files.createTempDirectory("audio-extract-");
        try {
            Files.write(workDir.resolve(INPUT_NAME), mediaBytes);
            Path output = workDir.resolve(OUTPUT_NAME);
            RunResult result = run(List.of(
                    ffmpegPath, "-y",
                    "-i", INPUT_NAME,
                    "-vn",
                    "-ac", "1",
                    "-ar", "16000",
                    "-f", "wav",
                    OUTPUT_NAME), workDir);
            if (result.exitCode() != 0 || !Files.isRegularFile(output)) {
                throw new IllegalStateException("ffmpeg audio extraction failed (exit="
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
            log.warn("audio extract: cannot clean temp dir {}: {}", dir, exception.toString());
        }
    }

    private record RunResult(int exitCode, String stdout, String stderr) {
    }
}
