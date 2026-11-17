package io.github.lnyocly.zhiying.infrastructure.operations.dao.po;

import java.time.LocalDate;

/** operations_page_visit_daily 行；只有日、路由分组和 PV 计数。 */
public class PageVisitDailyPO {
    private LocalDate day;
    private String routeGroup;
    private Long pvCount;

    public LocalDate getDay() { return day; }
    public void setDay(LocalDate day) { this.day = day; }
    public String getRouteGroup() { return routeGroup; }
    public void setRouteGroup(String routeGroup) { this.routeGroup = routeGroup; }
    public Long getPvCount() { return pvCount; }
    public void setPvCount(Long pvCount) { this.pvCount = pvCount; }
}
