package io.github.lnyocly.zhiying.infrastructure.billing.dao;

import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.LedgerPO;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.LedgerDeductionPO;
import org.apache.ibatis.annotations.*;

import java.time.Instant;
import java.util.List;

@Mapper
public interface ICreditLedgerDao {

    @Insert("insert into billing_credit_ledger (id, user_id, type, amount, balance_after, ref_type, ref_id, note, created_at) " +
            "values (#{id}, #{userId}, #{type}, #{amount}, #{balanceAfter}, #{refType}, #{refId}, #{note}, #{createdAt}) " +
            "on conflict (ref_type, ref_id) do nothing")
    int insert(LedgerPO entry);

    @Select("select id, user_id as \"userId\", type, amount, balance_after as \"balanceAfter\", " +
            "ref_type as \"refType\", ref_id as \"refId\", note, created_at as \"createdAt\" " +
            "from billing_credit_ledger where user_id = #{userId} order by created_at desc limit #{limit}")
    List<LedgerPO> listByUser(@Param("userId") String userId, @Param("limit") int limit);

    @Select("select count(*) from billing_credit_ledger where ref_type = #{refType} and ref_id = #{refId}")
    int countByRef(@Param("refType") String refType, @Param("refId") String refId);

    @Select("select id, user_id as \"userId\", type, amount, balance_after as \"balanceAfter\", " +
            "ref_type as \"refType\", ref_id as \"refId\", note, created_at as \"createdAt\" " +
            "from billing_credit_ledger where type = #{type} and ref_type = #{refType} and ref_id = #{refId}")
    LedgerPO findByRef(@Param("type") String type, @Param("refType") String refType, @Param("refId") String refId);

    /**
     * deduct 行减去对应 refund 行后的净已扣积分（正数）。退款行由
     * {@code CreditCaseImpl.refundDeduct} 写在 {@code <refType>_refund} 下；
     * 全额退款净额为 0，部分退款只扣减实际退还金额。
     * 空集合由调用方短路，绝不生成 in ()。
     */
    @Select("""
            <script>
            select ref_id as "refId", greatest(coalesce(sum(-amount), 0), 0) as "amount"
            from billing_credit_ledger
            where (
                    (type = 'deduct' and ref_type = #{refType})
                 or (type = 'refund' and ref_type in (#{refType}, concat(#{refType}, '_refund')))
                  )
              and ref_id in
              <foreach collection="refIds" item="refId" open="(" separator="," close=")">#{refId}</foreach>
            group by ref_id
            </script>
            """)
    List<LedgerDeductionPO> sumDeductedByRefs(@Param("refType") String refType, @Param("refIds") List<String> refIds);
}
