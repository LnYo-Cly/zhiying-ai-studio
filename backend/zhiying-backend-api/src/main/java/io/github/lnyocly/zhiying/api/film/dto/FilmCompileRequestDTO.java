package io.github.lnyocly.zhiying.api.film.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.util.List;

/**
 * 成片合成请求：shots 按镜序排列，每镜引用一个已生成的视频素材资产。
 * transition 为进入该镜头的转场（首镜忽略）：cut | dissolve。
 * aspectRatio 为成片画幅（缺省 16:9）；audioAssetId 为该镜配音资产、bgmAssetId 为全片 BGM 资产（均可空）。
 */
public record FilmCompileRequestDTO(
        @NotBlank String projectId,
        @NotEmpty @Valid List<Shot> shots,
        String aspectRatio,
        String bgmAssetId
) {

    public record Shot(
            @NotBlank String assetId,
            String transition,
            Double durationSeconds,
            String audioAssetId
    ) {
    }
}
