package io.github.lnyocly.zhiying.infrastructure.film.adapter.port;

import io.github.lnyocly.zhiying.domain.film.adapter.port.VideoCompilePort;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * ffmpeg 命令行合成引擎。流程：逐段规格化（按画幅 scale/pad、30fps，缺音轨补 anullsrc，
 * 带配音则 amix 并轨），纯 cut 用 concat demuxer 流拷贝；出现 dissolve 时整链改用
 * filter_complex xfade/acrossfade（0.5s）。有 BGM 时拼接产物先落 joined.mp4，再全片
 * amix 出最终成片。时长未指定的段落用 {@code ffmpeg -i} 探测 stderr 的 Duration 行
 * 兜底（ffmpeg 无输出时退出码非 0，探测只看输出不退出码）。
 */
@Component
public class FFmpegVideoCompileAdapter implements VideoCompilePort {

    private static final String OUTPUT_NAME = "compile_out.mp4";
    private static final String JOINED_NAME = "joined.mp4";
    private static final String AUDIO_FORMAT = "aformat=sample_rates=48000:channel_layouts=stereo";
    private static final double XFADE_SECONDS = 0.5;
    private static final double DEFAULT_DURATION_SECONDS = 5.0;
    private static final long TIMEOUT_MINUTES = 10;
    private static final Pattern DURATION_LINE =
            Pattern.compile("Duration:\\s*(\\d+):(\\d+):(\\d+(?:\\.\\d+)?)");

    private final String ffmpegPath;
    /** ponytail: 探测结果缓存到进程生命周期；安装 ffmpeg 后需重启服务。 */
    private volatile Boolean available;

    public FFmpegVideoCompileAdapter(@Value("${zhiying.film.ffmpeg-path:ffmpeg}") String ffmpegPath) {
        this.ffmpegPath = ffmpegPath;
    }

    @Override
    public boolean ffmpegAvailable() {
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
    public Path compile(List<CompileClip> clips, Path workDir, CompileOptions options) throws Exception {
        if (clips == null || clips.isEmpty()) {
            throw new IllegalArgumentException("no clips to compile");
        }
        CompileOptions opts = options == null ? CompileOptions.defaults() : options;
        int[] size = sizeFor(opts.aspectRatio());

        List<ClipMeta> metas = new ArrayList<>();
        for (CompileClip clip : clips) {
            Probe probe = probe(clip.input());
            metas.add(new ClipMeta(
                    clip.input(),
                    clip.transition(),
                    probe.hasAudio,
                    clip.durationSeconds() > 0 ? clip.durationSeconds() : probe.durationOr(DEFAULT_DURATION_SECONDS),
                    clip.audio()));
        }

        for (int i = 0; i < metas.size(); i++) {
            Path target = workDir.resolve("seg" + i + ".mp4");
            run(normalizeCommand(metas.get(i), target, size[0], size[1]), metas.get(i).input().getParent());
        }

        String joinedName = opts.bgm() == null ? OUTPUT_NAME : JOINED_NAME;
        boolean hasDissolve = metas.stream().skip(1).anyMatch(meta -> "dissolve".equals(meta.transition()));
        if (hasDissolve) {
            run(xfadeCommand(metas, joinedName), workDir);
        } else {
            writeConcatList(workDir, metas.size());
            run(concatCommand(joinedName), workDir);
        }
        if (opts.bgm() != null) {
            run(bgmCommand(opts.bgm()), workDir);
        }

        Path output = workDir.resolve(OUTPUT_NAME);
        if (!Files.exists(output)) {
            throw new IllegalStateException("ffmpeg did not produce " + OUTPUT_NAME);
        }
        return output;
    }

    /** 画幅 → 规格化目标尺寸；空/未知按 16:9。 */
    static int[] sizeFor(String aspectRatio) {
        return switch (aspectRatio == null ? "16:9" : aspectRatio) {
            case "9:16" -> new int[]{1080, 1920};
            case "1:1" -> new int[]{1080, 1080};
            case "4:3" -> new int[]{1440, 1080};
            case "3:4" -> new int[]{1080, 1440};
            default -> new int[]{1920, 1080};
        };
    }

    static String normalizeVf(int width, int height) {
        return "scale=" + width + ":" + height + ":force_original_aspect_ratio=decrease,"
                + "pad=" + width + ":" + height + ":(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30";
    }

    /**
     * 单段规格化：scale/pad 到目标画幅、30fps；缺音轨补 anullsrc。
     * 带配音时配音与视频原声 amix（配音全量、原声 0.35）；无原声则配音 apad 对齐视频长。
     * 混轨走 filter_complex（音频图），视频仍走 -vf 简单链，两者作用流不同可共存。
     */
    List<String> normalizeCommand(ClipMeta meta, Path target, int width, int height) {
        List<String> command = new ArrayList<>(List.of(ffmpegPath, "-y", "-i", meta.input().toString()));
        String mixFilter = null;
        if (meta.audio() != null) {
            command.addAll(List.of("-i", meta.audio().toString()));
            mixFilter = meta.hasAudio()
                    ? "[0:a]" + AUDIO_FORMAT + "[a0];[1:a]" + AUDIO_FORMAT + "[a1];"
                            + "[a0][a1]amix=inputs=2:duration=first:weights='0.35 1':normalize=0[mix]"
                    : "[1:a]" + AUDIO_FORMAT + ",apad[mix]";
        } else if (!meta.hasAudio()) {
            command.addAll(List.of("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000"));
        }

        command.addAll(List.of("-map", "0:v:0"));
        if (mixFilter != null) {
            command.addAll(List.of("-filter_complex", mixFilter, "-map", "[mix]"));
            if (!meta.hasAudio()) {
                command.add("-shortest"); // apad 无限长，按视频流截断
            }
        } else if (meta.hasAudio()) {
            command.addAll(List.of("-map", "0:a:0"));
        } else {
            command.addAll(List.of("-map", "1:a:0", "-shortest"));
        }
        command.addAll(List.of(
                "-vf", normalizeVf(width, height),
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-ar", "48000", "-ac", "2"));
        if (meta.durationSeconds() > 0) {
            command.addAll(List.of("-t", num(meta.durationSeconds())));
        }
        command.add(target.toString());
        return command;
    }

    /** 全片 BGM 混音：joined.mp4 + 循环 BGM amix（主声全量、BGM 0.45），视频流拷贝。 */
    List<String> bgmCommand(Path bgm) {
        return List.of(ffmpegPath, "-y",
                "-i", JOINED_NAME,
                "-stream_loop", "-1", "-i", bgm.toString(),
                "-filter_complex",
                "[0:a]" + AUDIO_FORMAT + "[m];[1:a]" + AUDIO_FORMAT + "[b];"
                        + "[m][b]amix=inputs=2:duration=first:weights='1 0.45':normalize=0[mix]",
                "-map", "0:v:0", "-map", "[mix]",
                "-c:v", "copy", "-c:a", "aac", "-ar", "48000", "-ac", "2",
                OUTPUT_NAME);
    }

    private void writeConcatList(Path workDir, int count) throws IOException {
        try (OutputStream out = Files.newOutputStream(workDir.resolve("list.txt"))) {
            for (int i = 0; i < count; i++) {
                out.write(("file 'seg" + i + ".mp4'\n").getBytes(StandardCharsets.UTF_8));
            }
        }
    }

    List<String> concatCommand(String output) {
        return List.of(ffmpegPath, "-y", "-f", "concat", "-safe", "0",
                "-i", "list.txt", "-c", "copy", output);
    }

    List<String> xfadeCommand(List<ClipMeta> metas, String output) {
        List<String> command = new ArrayList<>(List.of(ffmpegPath, "-y"));
        for (int i = 0; i < metas.size(); i++) {
            command.addAll(List.of("-i", "seg" + i + ".mp4"));
        }
        String lastVideo = "[v" + (metas.size() - 1) + "]";
        String lastAudio = "[a" + (metas.size() - 1) + "]";
        command.addAll(List.of(
                "-filter_complex", xfadeFilter(metas),
                "-map", lastVideo, "-map", lastAudio,
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-ar", "48000", "-ac", "2",
                output));
        return command;
    }

    /**
     * xfade 链：offset = 已累计时长 - 0.5；dissolve 段吸收 0.5s 交叉，cut 段直接 concat。
     * 视频走 xfade/concat，音频镜像走 acrossfade/concat（段落规格化后参数一致）。
     */
    static String xfadeFilter(List<ClipMeta> metas) {
        StringBuilder video = new StringBuilder();
        StringBuilder audio = new StringBuilder();
        String prevVideo = "[0:v]";
        String prevAudio = "[0:a]";
        double accumulated = metas.get(0).durationSeconds();
        for (int i = 1; i < metas.size(); i++) {
            ClipMeta meta = metas.get(i);
            String videoLabel = "[v" + i + "]";
            String audioLabel = "[a" + i + "]";
            boolean dissolve = "dissolve".equals(meta.transition());
            if (dissolve) {
                double offset = accumulated - XFADE_SECONDS;
                video.append(prevVideo).append("[").append(i).append(":v]")
                        .append("xfade=transition=fade:duration=").append(num(XFADE_SECONDS))
                        .append(":offset=").append(num(offset)).append(videoLabel).append(";");
                audio.append(prevAudio).append("[").append(i).append(":a]")
                        .append("acrossfade=d=").append(num(XFADE_SECONDS)).append(audioLabel).append(";");
                accumulated = accumulated + meta.durationSeconds() - XFADE_SECONDS;
            } else {
                video.append(prevVideo).append("[").append(i).append(":v]")
                        .append("concat=n=2:v=1:a=0").append(videoLabel).append(";");
                audio.append(prevAudio).append("[").append(i).append(":a]")
                        .append("concat=n=2:v=0:a=1").append(audioLabel).append(";");
                accumulated += meta.durationSeconds();
            }
            prevVideo = videoLabel;
            prevAudio = audioLabel;
        }
        return video.append(audio).toString();
    }

    /** {@code ffmpeg -i clip}：无输出时退出码非 0，但 stderr 仍带流信息，只解析不判退出码。 */
    private Probe probe(Path input) throws Exception {
        RunResult result = run(List.of(ffmpegPath, "-i", input.toString()), null);
        boolean hasAudio = result.stderr().contains("Audio:");
        Matcher matcher = DURATION_LINE.matcher(result.stderr());
        double duration = -1;
        if (matcher.find()) {
            duration = Integer.parseInt(matcher.group(1)) * 3600
                    + Integer.parseInt(matcher.group(2)) * 60
                    + Double.parseDouble(matcher.group(3));
        }
        return new Probe(hasAudio, duration);
    }

    private RunResult run(List<String> command, Path workDir) throws Exception {
        ProcessBuilder builder = new ProcessBuilder(command);
        if (workDir != null) {
            builder.directory(workDir.toFile());
        }
        Process process = builder.start();
        // stdout 与 stderr 都可能写满管道缓冲，stdout 放到后台线程读，主线程读 stderr 后再 waitFor。
        CompletableFuture<String> stdout = CompletableFuture.supplyAsync(
                () -> readFully(process.getInputStream()));
        String stderr = readFully(process.getErrorStream());
        if (!process.waitFor(TIMEOUT_MINUTES, java.util.concurrent.TimeUnit.MINUTES)) {
            process.destroyForcibly();
            throw new IllegalStateException("ffmpeg timed out after " + TIMEOUT_MINUTES + " minutes");
        }
        return new RunResult(process.exitValue(), stdout.get(), stderr);
    }

    private static String readFully(java.io.InputStream stream) {
        try (stream) {
            return new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "";
        }
    }

    /** 4.5 -> "4.5"，9.0 -> "9"；最多保留两位小数。 */
    static String num(double value) {
        double rounded = Math.round(value * 100) / 100.0;
        return rounded == Math.rint(rounded)
                ? String.valueOf((long) rounded)
                : String.valueOf(rounded);
    }

    record ClipMeta(Path input, String transition, boolean hasAudio, double durationSeconds, Path audio) {
    }

    private record Probe(boolean hasAudio, double duration) {
        double durationOr(double fallback) {
            return duration > 0 ? duration : fallback;
        }
    }

    private record RunResult(int exitCode, String stdout, String stderr) {
    }
}
