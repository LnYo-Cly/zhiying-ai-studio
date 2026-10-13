package io.github.lnyocly.zhiying.trigger.http.library;

import io.github.lnyocly.zhiying.api.library.dto.AssetResponseDTO;
import io.github.lnyocly.zhiying.cases.library.IAudioExtractCase;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 音轨提取（契约 audio-extract-v1）：顶层 /assets 路径，鉴权在 case 层
 * （仅 owner 可执行；仅 video 类型）。
 */
@RestController
@RequestMapping("/api/v1/assets/{assetId}/extract-audio")
public class AssetAudioExtractController {

    private final IAudioExtractCase audioExtract;

    public AssetAudioExtractController(IAudioExtractCase audioExtract) {
        this.audioExtract = audioExtract;
    }

    @PostMapping
    public AssetResponseDTO extractAudio(@PathVariable String assetId) {
        return audioExtract.extractAudio(assetId);
    }
}
