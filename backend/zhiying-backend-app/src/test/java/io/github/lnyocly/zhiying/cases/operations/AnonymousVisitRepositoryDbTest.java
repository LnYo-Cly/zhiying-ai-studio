package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.domain.operations.adapter.repository.PageVisitRepository;
import io.github.lnyocly.zhiying.domain.operations.model.PageVisitDaily;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * V77 的真实 PostgreSQL 契约：唯一键累加、PO 映射，以及表上只有三个非个人字段。
 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class AnonymousVisitRepositoryDbTest {

    private static final LocalDate DAY = LocalDate.of(2099, 1, 1);

    @Autowired
    PageVisitRepository visits;

    @Autowired
    JdbcTemplate jdbc;

    @AfterEach
    void cleanup() {
        jdbc.update("delete from operations_page_visit_daily where day = ?", DAY);
    }

    @Test
    void upsertAccumulatesAndReadsBackTheDailyAggregate() {
        visits.increment("/canvas", DAY);
        visits.increment("/canvas", DAY);
        visits.increment("/other", DAY);

        List<PageVisitDaily> rows = visits.listBetween(DAY, DAY);

        assertEquals(2, rows.size());
        PageVisitDaily canvas = rows.stream()
                .filter(row -> "/canvas".equals(row.routeGroup()))
                .findFirst()
                .orElseThrow();
        assertEquals(2L, canvas.pvCount());
        assertTrue(rows.stream().anyMatch(row -> "/other".equals(row.routeGroup()) && row.pvCount() == 1L));
    }

    @Test
    void tableStoresNoPersonalOrRequestFields() {
        List<String> columns = jdbc.queryForList(
                "select column_name from information_schema.columns where table_name = 'operations_page_visit_daily'",
                String.class);

        assertEquals(Set.of("day", "route_group", "pv_count"), Set.copyOf(columns));
    }
}
