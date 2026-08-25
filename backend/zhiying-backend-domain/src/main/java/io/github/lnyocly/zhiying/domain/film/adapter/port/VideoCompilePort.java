package io.github.lnyocly.zhiying.domain.film.adapter.port;

import java.nio.file.Path;
import java.util.List;

/**
 * 镜头视频合成引擎端口。实现负责把统一规格化后的片段按转场要求拼成一条 mp4。
 */
public interface VideoCompilePort {

    /** ffmpeg 是否可用（结果缓存；不可用时任务应直接 failed，HTTP 不抛错）。 */
    boolean ffmpegAvailable();

    /**
     * 在 workDir 内把 clips 按序合成 compile_out.mp4，返回产物路径。
     *
     * @param clips   有序镜头片段；transition 为进入该片段的转场（首段忽略），
     *                durationSeconds 非正表示未指定（由实现探测/取默认值），
     *                audio 为该镜配音文件（可空 = 无配音）
     * @param options 成片级选项（画幅、BGM；见 {@link CompileOptions}）
     */
    Path compile(List<CompileClip> clips, Path workDir, CompileOptions options) throws Exception;

    record CompileClip(Path input, String transition, double durationSeconds, Path audio) {
    }

    /** aspectRatio 缺省 16:9；bgm 为成片背景音乐文件（可空 = 不混 BGM）。 */
    record CompileOptions(String aspectRatio, Path bgm) {

        public static CompileOptions defaults() {
            return new CompileOptions("16:9", null);
        }
    }
}
