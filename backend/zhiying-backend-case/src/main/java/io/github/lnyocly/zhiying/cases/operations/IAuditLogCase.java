package io.github.lnyocly.zhiying.cases.operations;

import java.util.Map;

public interface IAuditLogCase {
    void record(String actorUserId, String action, String target, String result);

    void record(String actorUserId, String action, String target, String result, Map<String, ?> metadata);
}
