package io.github.lnyocly.zhiying.infrastructure.billing.dao;

import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.CreditAccountPO;
import org.apache.ibatis.annotations.*;

import java.time.Instant;
import java.util.List;

@Mapper
public interface ICreditAccountDao {

    @Select("select user_id as \"userId\", balance, frozen, updated_at as \"updatedAt\" " +
            "from billing_credit_account where user_id = #{userId}")
    CreditAccountPO findById(@Param("userId") String userId);

    @Select("select user_id as \"userId\", balance, frozen, updated_at as \"updatedAt\" " +
            "from billing_credit_account where user_id = #{userId} for update")
    CreditAccountPO findByIdForUpdate(@Param("userId") String userId);

    @Insert("insert into billing_credit_account (user_id, balance, frozen, updated_at) " +
            "values (#{userId}, #{balance}, #{frozen}, #{now}) " +
            "on conflict (user_id) do update set " +
            "balance = excluded.balance, frozen = excluded.frozen, updated_at = excluded.updated_at")
    int upsert(@Param("userId") String userId, @Param("balance") int balance,
               @Param("frozen") int frozen, @Param("now") Instant now);

    /** Atomically reserve credits: balance -= amount, frozen += amount. Caller checks sufficiency. */
    @Update("update billing_credit_account set balance = balance - #{amount}, frozen = frozen + #{amount}, " +
            "updated_at = #{now} where user_id = #{userId} and balance >= #{amount}")
    int freeze(@Param("userId") String userId, @Param("amount") int amount, @Param("now") Instant now);

    /** Settle a frozen reservation: frozen -= amount (credits are consumed). */
    @Update("update billing_credit_account set frozen = frozen - #{amount}, " +
            "updated_at = #{now} where user_id = #{userId} and frozen >= #{amount}")
    int settle(@Param("userId") String userId, @Param("amount") int amount, @Param("now") Instant now);

    /** Refund a frozen reservation: frozen -= amount, balance += amount. */
    @Update("update billing_credit_account set frozen = frozen - #{amount}, balance = balance + #{amount}, " +
            "updated_at = #{now} where user_id = #{userId} and frozen >= #{amount}")
    int refund(@Param("userId") String userId, @Param("amount") int amount, @Param("now") Instant now);

    /** Direct deduction (for instant services like chat — no freeze step). */
    @Update("update billing_credit_account set balance = balance - #{amount}, " +
            "updated_at = #{now} where user_id = #{userId} and balance >= #{amount}")
    int deduct(@Param("userId") String userId, @Param("amount") int amount, @Param("now") Instant now);

    @Update("update billing_credit_account set balance = balance + #{amount}, " +
            "updated_at = #{now} where user_id = #{userId}")
    int grant(@Param("userId") String userId, @Param("amount") int amount, @Param("now") Instant now);

    @Select("select user_id as \"userId\", balance, frozen, updated_at as \"updatedAt\" " +
            "from billing_credit_account")
    List<CreditAccountPO> listAll();
}
