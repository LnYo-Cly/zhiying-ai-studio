package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.api.operations.dto.PageVisitSummaryResponseDTO;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.PageVisitRepository;
import io.github.lnyocly.zhiying.domain.operations.model.PageVisitDaily;
import io.github.lnyocly.zhiying.domain.operations.model.PageVisitRoutes;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Y9-G13 privacy boundary: only whitelisted coarse route groups reach storage and
 * the aggregate model holds no user / IP / user-agent field at all.
 */
class PageVisitCaseTest {

    private final Visits visits = new Visits();
    private final PageVisitCaseImpl service = new PageVisitCaseImpl(visits);

    @Test
    void normalizesUnknownAndSensitiveRouteGroupsToOther() {
        service.record("/canvas?token=secret");
        service.record("/login/../settings?email=a@b.c");
        service.record("203.0.113.9");
        service.record("/unknown");
        service.record(null);

        assertEquals(List.of("/other", "/other", "/other", "/other", "/other"), visits.incremented);
        assertTrue(visits.incremented.stream().allMatch(PageVisitRoutes::isPublicGroup));
    }

    @Test
    void keepsOnlyTheThreeAggregateFields() {
        List<String> names = Arrays.stream(PageVisitDaily.class.getRecordComponents())
                .map(component -> component.getName())
                .toList();

        assertEquals(List.of("day", "routeGroup", "pvCount"), names);
    }

    @Test
    void accumulatesDailyRouteTotalsAndReportsTotals() {
        LocalDate today = LocalDate.of(2026, 11, 18);
        visits.rows.add(new PageVisitDaily(today, "/", 9));
        visits.rows.add(new PageVisitDaily(today, "/canvas", 4));
        visits.rows.add(new PageVisitDaily(today.minusDays(1), "/", 6));
        visits.rows.add(new PageVisitDaily(today.minusDays(5), "/login", 2));

        PageVisitSummaryResponseDTO summary = service.summary(14, today);

        assertEquals(14, summary.days());
        assertEquals(today.minusDays(13), summary.from());
        assertEquals(today, summary.to());
        assertEquals(21, summary.totalPv());
        assertEquals(13, summary.todayPv());
        assertEquals(6, summary.yesterdayPv());
        assertEquals(4, summary.daily().size());
        assertEquals(9, summary.daily().get(0).pvCount());
    }

    @Test
    void clampsDaysToAUsefulWindow() {
        LocalDate today = LocalDate.of(2026, 11, 18);

        assertEquals(1, service.summary(0, today).days());
        assertEquals(90, service.summary(365, today).days());
        assertEquals(today, service.summary(1, today).from());
    }

    private static final class Visits implements PageVisitRepository {
        private final List<PageVisitDaily> rows = new ArrayList<>();
        private final List<String> incremented = new ArrayList<>();

        @Override
        public void increment(String routeGroup, LocalDate day) {
            incremented.add(routeGroup);
        }

        @Override
        public List<PageVisitDaily> listBetween(LocalDate from, LocalDate to) {
            return rows.stream()
                    .filter(row -> !row.day().isBefore(from) && !row.day().isAfter(to))
                    .toList();
        }
    }
}
