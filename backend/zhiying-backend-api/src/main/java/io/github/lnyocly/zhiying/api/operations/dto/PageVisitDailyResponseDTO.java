package io.github.lnyocly.zhiying.api.operations.dto;

import java.time.LocalDate;

/** 日 × 路由分组的匿名 PV 明细。 */
public record PageVisitDailyResponseDTO(LocalDate day, String routeGroup, long pvCount) {
}
