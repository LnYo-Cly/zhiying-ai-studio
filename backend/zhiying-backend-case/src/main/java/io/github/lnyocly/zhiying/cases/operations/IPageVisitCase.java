package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.api.operations.dto.PageVisitSummaryResponseDTO;

public interface IPageVisitCase {

    void record(String routeGroup);

    PageVisitSummaryResponseDTO summary(int days);
}
