package io.github.lnyocly.zhiying.trigger.http.library;

import io.github.lnyocly.zhiying.api.library.dto.TranscriptResponseDTO;
import io.github.lnyocly.zhiying.cases.library.ITranscriptionCase;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 资产转写（契约 transcription-v1）：顶层 /assets 路径，鉴权在 case 层
 * （asset.ownerId==auth.userId；owner 可写，owner 或 share 成员可读）。
 */
@RestController
@RequestMapping("/api/v1/assets/{assetId}/transcription")
public class AssetTranscriptionController {

    private final ITranscriptionCase transcription;

    public AssetTranscriptionController(ITranscriptionCase transcription) {
        this.transcription = transcription;
    }

    @PostMapping
    public TranscriptResponseDTO transcribe(@PathVariable String assetId) {
        return transcription.transcribe(assetId);
    }

    @GetMapping
    public TranscriptResponseDTO get(@PathVariable String assetId) {
        return transcription.get(assetId);
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String assetId) {
        transcription.delete(assetId);
    }
}
