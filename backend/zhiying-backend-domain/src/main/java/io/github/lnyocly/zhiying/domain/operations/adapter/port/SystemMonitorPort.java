package io.github.lnyocly.zhiying.domain.operations.adapter.port;

import java.time.Instant;
import java.util.List;

/**
 * Read-only host/JVM telemetry for the admin monitor surface.
 * Implementations must be best-effort: guard -1/NaN when a metric is unavailable.
 */
public interface SystemMonitorPort {

    SystemSnapshot snapshot();

    record SystemSnapshot(
            CpuInfo cpu,
            MemInfo memory,
            List<DiskInfo> disks,
            NetInfo network,
            long uptimeSeconds,
            Instant timestamp
    ) {
    }

    record CpuInfo(
            int availableProcessors,
            double systemCpuLoad,
            double processCpuLoad,
            double systemLoadAverage
    ) {
    }

    record MemInfo(
            long physicalTotal,
            long physicalUsed,
            long physicalFree,
            long heapUsed,
            long heapMax,
            long heapCommitted,
            long nonHeapUsed,
            long nonHeapMax
    ) {
    }

    record DiskInfo(
            String name,
            String mount,
            long total,
            long usable,
            long free,
            double usedPercent
    ) {
    }

    record NetInfo(
            boolean throughputSupported,
            List<NetIface> interfaces
    ) {
    }

    record NetIface(
            String name,
            String displayName,
            boolean up,
            int mtu,
            String ipv4,
            Long rxBytes,
            Long txBytes
    ) {
    }
}
