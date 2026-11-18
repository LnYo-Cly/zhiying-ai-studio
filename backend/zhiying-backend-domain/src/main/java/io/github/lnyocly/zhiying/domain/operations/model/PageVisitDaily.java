package io.github.lnyocly.zhiying.domain.operations.model;

import java.time.LocalDate;

/**
 * 匿名页面访问的日聚合行。字段刻意只有日期、粗粒度路由分组和计数：
 * 不存 IP、User-Agent、用户 ID、Cookie 或会话指纹（路线图 §6.2）。
 */
public record PageVisitDaily(LocalDate day, String routeGroup, long pvCount) {
}
