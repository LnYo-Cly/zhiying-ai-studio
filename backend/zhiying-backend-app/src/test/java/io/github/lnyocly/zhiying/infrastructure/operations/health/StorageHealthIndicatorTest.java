package io.github.lnyocly.zhiying.infrastructure.operations.health;

import io.github.lnyocly.zhiying.infrastructure.library.storage.StorageProperties;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.Status;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Response;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StorageHealthIndicatorTest {

    @Test
    void checksS3BucketWithListObjectsV2() {
        S3Client s3 = mock(S3Client.class);
        when(s3.listObjectsV2(org.mockito.ArgumentMatchers.any(ListObjectsV2Request.class)))
                .thenReturn(ListObjectsV2Response.builder().build());
        @SuppressWarnings("unchecked")
        ObjectProvider<S3Client> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(s3);
        StorageProperties properties = new StorageProperties();
        properties.setType("s3");
        properties.getS3().setEndpoint("https://oss.trovebox.online");
        properties.getS3().setBucket("zhiying-assets-dev");

        Health health = new StorageHealthIndicator(properties, provider).health();

        ArgumentCaptor<ListObjectsV2Request> request = ArgumentCaptor.forClass(ListObjectsV2Request.class);
        verify(s3).listObjectsV2(request.capture());
        assertEquals(Status.UP, health.getStatus());
        assertEquals("zhiying-assets-dev", request.getValue().bucket());
        assertEquals(1, request.getValue().maxKeys());
        assertEquals("listObjectsV2", health.getDetails().get("operation"));
    }
}
