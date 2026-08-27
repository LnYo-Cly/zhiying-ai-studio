package io.github.lnyocly.zhiying.cases.studio.collab;

/** 协作 op 校验失败（非法寻址/重复创建/被禁类型）——拒绝该 op，不影响其余 op。 */
public class CollabOpRejectedException extends RuntimeException {

    private final int opIndex;

    public CollabOpRejectedException(int opIndex, String message) {
        super(message);
        this.opIndex = opIndex;
    }

    public int opIndex() {
        return opIndex;
    }
}
