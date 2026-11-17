package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.api.operations.dto.PageVisitDailyResponseDTO;
import io.github.lnyocly.zhiying.api.operations.dto.PageVisitSummaryResponseDTO;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.PageVisitRepository;
import io.github.lnyocly.zhiying.domain.operations.model.PageVisitDaily;
import io.github.lnyocly.zhiying.domain.operations.model.PageVisitRoutes;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;

/**
 * 匿名页面访问统计（零个人数据）。入口只接收路由分组，白名单归一化后才计数；
 * 查询按日 × 路由分组聚合，绝不回读或拼接任何个人标识。
 */
@Service
@RequiredArgsConstructor
public class PageVisitCaseImpl implements IPageVisitCase {

    private static final int MAX_DAYS = 90;

    private final PageVisitRepository visits;

    @Override
    public void record(String routeGroup) {
        visits.increment(PageVisitRoutes.normalize(routeGroup), LocalDate.now());
    }

    @Override
    public PageVisitSummaryResponseDTO summary(int days) {
        return summary(days, LocalDate.now());
    }

    PageVisitSummaryResponseDTO summary(int days, LocalDate today) {
        int window = Math.max(1, Math.min(days, MAX_DAYS));
        LocalDate from = today.minusDays(window - 1L);
        List<PageVisitDaily> rows = visits.listBetween(from, today);

        long total = 0L;
        long todayPv = 0L;
        long yesterdayPv = 0L;
        for (PageVisitDaily row : rows) {
            total += row.pvCount();
            if (today.equals(row.day())) todayPv += row.pvCount();
            if (today.minusDays(1).equals(row.day())) yesterdayPv += row.pvCount();
        }
        List<PageVisitDailyResponseDTO> daily = rows.stream()
                .map(row -> new PageVisitDailyResponseDTO(row.day(), row.routeGroup(), row.pvCount()))
                .toList();
        return new PageVisitSummaryResponseDTO(window, from, today, total, todayPv, yesterdayPv, daily);
    }
}
