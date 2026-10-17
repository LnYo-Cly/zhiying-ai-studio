package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Structured denial/block output for approval-gated tools (settleReason). The
 * resumed model must see why a call was refused — and any user note — instead of
 * a bare "denied", so it can adjust the proposal instead of retrying it blindly.
 */
final class HostApprovalDenials {

    static final String REASON_USER_DENIED = "user_denied";
    static final String REASON_POLICY_DENIED = "policy_denied";

    private HostApprovalDenials() {
    }

    /** The user rejected the wait: reason + optional note travel back to the model. */
    static Map<String, Object> denied(Map<String, Object> delivery, String error) {
        return body("denied", REASON_USER_DENIED, note(delivery), error);
    }

    /** Host policy refused before asking the user (e.g. a read_only session). */
    static Map<String, Object> blocked(String error) {
        return body("blocked", REASON_POLICY_DENIED, null, error);
    }

    private static Map<String, Object> body(String status, String reason, String note, String error) {
        Map<String, Object> denial = new LinkedHashMap<>();
        denial.put("reason", reason);
        if (note != null) {
            denial.put("note", note);
        }
        denial.put("retryable", false);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", false);
        out.put("status", status);
        out.put("denial", denial);
        out.put("error", error);
        out.put("message", message(reason, note));
        return out;
    }

    private static String message(String reason, String note) {
        String base = REASON_POLICY_DENIED.equals(reason)
                ? "Host policy blocked this call before it reached the user; do not retry it unchanged."
                : "The user denied this call; do not retry the same call. Ask what to change or propose an alternative.";
        return note == null ? base : base + " User note: " + note;
    }

    private static String note(Map<String, Object> delivery) {
        if (delivery == null) {
            return null;
        }
        Object raw = delivery.get("note");
        if (raw == null) {
            return null;
        }
        String text = String.valueOf(raw).strip();
        return text.isEmpty() ? null : text;
    }
}
