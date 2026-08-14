package io.github.lnyocly.zhiying.api.operations.dto;

import java.time.Instant;
import java.util.List;

/**
 * Read-only storage telemetry for the admin monitor surface.
 * Field names mirror {@code StorageMonitorPort.StorageSnapshot} so the
 * admin frontend JSON contract stays byte-identical.
 */
public record MonitorStorageResponseDTO(
        String type,
        boolean healthy,
        List<Bucket> buckets,
        LocalDisk local,
        String message
) {

    public record Bucket(
            String name,
            Instant creationDate,
            long objectCountApprox
    ) {
    }

    public record LocalDisk(
            String root,
            long total,
            long usable,
            long free,
            double usedPercent
    ) {
    }
}
