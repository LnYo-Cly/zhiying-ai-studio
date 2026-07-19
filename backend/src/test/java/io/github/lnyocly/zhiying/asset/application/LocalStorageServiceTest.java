package io.github.lnyocly.zhiying.asset.application;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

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
        MockMultipartFile file = new MockMultipartFile(
                "file",
                "../../portrait.png",
                "image/png",
                "asset-bytes".getBytes()
        );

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
