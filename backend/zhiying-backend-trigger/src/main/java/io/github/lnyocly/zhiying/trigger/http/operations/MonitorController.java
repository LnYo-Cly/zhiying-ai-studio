package io.github.lnyocly.zhiying.trigger.http.operations;

import io.github.lnyocly.zhiying.domain.operations.adapter.port.StorageMonitorPort;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.StorageMonitorPort.StorageSnapshot;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.SystemMonitorPort;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.SystemMonitorPort.SystemSnapshot;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Read-only host/storage telemetry for the admin monitor surface.
 * Auth is enforced by {@code SaTokenSecurityConfig} on {@code /api/v1/admin/**}.
 */
@RestController
@RequestMapping("/api/v1/admin")
@RequiredArgsConstructor
public class MonitorController {

    private final SystemMonitorPort systemMonitorPort;
    private final StorageMonitorPort storageMonitorPort;

    @GetMapping("/system")
    public SystemSnapshot system() {
        return systemMonitorPort.snapshot();
    }

    @GetMapping("/storage")
    public StorageSnapshot storage() {
        return storageMonitorPort.snapshot();
    }
}
