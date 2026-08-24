package io.github.lnyocly.zhiying.infrastructure.film.adapter.port;

import io.github.lnyocly.zhiying.domain.film.adapter.port.VideoCompilePort;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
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
                new VideoCompilePort.CompileClip(workDir.resolve("in0.mp4"), "cut", 3),
                new VideoCompilePort.CompileClip(workDir.resolve("in1.mp4"), "cut", 4));
        writeDummy(workDir, "in0.mp4", "in1.mp4");

        Path output = adapter.compile(clips, workDir);
        assertEquals(workDir.resolve("compile_out.mp4"), output);
        assertTrue(Files.exists(output));
    }

    @Test
    void dissolveFilterChainCarriesCorrectOffsets() {
        List<FFmpegVideoCompileAdapter.ClipMeta> metas = List.of(
                new FFmpegVideoCompileAdapter.ClipMeta(null, "cut", true, 5),
                new FFmpegVideoCompileAdapter.ClipMeta(null, "dissolve", true, 5),
                new FFmpegVideoCompileAdapter.ClipMeta(null, "dissolve", true, 5));
        String filter = FFmpegVideoCompileAdapter.xfadeFilter(metas);
        assertTrue(filter.contains("[0:v][1:v]xfade=transition=fade:duration=0.5:offset=4.5[v1]"));
        assertTrue(filter.contains("[v1][2:v]xfade=transition=fade:duration=0.5:offset=9[v2]"));
        assertTrue(filter.contains("[0:a][1:a]acrossfade=d=0.5[a1]"));
        assertTrue(filter.contains("[a1][2:a]acrossfade=d=0.5[a2]"));
    }

    @Test
    void mixedCutThenDissolveAccumulatesDuration() {
        List<FFmpegVideoCompileAdapter.ClipMeta> metas = List.of(
                new FFmpegVideoCompileAdapter.ClipMeta(null, null, false, 5),
                new FFmpegVideoCompileAdapter.ClipMeta(null, "cut", true, 4),
                new FFmpegVideoCompileAdapter.ClipMeta(null, "dissolve", true, 6));
        String filter = FFmpegVideoCompileAdapter.xfadeFilter(metas);
        assertTrue(filter.contains("[0:v][1:v]concat=n=2:v=1:a=0[v1]"));
        // cut 段不吸收交叉时长：5 + 4 - 0.5 = 8.5
        assertTrue(filter.contains("xfade=transition=fade:duration=0.5:offset=8.5[v2]"));
    }

    @Test
    void xfadeCommandMapsFinalLabelsAndOutput() {
        List<FFmpegVideoCompileAdapter.ClipMeta> metas = List.of(
                new FFmpegVideoCompileAdapter.ClipMeta(null, "cut", true, 5),
                new FFmpegVideoCompileAdapter.ClipMeta(null, "dissolve", true, 5));
        List<String> command = new FFmpegVideoCompileAdapter("ffmpeg").xfadeCommand(metas);
        assertEquals("ffmpeg", command.get(0));
        assertTrue(command.containsAll(List.of("-i", "seg0.mp4")));
        assertTrue(command.containsAll(List.of("-filter_complex", "-map", "[v1]", "[a1]")));
        assertEquals("compile_out.mp4", command.get(command.size() - 1));
    }

    @Test
    void concatCommandStreamCopies() {
        List<String> command = new FFmpegVideoCompileAdapter("ffmpeg").concatCommand();
        assertTrue(command.containsAll(List.of("-f", "concat", "-safe", "0", "-c", "copy")));
        assertEquals("compile_out.mp4", command.get(command.size() - 1));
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

    private static void writeDummy(Path dir, String... names) throws IOException {
        for (String name : names) {
            Files.write(dir.resolve(name), new byte[]{'f'});
        }
    }
}
