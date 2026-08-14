package io.github.lnyocly.zhiying.api.operations.dto;

import java.time.Instant;
import java.util.List;

/**
 * Read-only host/JVM telemetry for the admin monitor surface.
 * Field names mirror {@code SystemMonitorPort.SystemSnapshot} so the
 * admin frontend JSON contract stays byte-identical.
 */
public record MonitorSystemResponseDTO(
        Cpu cpu,
        Memory memory,
        List<Disk> disks,
        Network network,
        long uptimeSeconds,
        Instant timestamp
) {

    public record Cpu(
            int availableProcessors,
            double systemCpuLoad,
            double processCpuLoad,
            double systemLoadAverage
    ) {
    }

    public record Memory(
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

    public record Disk(
            String name,
            String mount,
            long total,
            long usable,
            long free,
            double usedPercent
    ) {
    }

    public record Network(
            boolean throughputSupported,
            List<Iface> interfaces
    ) {
    }

    public record Iface(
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
