package io.github.lnyocly.zhiying.infrastructure.billing.dao;

import io.github.lnyocly.zhiying.domain.billing.model.entity.PaymentOrder;

import org.apache.ibatis.annotations.*;

import java.time.Instant;
import java.util.List;

/**
 * 支付订单 MyBatis Mapper。
 *
 * <p>遵循项目已有的注解风格（{@code @Select / @Insert / @Update} 内联 SQL），
 * 列名到属性名的映射统一使用 {@code as "camelCase"} 别名。
 */
@Mapper
public interface IPaymentOrderDao {

    /** 插入新订单。 */
    @Insert("insert into billing_payment_order (id, user_id, amount_cents, credits, plan_id, status, gateway, " +
            "gateway_order_id, gateway_pay_url, gateway_callback_data, created_at, updated_at, completed_at) " +
            "values (#{id}, #{userId}, #{amountCents}, #{credits}, #{planId}, #{status}, #{gateway}, " +
            "#{gatewayOrderId}, #{gatewayPayUrl}, #{gatewayCallbackData}, #{createdAt}, #{updatedAt}, #{completedAt})")
    int insert(PaymentOrder order);

    /** 按 ID 查询单笔订单。 */
    @Select("select id, user_id as \"userId\", amount_cents as \"amountCents\", credits, plan_id as \"planId\", " +
            "status, gateway, gateway_order_id as \"gatewayOrderId\", gateway_pay_url as \"gatewayPayUrl\", " +
            "gateway_callback_data as \"gatewayCallbackData\", created_at as \"createdAt\", " +
            "updated_at as \"updatedAt\", completed_at as \"completedAt\" " +
            "from billing_payment_order where id = #{id}")
    PaymentOrder findById(@Param("id") String id);

    /** 按网关侧订单号查询（回调时使用）。 */
    @Select("select id, user_id as \"userId\", amount_cents as \"amountCents\", credits, plan_id as \"planId\", " +
            "status, gateway, gateway_order_id as \"gatewayOrderId\", gateway_pay_url as \"gatewayPayUrl\", " +
            "gateway_callback_data as \"gatewayCallbackData\", created_at as \"createdAt\", " +
            "updated_at as \"updatedAt\", completed_at as \"completedAt\" " +
            "from billing_payment_order where gateway_order_id = #{gatewayOrderId}")
    PaymentOrder findByGatewayOrderId(@Param("gatewayOrderId") String gatewayOrderId);

    /** 查询用户订单列表（分页）。 */
    @Select("select id, user_id as \"userId\", amount_cents as \"amountCents\", credits, plan_id as \"planId\", " +
            "status, gateway, gateway_order_id as \"gatewayOrderId\", gateway_pay_url as \"gatewayPayUrl\", " +
            "gateway_callback_data as \"gatewayCallbackData\", created_at as \"createdAt\", " +
            "updated_at as \"updatedAt\", completed_at as \"completedAt\" " +
            "from billing_payment_order where user_id = #{userId} order by created_at desc limit #{limit} offset #{offset}")
    List<PaymentOrder> listByUser(@Param("userId") String userId,
                                  @Param("limit") int limit,
                                  @Param("offset") int offset);

    /** 查询全部订单列表（分页，管理台）。 */
    @Select("select id, user_id as \"userId\", amount_cents as \"amountCents\", credits, plan_id as \"planId\", " +
            "status, gateway, gateway_order_id as \"gatewayOrderId\", gateway_pay_url as \"gatewayPayUrl\", " +
            "gateway_callback_data as \"gatewayCallbackData\", created_at as \"createdAt\", " +
            "updated_at as \"updatedAt\", completed_at as \"completedAt\" " +
            "from billing_payment_order order by created_at desc limit #{limit} offset #{offset}")
    List<PaymentOrder> findAll(@Param("limit") int limit, @Param("offset") int offset);

    /** 更新订单状态（支付成功时调用）。 */
    @Update("update billing_payment_order set status = #{status}, gateway_callback_data = #{callbackData}, " +
            "updated_at = #{now}, completed_at = #{completedAt} where id = #{id} and status = 'pending'")
    int updateStatus(@Param("id") String id,
                     @Param("status") String status,
                     @Param("callbackData") String callbackData,
                     @Param("now") Instant now,
                     @Param("completedAt") Instant completedAt);

    /** 对账筛选（管理台）：渠道/状态/创建日期区间均可选。 */
    @Select("<script>" +
            "select id, user_id as \"userId\", amount_cents as \"amountCents\", credits, plan_id as \"planId\", " +
            "status, gateway, gateway_order_id as \"gatewayOrderId\", gateway_pay_url as \"gatewayPayUrl\", " +
            "gateway_callback_data as \"gatewayCallbackData\", created_at as \"createdAt\", " +
            "updated_at as \"updatedAt\", completed_at as \"completedAt\" " +
            "from billing_payment_order <where>" +
            "<if test=\"gateway != null\">and gateway = #{gateway}</if>" +
            "<if test=\"status != null\">and status = #{status}</if>" +
            "<if test=\"from != null\">and created_at &gt;= #{from}</if>" +
            "<if test=\"to != null\">and created_at &lt; #{to}</if>" +
            "</where> order by created_at desc limit #{limit} offset #{offset}</script>")
    List<PaymentOrder> listFiltered(@Param("gateway") String gateway,
                                    @Param("status") String status,
                                    @Param("from") Instant from,
                                    @Param("to") Instant to,
                                    @Param("limit") int limit,
                                    @Param("offset") int offset);

    @Select("<script>" +
            "select count(*) from billing_payment_order <where>" +
            "<if test=\"gateway != null\">and gateway = #{gateway}</if>" +
            "<if test=\"status != null\">and status = #{status}</if>" +
            "<if test=\"from != null\">and created_at &gt;= #{from}</if>" +
            "<if test=\"to != null\">and created_at &lt; #{to}</if>" +
            "</where></script>")
    int countFiltered(@Param("gateway") String gateway,
                      @Param("status") String status,
                      @Param("from") Instant from,
                      @Param("to") Instant to);

    /** 退款标记：仅 paid → refunded（CAS），渠道侧资金退回不在此执行。 */
    @Update("update billing_payment_order set status = 'refunded', updated_at = #{now} " +
            "where id = #{id} and status = 'paid'")
    int markRefunded(@Param("id") String id, @Param("now") Instant now);

    /** 关单：仅 pending → closed（CAS），防止僵尸单后续被回调入账。 */
    @Update("update billing_payment_order set status = 'closed', updated_at = #{now} " +
            "where id = #{id} and status = 'pending'")
    int markClosed(@Param("id") String id, @Param("now") Instant now);
}
