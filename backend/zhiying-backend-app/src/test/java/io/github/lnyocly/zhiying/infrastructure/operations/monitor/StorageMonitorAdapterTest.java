package io.github.lnyocly.zhiying.infrastructure.operations.monitor;

import io.github.lnyocly.zhiying.domain.operations.adapter.port.StorageMonitorPort.StorageSnapshot;
import io.github.lnyocly.zhiying.infrastructure.library.storage.StorageProperties;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.Bucket;
import software.amazon.awssdk.services.s3.model.ListBucketsResponse;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Response;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class StorageMonitorAdapterTest {

    /** ponytail: one load-bearing check — s3 happy path proves health + capped object count. */
    @Test
    void s3SnapshotIsHealthyAndReportsApproxObjectCount() {
        S3Client s3 = mock(S3Client.class);
        when(s3.listBuckets()).thenReturn(ListBucketsResponse.builder()
                .buckets(Bucket.builder().name("zhiying-assets-dev").creationDate(Instant.parse("2026-01-02T03:04:05Z")).build())
                .build());
        when(s3.listObjectsV2(any(ListObjectsV2Request.class)))
                .thenReturn(ListObjectsV2Response.builder().keyCount(42).build());

        @SuppressWarnings("unchecked")
        ObjectProvider<S3Client> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(s3);

        StorageProperties properties = new StorageProperties();
        properties.setType("s3");

        StorageSnapshot snapshot = new StorageMonitorAdapter(properties, provider).snapshot();

        assertEquals("s3", snapshot.type());
        assertTrue(snapshot.healthy());
        assertNull(snapshot.message());
        assertEquals(1, snapshot.buckets().size());
        assertEquals("zhiying-assets-dev", snapshot.buckets().get(0).name());
        assertEquals(42, snapshot.buckets().get(0).objectCountApprox());
    }

    @Test
    void s3SnapshotUnhealthyWhenClientMissing() {
        @SuppressWarnings("unchecked")
        ObjectProvider<S3Client> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(null);
        StorageProperties properties = new StorageProperties();
        properties.setType("s3");

        StorageSnapshot snapshot = new StorageMonitorAdapter(properties, provider).snapshot();

        assertEquals("s3", snapshot.type());
        assertEquals(false, snapshot.healthy());
        assertEquals("s3 client unavailable", snapshot.message());
    }
}
