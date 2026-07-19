package io.github.lnyocly.zhiying.ops.health;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.stereotype.Component;

import java.nio.file.Files;
import java.nio.file.Path;

@Component("storage")
public class StorageHealthIndicator implements HealthIndicator {

    private final Path root;

    public StorageHealthIndicator(@Value("${zhiying.storage.root:storage}") String root) {
        this.root = Path.of(root).toAbsolutePath().normalize();
    }

    @Override
    public Health health() {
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
}
