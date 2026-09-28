package io.github.lnyocly.zhiying.domain.library.adapter.port;

/**
 * 视频海报帧提取端口：从视频内容抽首帧，产出 JPEG 字节。
 * 实现走 ffmpeg 命令行（与 VideoCompilePort 同一安装）；提取不可用时调用方
 * 按缺海报降级，不阻断资产登记。
 */
public interface VideoPosterPort {

    /** ffmpeg 是否可用（结果可缓存；不可用 = 未安装/不可执行）。 */
    boolean available();

    /**
     * 抽取视频首帧为 JPEG 字节。
     *
     * @param videoBytes 完整视频文件内容（生成短片，MB 级）
     * @return JPEG 字节；提取失败抛异常
     */
    byte[] extractFirstFrame(byte[] videoBytes) throws Exception;
}
