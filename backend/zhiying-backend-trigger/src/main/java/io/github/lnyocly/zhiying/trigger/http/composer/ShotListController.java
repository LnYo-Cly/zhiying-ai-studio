package io.github.lnyocly.zhiying.trigger.http.composer;

import io.github.lnyocly.zhiying.cases.composer.IShotListParseCase;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 「解析→分镜」（G11）：媒体（图/视频）→ 多模态 LLM → 结构化镜头列表。 */
@RestController
@RequestMapping("/api/v1/composer/shot-list")
public class ShotListController {

    private final IShotListParseCase shotList;

    public ShotListController(IShotListParseCase shotList) {
        this.shotList = shotList;
    }

    public record ShotListRequestDTO(String storageUri, String url, String kind) {
    }

    public record ShotItemDTO(Integer index, String title, String shotSize, String cameraMove,
                              String visual, String dialogue, String sfx, Double durationSeconds) {
    }

    public record ShotListResponseDTO(List<ShotItemDTO> shots) {
    }

    @PostMapping
    public ShotListResponseDTO parse(@RequestBody ShotListRequestDTO request) {
        IShotListParseCase.ShotListResult result = shotList.parse(
                new IShotListParseCase.ShotListRequest(request.storageUri(), request.url(), request.kind()));
        return new ShotListResponseDTO(result.shots().stream()
                .map(item -> new ShotItemDTO(item.index(), item.title(), item.shotSize(), item.cameraMove(),
                        item.visual(), item.dialogue(), item.sfx(), item.durationSeconds()))
                .toList());
    }
}
