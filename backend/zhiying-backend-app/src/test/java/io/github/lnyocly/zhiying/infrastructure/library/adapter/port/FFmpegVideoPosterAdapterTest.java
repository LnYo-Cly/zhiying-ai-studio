package io.github.lnyocly.zhiying.infrastructure.library.adapter.port;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FFmpegVideoPosterAdapterTest {

    @TempDir
    Path tempDir;

    @Test
    void missingBinaryReportsUnavailable() {
        FFmpegVideoPosterAdapter adapter =
                new FFmpegVideoPosterAdapter(tempDir.resolve("no-such-ffmpeg").toString());
        assertFalse(adapter.available());
    }

    @Test
    void fakeBinaryReportsAvailableAndProducesJpeg() throws Exception {
        Path ffmpeg = fakeFfmpeg(tempDir);
        FFmpegVideoPosterAdapter adapter = new FFmpegVideoPosterAdapter(ffmpeg.toString());
        assertTrue(adapter.available());

        byte[] frame = adapter.extractFirstFrame(new byte[]{1, 2, 3});
        assertArrayEquals(new byte[]{0x4A, 0x46}, frame);
    }

    @Test
    void failingBinaryRaises() throws Exception {
        Path ffmpeg = failingFfmpeg(tempDir);
        FFmpegVideoPosterAdapter adapter = new FFmpegVideoPosterAdapter(ffmpeg.toString());
        assertTrue(adapter.available());
        assertThrows(Exception.class, () -> adapter.extractFirstFrame(new byte[]{1}));
    }

    @Test
    void emptyInputRejected() {
        FFmpegVideoPosterAdapter adapter = new FFmpegVideoPosterAdapter("ffmpeg");
        assertThrows(IllegalArgumentException.class, () -> adapter.extractFirstFrame(new byte[0]));
    }

    /** 假 ffmpeg：任意参数退出 0；非探测调用在工作目录产出两字节 poster.jpg。 */
    private static Path fakeFfmpeg(Path dir) throws IOException {
        if (System.getProperty("os.name", "").toLowerCase().contains("win")) {
            Path bat = dir.resolve("ffmpeg.bat");
            Files.writeString(bat, String.join("\r\n",
                    "@echo off",
                    "echo ffmpeg version fake",
                    "if \"%~1\"==\"-version\" exit /b 0",
                    "<nul set /p=\"JF\" > poster.jpg",
                    "exit /b 0"));
            return bat;
        }
        Path script = dir.resolve("ffmpeg.sh");
        Files.writeString(script, String.join("\n",
                "#!/bin/sh",
                "echo \"ffmpeg version fake\"",
                "if [ \"$1\" = \"-version\" ]; then exit 0; fi",
                "printf 'JF' > poster.jpg",
                "exit 0"));
        Files.setPosixFilePermissions(script, PosixFilePermissions.fromString("rwxr-xr-x"));
        return script;
    }

    /** 假 ffmpeg：探测可用但抽帧退出 3 且不产文件。 */
    private static Path failingFfmpeg(Path dir) throws IOException {
        if (System.getProperty("os.name", "").toLowerCase().contains("win")) {
            Path bat = dir.resolve("ffmpeg.bat");
            Files.writeString(bat, String.join("\r\n",
                    "@echo off",
                    "echo ffmpeg version fake",
                    "if \"%~1\"==\"-version\" exit /b 0",
                    "echo decode error 1>&2",
                    "exit /b 3"));
            return bat;
        }
        Path script = dir.resolve("ffmpeg.sh");
        Files.writeString(script, String.join("\n",
                "#!/bin/sh",
                "echo \"ffmpeg version fake\"",
                "if [ \"$1\" = \"-version\" ]; then exit 0; fi",
                "echo \"decode error\" 1>&2",
                "exit 3"));
        Files.setPosixFilePermissions(script, PosixFilePermissions.fromString("rwxr-xr-x"));
        return script;
    }
}
