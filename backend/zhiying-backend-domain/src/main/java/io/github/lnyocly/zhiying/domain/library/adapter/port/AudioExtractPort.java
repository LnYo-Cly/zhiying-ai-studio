package io.github.lnyocly.zhiying.domain.library.adapter.port;

/**
 * 音轨抽取端口：从视频/音频资产字节中抽出 ASR 供应商可接受的音轨（FFmpeg 实现，
 * 复用 zhiying.film.ffmpeg-path）。
 */
public interface AudioExtractPort {

    boolean available();

    /** 输入媒体字节，输出规整后的音轨字节（16kHz mono wav）。 */
    byte[] extract(byte[] mediaBytes) throws Exception;
}
