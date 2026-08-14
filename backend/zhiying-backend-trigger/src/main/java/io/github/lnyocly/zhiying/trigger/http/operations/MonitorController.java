package io.github.lnyocly.zhiying.trigger.http.operations;

import io.github.lnyocly.zhiying.api.operations.dto.MonitorStorageResponseDTO;
import io.github.lnyocly.zhiying.api.operations.dto.MonitorSystemResponseDTO;
import io.github.lnyocly.zhiying.cases.operations.IMonitorCase;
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

    private final IMonitorCase monitorCase;

    @GetMapping("/system")
    public MonitorSystemResponseDTO system() {
        return monitorCase.systemSnapshot();
    }

    @GetMapping("/storage")
    public MonitorStorageResponseDTO storage() {
        return monitorCase.storageSnapshot();
    }
}
