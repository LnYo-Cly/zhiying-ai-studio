package io.github.lnyocly.zhiying.domain.operations.adapter.repository;

import io.github.lnyocly.zhiying.domain.operations.model.PageVisitDaily;

import java.time.LocalDate;
import java.util.List;

/** 匿名页面访问计数的持久化入口；只有白名单分组可以到达这里。 */
public interface PageVisitRepository {

    void increment(String routeGroup, LocalDate day);

    List<PageVisitDaily> listBetween(LocalDate from, LocalDate to);
}
