package io.github.lnyocly.zhiying.infrastructure.operations.monitor;

import io.github.lnyocly.zhiying.domain.operations.adapter.port.SystemMonitorPort;
import lombok.extern.slf4j.Slf4j;
import jakarta.annotation.PostConstruct;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.lang.management.ManagementFactory;
import java.lang.management.MemoryMXBean;
import java.lang.management.MemoryUsage;
import java.lang.management.RuntimeMXBean;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.nio.file.FileStore;
import java.nio.file.FileSystems;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Slf4j
@Component
public class SystemMonitorAdapter implements SystemMonitorPort {

    private static final boolean IS_LINUX =
            System.getProperty("os.name", "").toLowerCase().contains("linux");

    private volatile SystemSnapshot cache;

    /**
     * Refresh in the background (once at startup, then every 30s). The slow parts —
     * {@code FileSystems.getFileStores()} (enumerates VMware/VPN mounts on Windows) and network
     * enumeration — must never run on a request thread, or /system self-logs as a slow request.
     */
    @PostConstruct
    @Scheduled(fixedDelay = 30_000)
    public void refresh() {
        try {
            this.cache = buildSnapshot();
        } catch (Exception e) {
            log.warn("system monitor refresh failed: {}", e.toString());
        }
    }

    @Override
    public SystemSnapshot snapshot() {
        SystemSnapshot snap = cache;
        if (snap != null) {
            return snap;
        }
        // ponytail: cold-start fallback if the first scheduled refresh hasn't completed
        SystemSnapshot built = buildSnapshot();
        this.cache = built;
        return built;
    }

    private SystemSnapshot buildSnapshot() {
        return new SystemSnapshot(cpu(), memory(), disks(), network(), uptimeSeconds(), Instant.now());
    }

    private CpuInfo cpu() {
        com.sun.management.OperatingSystemMXBean os = osBean();
        int procs = os.getAvailableProcessors();
        return new CpuInfo(
                procs,
                normalize(os.getCpuLoad()),
                normalize(os.getProcessCpuLoad()),
                normalize(os.getSystemLoadAverage())
        );
    }

    /** -1/NaN where the platform cannot supply the metric. */
    private static double normalize(double v) {
        return (Double.isNaN(v) || v < 0) ? -1d : v;
    }

    private MemInfo memory() {
        com.sun.management.OperatingSystemMXBean os = osBean();
        long physTotal = os.getTotalMemorySize();
        long physFree = os.getFreeMemorySize();
        long physUsed = physTotal - physFree;

        MemoryMXBean mem = ManagementFactory.getMemoryMXBean();
        MemoryUsage heap = mem.getHeapMemoryUsage();
        MemoryUsage nonHeap = mem.getNonHeapMemoryUsage();
        return new MemInfo(
                physTotal, physUsed, physFree,
                heap.getUsed(), heap.getMax(), heap.getCommitted(),
                nonHeap.getUsed(), nonHeap.getMax()
        );
    }

    private List<DiskInfo> disks() {
        List<DiskInfo> out = new ArrayList<>();
        for (FileStore store : FileSystems.getDefault().getFileStores()) {
            try {
                long total = store.getTotalSpace();
                if (total <= 0) {
                    continue; // pseudo/unmounted store
                }
                long usable = store.getUsableSpace();
                long free = total - usable;
                double usedPercent = total > 0 ? ((double) (total - usable) / total) * 100d : -1d;
                out.add(new DiskInfo(store.name(), store.toString(), total, usable, free, usedPercent));
            } catch (Exception e) {
                log.debug("disk probe failed for {}: {}", store, e.toString());
            }
        }
        return out;
    }

    private NetInfo network() {
        Map<String, long[]> throughput = IS_LINUX ? readProcNetDev() : Collections.emptyMap();
        List<NetIface> ifaces = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> nets = NetworkInterface.getNetworkInterfaces();
            while (nets != null && nets.hasMoreElements()) {
                NetIface iface = toIface(nets.nextElement(), throughput);
                if (iface != null) {
                    ifaces.add(iface);
                }
            }
        } catch (Exception e) {
            log.debug("network enumeration failed: {}", e.toString());
        }
        return new NetInfo(IS_LINUX, ifaces);
    }

    private static NetIface toIface(NetworkInterface ni, Map<String, long[]> throughput) {
        try {
            String ipv4 = firstIpv4(ni);
            long[] rxTx = throughput.get(ni.getName());
            return new NetIface(
                    ni.getName(),
                    ni.getDisplayName(),
                    ni.isUp(),
                    ni.getMTU(),
                    ipv4,
                    rxTx == null ? null : rxTx[0],
                    rxTx == null ? null : rxTx[1]
            );
        } catch (Exception e) {
            return null;
        }
    }

    private static String firstIpv4(NetworkInterface ni) {
        Enumeration<InetAddress> addrs = ni.getInetAddresses();
        while (addrs.hasMoreElements()) {
            InetAddress a = addrs.nextElement();
            if (a instanceof Inet4Address) {
                return a.getHostAddress();
            }
        }
        return null;
    }

    private static long uptimeSeconds() {
        RuntimeMXBean rt = ManagementFactory.getRuntimeMXBean();
        return rt.getUptime() / 1000L;
    }

    private static com.sun.management.OperatingSystemMXBean osBean() {
        return (com.sun.management.OperatingSystemMXBean) ManagementFactory.getOperatingSystemMXBean();
    }

    /** ponytail: best-effort parse of /proc/net/dev; Linux only. rx at index 0, tx at index 8. */
    private static Map<String, long[]> readProcNetDev() {
        Map<String, long[]> out = new HashMap<>();
        try (java.io.BufferedReader r = new java.io.BufferedReader(
                new java.io.FileReader("/proc/net/dev"))) {
            String line;
            boolean headerDone = false;
            while ((line = r.readLine()) != null) {
                if (!headerDone) {
                    if (line.contains("|") && line.trim().startsWith("Inter")) {
                        continue;
                    }
                    // second header line is all column names; skip until we see a ':' delimiter line
                    if (line.contains(":")) {
                        headerDone = true;
                    } else {
                        continue;
                    }
                }
                int colon = line.indexOf(':');
                if (colon < 0) {
                    continue;
                }
                String name = line.substring(0, colon).trim();
                String[] fields = line.substring(colon + 1).trim().split("\\s+");
                if (fields.length < 9) {
                    continue;
                }
                out.put(name, new long[]{parseLong(fields[0]), parseLong(fields[8])});
            }
        } catch (Exception e) {
            return Collections.emptyMap();
        }
        return out;
    }

    private static long parseLong(String s) {
        try {
            return Long.parseLong(s);
        } catch (NumberFormatException e) {
            return -1L;
        }
    }
}
