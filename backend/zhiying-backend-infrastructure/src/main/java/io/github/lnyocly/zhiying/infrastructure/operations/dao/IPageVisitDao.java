package io.github.lnyocly.zhiying.infrastructure.operations.dao;

import io.github.lnyocly.zhiying.infrastructure.operations.dao.po.PageVisitDailyPO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDate;
import java.util.List;

@Mapper
public interface IPageVisitDao {

    @Insert("""
            insert into operations_page_visit_daily (day, route_group, pv_count)
            values (#{day}, #{routeGroup}, 1)
            on conflict (day, route_group)
            do update set pv_count = operations_page_visit_daily.pv_count + 1
            """)
    int increment(@Param("routeGroup") String routeGroup, @Param("day") LocalDate day);

    @Select("""
            select day,
                   route_group as "routeGroup",
                   pv_count as "pvCount"
            from operations_page_visit_daily
            where day between #{from} and #{to}
            order by day desc, route_group
            """)
    List<PageVisitDailyPO> listBetween(@Param("from") LocalDate from, @Param("to") LocalDate to);
}
