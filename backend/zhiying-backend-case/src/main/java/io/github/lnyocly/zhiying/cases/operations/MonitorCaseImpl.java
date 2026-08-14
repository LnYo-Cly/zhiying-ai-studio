package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.api.operations.dto.MonitorStorageResponseDTO;
import io.github.lnyocly.zhiying.api.operations.dto.MonitorSystemResponseDTO;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.StorageMonitorPort;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.SystemMonitorPort;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.SystemMonitorPort.SystemSnapshot;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class MonitorCaseImpl implements IMonitorCase {

    private final SystemMonitorPort systemMonitorPort;
    private final StorageMonitorPort storageMonitorPort;

    @Override
    public MonitorSystemResponseDTO systemSnapshot() {
        SystemSnapshot snapshot = systemMonitorPort.snapshot();
        return new MonitorSystemResponseDTO(
                new MonitorSystemResponseDTO.Cpu(
                        snapshot.cpu().availableProcessors(),
                        snapshot.cpu().systemCpuLoad(),
                        snapshot.cpu().processCpuLoad(),
                        snapshot.cpu().systemLoadAverage()
                ),
                new MonitorSystemResponseDTO.Memory(
                        snapshot.memory().physicalTotal(),
                        snapshot.memory().physicalUsed(),
                        snapshot.memory().physicalFree(),
                        snapshot.memory().heapUsed(),
                        snapshot.memory().heapMax(),
                        snapshot.memory().heapCommitted(),
                        snapshot.memory().nonHeapUsed(),
                        snapshot.memory().nonHeapMax()
                ),
                snapshot.disks().stream()
                        .map(disk -> new MonitorSystemResponseDTO.Disk(
                                disk.name(), disk.mount(), disk.total(), disk.usable(), disk.free(), disk.usedPercent()))
                        .toList(),
                new MonitorSystemResponseDTO.Network(
                        snapshot.network().throughputSupported(),
                        snapshot.network().interfaces().stream()
                                .map(iface -> new MonitorSystemResponseDTO.Iface(
                                        iface.name(), iface.displayName(), iface.up(), iface.mtu(), iface.ipv4(),
                                        iface.rxBytes(), iface.txBytes()))
                                .toList()
                ),
                snapshot.uptimeSeconds(),
                snapshot.timestamp()
        );
    }

    @Override
    public MonitorStorageResponseDTO storageSnapshot() {
        StorageMonitorPort.StorageSnapshot snapshot = storageMonitorPort.snapshot();
        return new MonitorStorageResponseDTO(
                snapshot.type(),
                snapshot.healthy(),
                snapshot.buckets() == null ? null : snapshot.buckets().stream()
                        .map(bucket -> new MonitorStorageResponseDTO.Bucket(
                                bucket.name(), bucket.creationDate(), bucket.objectCountApprox()))
                        .toList(),
                snapshot.local() == null ? null : new MonitorStorageResponseDTO.LocalDisk(
                        snapshot.local().root(),
                        snapshot.local().total(),
                        snapshot.local().usable(),
                        snapshot.local().free(),
                        snapshot.local().usedPercent()
                ),
                snapshot.message()
        );
    }
}
