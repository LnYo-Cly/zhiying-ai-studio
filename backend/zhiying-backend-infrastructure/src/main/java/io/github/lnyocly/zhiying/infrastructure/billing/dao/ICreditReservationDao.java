package io.github.lnyocly.zhiying.infrastructure.billing.dao;

import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.CreditReservationPO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;

@Mapper
public interface ICreditReservationDao {
    @Select("select reservation_id as \"reservationId\", user_id as \"userId\", " +
            "freeze_ref_type as \"freezeRefType\", ref_id as \"refId\", amount, status, " +
            "created_at as \"createdAt\", updated_at as \"updatedAt\" " +
            "from billing_credit_reservation where user_id = #{userId} " +
            "and freeze_ref_type = #{freezeRefType} and ref_id = #{refId}")
    CreditReservationPO find(@Param("userId") String userId,
                             @Param("freezeRefType") String freezeRefType,
                             @Param("refId") String refId);

    @Insert("insert into billing_credit_reservation " +
            "(reservation_id, user_id, freeze_ref_type, ref_id, amount, status, created_at, updated_at) " +
            "values (#{reservationId}, #{userId}, #{freezeRefType}, #{refId}, #{amount}, #{status}, #{createdAt}, #{updatedAt}) " +
            "on conflict (user_id, freeze_ref_type, ref_id) do nothing")
    int insert(CreditReservationPO reservation);

    @Update("update billing_credit_reservation set status = 'settled', updated_at = #{now} " +
            "where user_id = #{userId} and freeze_ref_type = #{freezeRefType} and ref_id = #{refId} " +
            "and status = 'frozen'")
    int markSettled(@Param("userId") String userId,
                    @Param("freezeRefType") String freezeRefType,
                    @Param("refId") String refId,
                    @Param("now") Instant now);

    @Update("update billing_credit_reservation set status = 'refunded', updated_at = #{now} " +
            "where user_id = #{userId} and freeze_ref_type = #{freezeRefType} and ref_id = #{refId} " +
            "and status = 'frozen'")
    int markRefunded(@Param("userId") String userId,
                     @Param("freezeRefType") String freezeRefType,
                     @Param("refId") String refId,
                     @Param("now") Instant now);

    /**
     * 对账候选：仍冻结且已过宽限期的 ref（最老优先，单轮有界）。终态判定在 case 层
     * 按 generation_task 真实行完成，billing 侧不复制任务状态。
     */
    @Select("select ref_id from billing_credit_reservation " +
            "where freeze_ref_type = #{freezeRefType} and status = 'frozen' and created_at < #{createdBefore} " +
            // 只取 task 已终态的行：否则长时间运行的非终态冻结会占满每轮 limit，饿死后面的终态行。
            "and exists (select 1 from generation_task t where t.task_id::text = ref_id " +
            "and t.status in ('succeeded', 'failed', 'cancelled')) " +
            "order by created_at limit #{limit}")
    java.util.List<String> listFrozenRefs(@Param("freezeRefType") String freezeRefType,
                                          @Param("createdBefore") Instant createdBefore,
                                          @Param("limit") int limit);
}
