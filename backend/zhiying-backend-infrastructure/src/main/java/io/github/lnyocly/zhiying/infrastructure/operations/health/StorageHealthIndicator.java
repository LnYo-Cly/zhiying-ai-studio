package io.github.lnyocly.zhiying.infrastructure.operations.health;

import io.github.lnyocly.zhiying.infrastructure.library.storage.StorageProperties;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request;

import java.nio.file.Files;
import java.nio.file.Path;

@Component("storage")
public class StorageHealthIndicator implements HealthIndicator {

    private final StorageProperties properties;
    private final ObjectProvider<S3Client> s3Client;

    public StorageHealthIndicator(StorageProperties properties, ObjectProvider<S3Client> s3Client) {
        this.properties = properties;
        this.s3Client = s3Client;
    }

    @Override
    public Health health() {
        if ("s3".equalsIgnoreCase(properties.getType())) {
            return s3Health();
        }
        return localHealth();
    }

    private Health localHealth() {
        Path root = Path.of(properties.getRoot()).toAbsolutePath().normalize();
        try {
            Files.createDirectories(root);
            if (!Files.isWritable(root)) {
                return Health.down().withDetail("root", root.toString()).withDetail("writable", false).build();
            }
            return Health.up().withDetail("root", root.toString()).withDetail("writable", true).build();
        } catch (Exception exception) {
            return Health.down(exception).withDetail("root", root.toString()).build();
        }
    }

    private Health s3Health() {
        StorageProperties.S3 config = properties.getS3();
        try {
            S3Client client = s3Client.getIfAvailable();
            if (client == null) {
                return Health.down()
                        .withDetail("provider", "s3")
                        .withDetail("reason", "s3 client unavailable")
                        .build();
            }
            client.listObjectsV2(ListObjectsV2Request.builder()
                    .bucket(config.getBucket())
                    .maxKeys(1)
                    .build());
            return Health.up()
                    .withDetail("provider", "s3")
                    .withDetail("endpoint", config.getEndpoint())
                    .withDetail("bucket", config.getBucket())
                    .withDetail("operation", "listObjectsV2")
                    .withDetail("pathStyleAccess", config.isPathStyleAccess())
                    .build();
        } catch (Exception exception) {
            return Health.down(exception)
                    .withDetail("provider", "s3")
                    .withDetail("endpoint", config.getEndpoint())
                    .withDetail("bucket", config.getBucket())
                    .build();
        }
    }
}
