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
     * @param clips 有序镜头片段；transition 为进入该片段的转场（首段忽略），
     *              durationSeconds 非正表示未指定（由实现探测/取默认值）
     */
    Path compile(List<CompileClip> clips, Path workDir) throws Exception;

    record CompileClip(Path input, String transition, double durationSeconds) {
    }
}
