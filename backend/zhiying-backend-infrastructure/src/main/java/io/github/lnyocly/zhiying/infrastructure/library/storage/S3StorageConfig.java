package io.github.lnyocly.zhiying.infrastructure.library.storage;

import io.github.lnyocly.zhiying.types.error.ServiceProblem;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.http.apache5.Apache5HttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

import java.net.URI;

@Configuration
@ConditionalOnProperty(prefix = "zhiying.storage", name = "type", havingValue = "s3")
public class S3StorageConfig {

    @Bean
    S3Client zhiyingS3Client(StorageProperties properties) {
        StorageProperties.S3 s3 = properties.getS3();
        return S3Client.builder()
                .endpointOverride(URI.create(required(s3.getEndpoint(), "endpoint")))
                .region(Region.of(blankDefault(s3.getRegion(), "us-east-1")))
                .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create(
                        required(s3.getAccessKey(), "access-key"),
                        required(s3.getSecretKey(), "secret-key")
                )))
                .serviceConfiguration(S3Configuration.builder()
                        .pathStyleAccessEnabled(s3.isPathStyleAccess())
                        .build())
                // UrlConnection 客户端的 100-continue 实现有已知缺陷（SDK 源码自述），对本 RustFS
                // 端点 MB 级 PUT 必现 S3Exception(status 100)；切生产级 Apache5 客户端。
                .httpClientBuilder(Apache5HttpClient.builder()
                        .connectionTimeout(s3.getConnectionTimeout())
                        .socketTimeout(s3.getSocketTimeout()))
                .build();
    }

    @Bean
    S3Presigner zhiyingS3Presigner(StorageProperties properties) {
        StorageProperties.S3 s3 = properties.getS3();
        return S3Presigner.builder()
                .endpointOverride(URI.create(required(s3.getEndpoint(), "endpoint")))
                .region(Region.of(blankDefault(s3.getRegion(), "us-east-1")))
                .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create(
                        required(s3.getAccessKey(), "access-key"),
                        required(s3.getSecretKey(), "secret-key")
                )))
                .serviceConfiguration(S3Configuration.builder()
                        .pathStyleAccessEnabled(s3.isPathStyleAccess())
                        .build())
                .build();
    }

    static String required(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new ServiceProblem(503, "storage_unavailable", "对象存储配置缺失: " + name, true);
        }
        return value.trim();
    }

    private static String blankDefault(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }
}
