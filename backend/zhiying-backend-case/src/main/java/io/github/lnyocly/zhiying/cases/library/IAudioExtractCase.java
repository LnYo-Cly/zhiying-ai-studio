package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.api.library.dto.AssetResponseDTO;

public interface IAudioExtractCase {
    /**
     * 音轨提取（audio-extract-v1）：从视频资产抽音轨存为新的 audio 资产。
     * 仅 owner 可执行；仅 video 类型；ffmpeg 不可用时 503。
     */
    AssetResponseDTO extractAudio(String assetId);
}
