package io.github.lnyocly.zhiying.asset.api;

import io.github.lnyocly.zhiying.asset.application.AssetService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/projects/{projectId}/assets")
public class AssetController {

    private final AssetService assets;

    public AssetController(AssetService assets) {
        this.assets = assets;
    }

    @GetMapping
    public AssetListResponse list(
            @PathVariable String projectId,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String status
    ) {
        return assets.list(projectId, type, status);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public AssetResponse create(
            @PathVariable String projectId,
            @Valid @RequestBody CreateAssetRequest request
    ) {
        return assets.create(projectId, request);
    }

    @GetMapping("/{assetId}")
    public AssetResponse get(@PathVariable String projectId, @PathVariable String assetId) {
        return assets.get(projectId, assetId);
    }

    @PatchMapping("/{assetId}")
    public AssetResponse update(
            @PathVariable String projectId,
            @PathVariable String assetId,
            @Valid @RequestBody UpdateAssetRequest request
    ) {
        return assets.update(projectId, assetId, request);
    }

    @PostMapping(value = "/{assetId}/files", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public AssetFileResponse upload(
            @PathVariable String projectId,
            @PathVariable String assetId,
            @RequestPart("file") MultipartFile file,
            @RequestParam(defaultValue = "original") String kind
    ) {
        return assets.upload(projectId, assetId, kind, file);
    }

    @DeleteMapping("/{assetId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String projectId, @PathVariable String assetId) {
        assets.delete(projectId, assetId);
    }
}
