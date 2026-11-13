package io.github.lnyocly.zhiying.infrastructure.billing.dao.po;

/** 按 ref_id 汇总的已扣积分（deduct 行金额取反后为正数）。 */
public class LedgerDeductionPO {
    private String refId;
    private Long amount;

    public String getRefId() { return refId; }
    public void setRefId(String refId) { this.refId = refId; }
    public Long getAmount() { return amount; }
    public void setAmount(Long amount) { this.amount = amount; }
}
