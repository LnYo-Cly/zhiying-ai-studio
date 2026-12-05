package io.github.lnyocly.zhiying.infrastructure.film.adapter.port;

import io.github.lnyocly.zhiying.domain.film.adapter.port.VideoCompilePort;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Duration;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FFmpegVideoCompileAdapterTest {

    @TempDir
    Path tempDir;

    @Test
    void missingBinaryReportsUnavailable() {
        FFmpegVideoCompileAdapter adapter =
                new FFmpegVideoCompileAdapter(tempDir.resolve("no-such-ffmpeg").toString());
        assertFalse(adapter.ffmpegAvailable());
    }

    @Test
    void fakeBinaryReportsAvailableAndCompilesCutOnly() throws Exception {
        Path ffmpeg = fakeFfmpeg(tempDir);
        FFmpegVideoCompileAdapter adapter = new FFmpegVideoCompileAdapter(ffmpeg.toString());
        assertTrue(adapter.ffmpegAvailable());

        Path workDir = Files.createTempDirectory("film-adapter-");
        List<VideoCompilePort.CompileClip> clips = List.of(
                new VideoCompilePort.CompileClip(workDir.resolve("in0.mp4"), "cut", 3, null),
                new VideoCompilePort.CompileClip(workDir.resolve("in1.mp4"), "cut", 4, null));
        writeDummy(workDir, "in0.mp4", "in1.mp4");

        Path output = adapter.compile(clips, workDir, VideoCompilePort.CompileOptions.defaults());
        assertEquals(workDir.resolve("compile_out.mp4"), output);
        assertTrue(Files.exists(output));
    }

    @Test
    void reusedClipPathIsProbedOnlyOnce() throws Exception {
        Path probeLog = tempDir.resolve("probes.log");
        Path ffmpeg = countingFakeFfmpeg(tempDir, probeLog);
        FFmpegVideoCompileAdapter adapter = new FFmpegVideoCompileAdapter(ffmpeg.toString());

        Path workDir = Files.createTempDirectory("film-probe-dedup-");
        Path shared = workDir.resolve("in0.mp4");
        writeDummy(workDir, "in0.mp4");
        List<VideoCompilePort.CompileClip> clips = List.of(
                new VideoCompilePort.CompileClip(shared, "cut", 3, null),
                new VideoCompilePort.CompileClip(shared, "cut", 4, null),
                new VideoCompilePort.CompileClip(shared, "cut", 2, null));

        Path output = adapter.compile(clips, workDir, VideoCompilePort.CompileOptions.defaults());
        assertTrue(Files.exists(output));
        List<String> logged = Files.readAllLines(probeLog);
        assertEquals(1, logged.size(), "shared input path should only be probed once, got: " + logged);
    }

    @Test
    void hangingCompileSubprocessTimesOutInsteadOfBlockingOnStderr() throws Exception {
        Path hanging = hangingFfmpeg(tempDir);
        FFmpegVideoCompileAdapter adapter = new FFmpegVideoCompileAdapter(hanging.toString(), Duration.ofMillis(300));
        Path workDir = Files.createTempDirectory("film-timeout-");
        writeDummy(workDir, "in0.mp4");
        List<VideoCompilePort.CompileClip> clips = List.of(
                new VideoCompilePort.CompileClip(workDir.resolve("in0.mp4"), "cut", 3, null));

        IllegalStateException timeout = assertThrows(IllegalStateException.class,
                () -> adapter.compile(clips, workDir, VideoCompilePort.CompileOptions.defaults()));
        assertTrue(timeout.getMessage().contains("timed out"), timeout.getMessage());
    }

    @Test
    void portraitRatioAndDubbingShapeNormalizeCommand() {
        Path input = Path.of("in0.mp4");
        Path dub = Path.of("dub0.mp3");
        FFmpegVideoCompileAdapter adapter = new FFmpegVideoCompileAdapter("ffmpeg");

        // 竖屏 + 有原声 + 配音：双输入 amix（配音全量、原声 0.35）
        List<String> mixed = adapter.normalizeCommand(
                new FFmpegVideoCompileAdapter.ClipMeta(input, "cut", true, 5, dub),
                Path.of("seg0.mp4"), 1080, 1920);
        String mixedLine = String.join(" ", mixed);
        assertTrue(mixed.containsAll(List.of("-i", input.toString(), "-i", dub.toString())));
        assertTrue(mixedLine.contains("scale=1080:1920:force_original_aspect_ratio=decrease"));
        assertTrue(mixedLine.contains("pad=1080:1920:(ow-iw)/2:(oh-ih)/2"));
        assertTrue(mixedLine.contains("[a0][a1]amix=inputs=2:duration=first:weights='0.35 1':normalize=0[mix]"));
        assertTrue(mixed.containsAll(List.of("-map", "0:v:0", "[mix]")));
        assertTrue(mixed.contains("-vf"));

        // 无原声 + 配音：配音 apad 对齐视频长，无 amix
        List<String> dubOnly = adapter.normalizeCommand(
                new FFmpegVideoCompileAdapter.ClipMeta(input, "cut", false, 5, dub),
                Path.of("seg0.mp4"), 1080, 1920);
        assertTrue(String.join(" ", dubOnly).contains("[1:a]aformat=sample_rates=48000:channel_layouts=stereo,apad[mix]"));
        assertTrue(dubOnly.contains("-shortest"));

        // 无配音无原声：anullsrc 补静音轨（回归）
        List<String> silent = adapter.normalizeCommand(
                new FFmpegVideoCompileAdapter.ClipMeta(input, "cut", false, 5, null),
                Path.of("seg0.mp4"), 1920, 1080);
        assertTrue(silent.containsAll(List.of("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000")));
        assertTrue(silent.containsAll(List.of("-map", "1:a:0", "-shortest")));
        assertTrue(String.join(" ", silent).contains("scale=1920:1080:force_original_aspect_ratio=decrease"));
    }

    @Test
    void aspectRatioMapsToTargetSize() {
        assertArrayEquals(new int[]{1920, 1080}, FFmpegVideoCompileAdapter.sizeFor(null));
        assertArrayEquals(new int[]{1920, 1080}, FFmpegVideoCompileAdapter.sizeFor("16:9"));
        assertArrayEquals(new int[]{1080, 1920}, FFmpegVideoCompileAdapter.sizeFor("9:16"));
        assertArrayEquals(new int[]{1080, 1080}, FFmpegVideoCompileAdapter.sizeFor("1:1"));
        assertArrayEquals(new int[]{1440, 1080}, FFmpegVideoCompileAdapter.sizeFor("4:3"));
        assertArrayEquals(new int[]{1080, 1440}, FFmpegVideoCompileAdapter.sizeFor("3:4"));
        // 未知值回落横屏
        assertArrayEquals(new int[]{1920, 1080}, FFmpegVideoCompileAdapter.sizeFor("21:9"));
    }

    @Test
    void bgmCommandLoopsBgmAndMixesWholeFilm() {
        Path bgm = Path.of("bgm");
        List<String> command = new FFmpegVideoCompileAdapter("ffmpeg").bgmCommand(bgm);
        assertTrue(command.containsAll(List.of("-i", "joined.mp4")));
        assertTrue(command.containsAll(List.of("-stream_loop", "-1", "-i", bgm.toString())));
        assertTrue(String.join(" ", command).contains("[m][b]amix=inputs=2:duration=first:weights='1 0.45':normalize=0[mix]"));
        assertTrue(command.containsAll(List.of("-map", "0:v:0", "[mix]")));
        assertTrue(command.contains("-c:v"));
        assertEquals("copy", command.get(command.indexOf("-c:v") + 1));
        assertEquals("compile_out.mp4", command.get(command.size() - 1));
    }

    @Test
    void dissolveFilterChainCarriesCorrectOffsets() {
        List<FFmpegVideoCompileAdapter.ClipMeta> metas = List.of(
                new FFmpegVideoCompileAdapter.ClipMeta(null, "cut", true, 5, null),
                new FFmpegVideoCompileAdapter.ClipMeta(null, "dissolve", true, 5, null),
                new FFmpegVideoCompileAdapter.ClipMeta(null, "dissolve", true, 5, null));
        String filter = FFmpegVideoCompileAdapter.xfadeFilter(metas);
        assertTrue(filter.contains("[0:v][1:v]xfade=transition=fade:duration=0.5:offset=4.5[v1]"));
        assertTrue(filter.contains("[v1][2:v]xfade=transition=fade:duration=0.5:offset=9[v2]"));
        assertTrue(filter.contains("[0:a][1:a]acrossfade=d=0.5[a1]"));
        assertTrue(filter.contains("[a1][2:a]acrossfade=d=0.5[a2]"));
    }

    @Test
    void mixedCutThenDissolveAccumulatesDuration() {
        List<FFmpegVideoCompileAdapter.ClipMeta> metas = List.of(
                new FFmpegVideoCompileAdapter.ClipMeta(null, null, false, 5, null),
                new FFmpegVideoCompileAdapter.ClipMeta(null, "cut", true, 4, null),
                new FFmpegVideoCompileAdapter.ClipMeta(null, "dissolve", true, 6, null));
        String filter = FFmpegVideoCompileAdapter.xfadeFilter(metas);
        assertTrue(filter.contains("[0:v][1:v]concat=n=2:v=1:a=0[v1]"));
        // cut 段不吸收交叉时长：5 + 4 - 0.5 = 8.5
        assertTrue(filter.contains("xfade=transition=fade:duration=0.5:offset=8.5[v2]"));
    }

    @Test
    void xfadeCommandMapsFinalLabelsAndOutput() {
        List<FFmpegVideoCompileAdapter.ClipMeta> metas = List.of(
                new FFmpegVideoCompileAdapter.ClipMeta(null, "cut", true, 5, null),
                new FFmpegVideoCompileAdapter.ClipMeta(null, "dissolve", true, 5, null));
        List<String> command = new FFmpegVideoCompileAdapter("ffmpeg").xfadeCommand(metas, "compile_out.mp4");
        assertEquals("ffmpeg", command.get(0));
        assertTrue(command.containsAll(List.of("-i", "seg0.mp4")));
        assertTrue(command.containsAll(List.of("-filter_complex", "-map", "[v1]", "[a1]")));
        assertEquals("compile_out.mp4", command.get(command.size() - 1));
    }

    @Test
    void concatCommandStreamCopies() {
        List<String> command = new FFmpegVideoCompileAdapter("ffmpeg").concatCommand("joined.mp4");
        assertTrue(command.containsAll(List.of("-f", "concat", "-safe", "0", "-c", "copy")));
        assertEquals("joined.mp4", command.get(command.size() - 1));
    }

    @Test
    void numberFormattingTrimsZeros() {
        assertEquals("4.5", FFmpegVideoCompileAdapter.num(4.5));
        assertEquals("9", FFmpegVideoCompileAdapter.num(9.0));
        assertEquals("8.5", FFmpegVideoCompileAdapter.num(8.499999));
    }

    /** 生成假 ffmpeg：任意参数退出 0，stderr 打一行 Duration 供探测解析；非探测调用产出空 compile_out.mp4。 */
    private static Path fakeFfmpeg(Path dir) throws IOException {
        String fake = System.getProperty("os.name", "").toLowerCase().contains("win")
                ? dir.resolve("ffmpeg.bat").toString()
                : dir.resolve("ffmpeg.sh").toString();
        if (fake.endsWith(".bat")) {
            String script = String.join("\r\n",
                    "@echo off",
                    "echo ffmpeg version fake",
                    "echo Duration: 0:00:05.00 1>&2",
                    "if \"%~2\"==\"\" goto done",
                    "if \"%~2\"==\"-i\" goto done",
                    "type nul > compile_out.mp4",
                    ":done",
                    "exit /b 0");
            Files.writeString(Path.of(fake), script);
        } else {
            Path script = Path.of(fake);
            Files.writeString(script, String.join("\n",
                    "#!/bin/sh",
                    "echo \"ffmpeg version fake\"",
                    "echo \"Duration: 0:00:05.00\" 1>&2",
                    "if [ \"$2\" != \"-i\" ] && [ -n \"$2\" ]; then : > compile_out.mp4; fi",
                    "exit 0"));
            Files.setPosixFilePermissions(script, PosixFilePermissions.fromString("rwxr-xr-x"));
        }
        return Path.of(fake);
    }

    private static Path countingFakeFfmpeg(Path dir, Path probeLog) throws IOException {
        if (System.getProperty("os.name", "").toLowerCase().contains("win")) {
            Path bat = dir.resolve("ffmpeg-count.bat");
            Files.writeString(bat, String.join("\r\n",
                    "@echo off",
                    "echo Duration: 0:00:05.00 1>&2",
                    "if \"%~1\"==\"-i\" (",
                    "  echo probe>>\"" + probeLog + "\"",
                    "  exit /b 0",
                    ")",
                    "if \"%~2\"==\"\" exit /b 0",
                    "type nul > compile_out.mp4",
                    "exit /b 0"));
            return bat;
        }
        Path script = dir.resolve("ffmpeg-count.sh");
        Files.writeString(script, String.join("\n",
                "#!/bin/sh",
                "echo \"Duration: 0:00:05.00\" 1>&2",
                "if [ \"$1\" = \"-i\" ]; then echo probe >> \"" + probeLog + "\"; exit 0; fi",
                "if [ -n \"$2\" ]; then : > compile_out.mp4; fi",
                "exit 0"));
        Files.setPosixFilePermissions(script, PosixFilePermissions.fromString("rwxr-xr-x"));
        return script;
    }

    private static Path hangingFfmpeg(Path dir) throws IOException {
        if (System.getProperty("os.name", "").toLowerCase().contains("win")) {
            Path bat = dir.resolve("ffmpeg-hang.bat");
            Files.writeString(bat, String.join("\r\n",
                    "@echo off",
                    "echo hanging on stderr 1>&2",
                    "ping -n 10 127.0.0.1 >nul",
                    "exit /b 0"));
            return bat;
        }
        Path script = dir.resolve("ffmpeg-hang.sh");
        Files.writeString(script, String.join("\n",
                "#!/bin/sh",
                "echo \"hanging on stderr\" >&2",
                "sleep 10",
                "exit 0"));
        Files.setPosixFilePermissions(script, PosixFilePermissions.fromString("rwxr-xr-x"));
        return script;
    }

    private static void writeDummy(Path dir, String... names) throws IOException {
        for (String name : names) {
            Files.write(dir.resolve(name), new byte[]{'f'});
        }
    }
}
