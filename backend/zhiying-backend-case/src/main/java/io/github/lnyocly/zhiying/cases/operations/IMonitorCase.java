package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.api.operations.dto.MonitorStorageResponseDTO;
import io.github.lnyocly.zhiying.api.operations.dto.MonitorSystemResponseDTO;

/**
 * Read-only host/storage telemetry for the admin monitor surface.
 * Trigger 层只允许经由本用例读取监控端口，不得直连 domain 端口。
 */
public interface IMonitorCase {

    MonitorSystemResponseDTO systemSnapshot();

    MonitorStorageResponseDTO storageSnapshot();
}
