package io.github.lnyocly.zhiying.domain.operations.adapter.port;

import java.time.Instant;
import java.util.List;

/**
 * Read-only storage telemetry for the admin monitor surface.
 * Exactly one of {@code buckets} (s3) or {@code local} is populated, per the configured type.
 */
public interface StorageMonitorPort {

    StorageSnapshot snapshot();

    record StorageSnapshot(
            String type,
            boolean healthy,
            List<BucketInfo> buckets,
            LocalDiskInfo local,
            String message
    ) {
    }

    record BucketInfo(
            String name,
            Instant creationDate,
            long objectCountApprox
    ) {
    }

    record LocalDiskInfo(
            String root,
            long total,
            long usable,
            long free,
            double usedPercent
    ) {
    }
}
