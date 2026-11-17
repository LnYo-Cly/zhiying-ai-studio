package io.github.lnyocly.zhiying.api.operations.dto;

import java.time.LocalDate;
import java.util.List;

/** 匿名页面访问统计（零个人数据）。 */
public record PageVisitSummaryResponseDTO(
        int days,
        LocalDate from,
        LocalDate to,
        long totalPv,
        long todayPv,
        long yesterdayPv,
        List<PageVisitDailyResponseDTO> daily
) {
}
