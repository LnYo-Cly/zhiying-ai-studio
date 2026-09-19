package io.github.lnyocly.zhiying.domain.generation.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;

/**
 * TTS（文本转语音 / 零样本克隆）端口。response_format 固定 url：渠道返回音频 URL，
 * 实现方负责转存为项目存储并返回 StoredFile（与 {@link ImageGenerationPort} 同构）。
 */
public interface AudioGenerationPort {

    boolean isConfigured();

    /**
     * 合成一段语音并转存。
     *
     * @param voice          音色（可选，渠道默认 alloy）
     * @param promptAudioUrl 克隆参考音频（可选）：公网 URL 或 data URI；提供后按参考音色合成
     */
    StorageService.StoredFile synthesize(String userId, String projectId, String model, String input,
                                         String voice, String promptAudioUrl) throws Exception;
}
