package io.github.lnyocly.zhiying.infrastructure.operations.adapter.repository;

import io.github.lnyocly.zhiying.domain.operations.adapter.repository.PageVisitRepository;
import io.github.lnyocly.zhiying.domain.operations.model.PageVisitDaily;
import io.github.lnyocly.zhiying.infrastructure.operations.dao.IPageVisitDao;
import io.github.lnyocly.zhiying.infrastructure.operations.dao.po.PageVisitDailyPO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;

@Repository
@RequiredArgsConstructor
public class PageVisitRepositoryAdapter implements PageVisitRepository {

    private final IPageVisitDao dao;

    @Override
    public void increment(String routeGroup, LocalDate day) {
        dao.increment(routeGroup, day);
    }

    @Override
    public List<PageVisitDaily> listBetween(LocalDate from, LocalDate to) {
        return dao.listBetween(from, to).stream()
                .map(PageVisitRepositoryAdapter::toDomain)
                .toList();
    }

    private static PageVisitDaily toDomain(PageVisitDailyPO row) {
        return new PageVisitDaily(row.getDay(), row.getRouteGroup(),
                row.getPvCount() == null ? 0L : row.getPvCount());
    }
}
