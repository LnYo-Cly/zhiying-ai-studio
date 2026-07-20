package io.github.lnyocly.zhiying.asset.application;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockMultipartFile;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectResponse;

import java.security.MessageDigest;
import java.util.HexFormat;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class S3StorageServiceTest {

    @Test
    void storesUsingPathStyleObjectKeyAndSha256() throws Exception {
        S3Client s3 = mock(S3Client.class);
        when(s3.putObject(any(PutObjectRequest.class), any(RequestBody.class))).thenAnswer(invocation -> {
            RequestBody body = invocation.getArgument(1);
            assertEquals("asset-bytes", new String(body.contentStreamProvider().newStream().readAllBytes()));
            return PutObjectResponse.builder().eTag("etag").build();
        });
        StorageProperties properties = new StorageProperties();
        properties.getS3().setBucket("zhiying-assets-dev");
        S3StorageService storage = new S3StorageService(s3, properties);

        StorageService.StoredFile stored = storage.store(
                "prj_1",
                "ast_1",
                "original",
                new MockMultipartFile("file", "../Portrait.PNG", "image/png", "asset-bytes".getBytes())
        );

        ArgumentCaptor<PutObjectRequest> request = ArgumentCaptor.forClass(PutObjectRequest.class);
        verify(s3).putObject(request.capture(), any(RequestBody.class));
        assertEquals("zhiying-assets-dev", request.getValue().bucket());
        assertTrue(request.getValue().key().startsWith("projects/prj_1/assets/ast_1/original/"));
        assertTrue(request.getValue().key().endsWith(".png"));
        assertEquals("image/png", request.getValue().contentType());
        assertEquals("storage://" + request.getValue().key(), stored.storageUri());
        assertEquals("Portrait.PNG", stored.originalFilename());
        assertEquals(11, stored.sizeBytes());
        assertEquals(
                HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest("asset-bytes".getBytes())),
                stored.checksumSha256()
        );
    }
}
