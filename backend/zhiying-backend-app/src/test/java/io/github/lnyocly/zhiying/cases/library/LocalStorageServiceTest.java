package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.infrastructure.library.storage.LocalStorageService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HexFormat;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LocalStorageServiceTest {

    @TempDir
    Path tempDir;

    @Test
    void storesUsingServerAllocatedPathAndSha256() throws Exception {
        LocalStorageService storage = new LocalStorageService(tempDir.toString());
        StorageService.UploadFile file = new StorageService.UploadFile(
                "asset-bytes".getBytes(), "../../portrait.png", "image/png");

        StorageService.StoredFile stored = storage.store("prj_1", "ast_1", "original", file);

        assertTrue(stored.storageUri().startsWith("storage://projects/prj_1/assets/ast_1/original/"));
        assertEquals(
                HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
                        .digest("asset-bytes".getBytes())),
                stored.checksumSha256()
        );
        assertEquals(1, Files.walk(tempDir).filter(Files::isRegularFile).count());
        assertTrue(Files.walk(tempDir).noneMatch(path -> path.toString().contains("..")));
    }
}
