package io.github.lnyocly.zhiying.asset.application;

import io.github.lnyocly.zhiying.common.api.ApiProblem;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;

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
                .httpClientBuilder(UrlConnectionHttpClient.builder()
                        .connectionTimeout(s3.getConnectionTimeout())
                        .socketTimeout(s3.getSocketTimeout()))
                .build();
    }

    static String required(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "storage_unavailable", "对象存储配置缺失: " + name, true);
        }
        return value.trim();
    }

    private static String blankDefault(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }
}
