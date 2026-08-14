package io.github.lnyocly.zhiying.infrastructure.operations.monitor;

import io.github.lnyocly.zhiying.domain.operations.adapter.port.StorageMonitorPort;
import io.github.lnyocly.zhiying.infrastructure.library.storage.StorageProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.Bucket;
import software.amazon.awssdk.services.s3.model.ListBucketsResponse;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request;

import java.nio.file.FileStore;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/**
 * Read-only storage telemetry. Mirrors {@code StorageHealthIndicator}'s access pattern:
 * the same {@link StorageProperties} bean + the conditional {@link S3Client} via
 * {@link ObjectProvider}. Never uploads/downloads — only list/head reads.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class StorageMonitorAdapter implements StorageMonitorPort {

    private final StorageProperties properties;
    private final ObjectProvider<S3Client> s3Client;

    @Override
    public StorageSnapshot snapshot() {
        if ("s3".equalsIgnoreCase(properties.getType())) {
            return s3Snapshot();
        }
        return localSnapshot();
    }

    private StorageSnapshot localSnapshot() {
        String root = properties.getRoot();
        try {
            Path path = Path.of(root).toAbsolutePath().normalize();
            Files.createDirectories(path);
            FileStore store = Files.getFileStore(path);
            long total = store.getTotalSpace();
            long usable = store.getUsableSpace();
            long free = total - usable;
            double usedPercent = total > 0 ? ((double) (total - usable) / total) * 100d : -1d;
            return new StorageSnapshot("local", true, null,
                    new LocalDiskInfo(path.toString(), total, usable, free, usedPercent), null);
        } catch (Exception e) {
            log.warn("local storage probe failed: {}", e.toString());
            return new StorageSnapshot("local", false, null, null, e.getMessage());
        }
    }

    private StorageSnapshot s3Snapshot() {
        try {
            S3Client client = s3Client.getIfAvailable();
            if (client == null) {
                return new StorageSnapshot("s3", false, null, null, "s3 client unavailable");
            }
            ListBucketsResponse response = client.listBuckets();
            List<Bucket> buckets = response.buckets();
            List<BucketInfo> infos = new ArrayList<>(buckets.size());
            for (Bucket bucket : buckets) {
                infos.add(new BucketInfo(
                        bucket.name(),
                        bucket.creationDate(),
                        approxObjectCount(client, bucket.name())
                ));
            }
            // ponytail: healthy = listBuckets succeeded and returned at least one bucket.
            return new StorageSnapshot("s3", !infos.isEmpty(), infos, null, null);
        } catch (Exception e) {
            log.warn("s3 storage probe failed: {}", e.toString());
            return new StorageSnapshot("s3", false, null, null, e.getMessage());
        }
    }

    /** Capped at 1000 keys; -1 if the listing fails. Best-effort, never propagates. */
    private static long approxObjectCount(S3Client client, String bucket) {
        try {
            return client.listObjectsV2(ListObjectsV2Request.builder()
                            .bucket(bucket)
                            .maxKeys(1000)
                            .build())
                    .keyCount();
        } catch (Exception e) {
            log.debug("object count listing failed for {}: {}", bucket, e.toString());
            return -1L;
        }
    }
}
