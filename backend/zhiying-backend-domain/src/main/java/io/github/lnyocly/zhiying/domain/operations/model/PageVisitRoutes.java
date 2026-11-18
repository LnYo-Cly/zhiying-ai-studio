package io.github.lnyocly.zhiying.domain.operations.model;

import java.util.Set;

/**
 * 匿名访问统计的路由白名单。客户端只能上报这五类公开/核心页面，其余一律归入
 * {@code /other}；原始路径、动态 ID 和查询串永不入库。
 */
public final class PageVisitRoutes {

    public static final String OTHER = "/other";

    private static final Set<String> PUBLIC_GROUPS = Set.of("/", "/canvas", "/login", "/pricing", "/settings");

    private PageVisitRoutes() {
    }

    public static String normalize(String routeGroup) {
        if (routeGroup == null) return OTHER;
        String value = routeGroup.trim();
        return PUBLIC_GROUPS.contains(value) ? value : OTHER;
    }

    public static boolean isPublicGroup(String routeGroup) {
        return PUBLIC_GROUPS.contains(routeGroup) || OTHER.equals(routeGroup);
    }
}
