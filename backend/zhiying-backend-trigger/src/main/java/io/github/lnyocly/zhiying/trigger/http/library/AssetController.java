package io.github.lnyocly.zhiying.trigger.http.library;

import io.github.lnyocly.zhiying.cases.library.IAssetCase;
import io.github.lnyocly.zhiying.api.library.dto.*;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import cn.dev33.satoken.annotation.SaIgnore;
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

    private final IAssetCase assets;

    public AssetController(IAssetCase assets) {
        this.assets = assets;
    }

    @GetMapping
    public AssetListResponseDTO list(
            @PathVariable String projectId,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String status
    ) {
        return assets.list(projectId, type, status);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public AssetResponseDTO create(
            @PathVariable String projectId,
            @Valid @RequestBody CreateAssetRequestDTO request
    ) {
        return assets.create(projectId, request);
    }

    @GetMapping("/{assetId}")
    public AssetResponseDTO get(@PathVariable String projectId, @PathVariable String assetId) {
        return assets.get(projectId, assetId);
    }

    @PatchMapping("/{assetId}")
    public AssetResponseDTO update(
            @PathVariable String projectId,
            @PathVariable String assetId,
            @Valid @RequestBody UpdateAssetRequestDTO request
    ) {
        return assets.update(projectId, assetId, request);
    }

    /** 五步握手②:客户端 sha256 判重,命中 ready 对象直回 fileId/deliveryUrl(秒传)。 */
    @PostMapping("/{assetId}/files/initiate")
    public InitiateUploadResponseDTO initiateUpload(
            @PathVariable String projectId,
            @PathVariable String assetId,
            @Valid @RequestBody InitiateUploadRequestDTO request
    ) {
        return assets.initiateUpload(projectId, assetId, request);
    }

    /**
     * 五步握手③:字节直传(服务端代理落存储)。
     * 幂等:同 (asset,hash,kind) 重试复用既有引用行。
     */
    @PostMapping(value = "/{assetId}/files", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public AssetFileResponseDTO upload(
            @PathVariable String projectId,
            @PathVariable String assetId,
            @RequestPart("file") MultipartFile file,
            @RequestParam(defaultValue = "original") String kind
    ) {
        return assets.upload(projectId, assetId, kind, file);
    }

    /** 五步握手④⑤:幂等置 ready(按 hash/kind 复用引用行)+ 持久化客户端媒体元数据。 */
    @PostMapping("/{assetId}/files/complete")
    public AssetFileResponseDTO completeUpload(
            @PathVariable String projectId,
            @PathVariable String assetId,
            @Valid @RequestBody CompleteUploadRequestDTO request
    ) {
        return assets.completeUpload(projectId, assetId, request);
    }

    /**
     * 资产内容经 <img> 匿名加载（无法携带 Bearer）。授权由 URL 内 HMAC 签名承担：
     * owner 绑定 + 过期 + 常量时间比较（见 AssetCaseImpl.deliver），与 portal 资产同模型。
     */
    @SaIgnore
    @GetMapping("/{assetId}/files/{fileId}/content")
    public ResponseEntity<byte[]> content(
            @PathVariable String projectId,
            @PathVariable String assetId,
            @PathVariable String fileId,
            @RequestParam long expires,
            @RequestParam String signature
    ) {
        AssetDeliveryResponseDTO delivery = assets.deliver(projectId, assetId, fileId, expires, signature);
        MediaType mediaType;
        try {
            mediaType = delivery.contentType() == null
                    ? MediaType.APPLICATION_OCTET_STREAM
                    : MediaType.parseMediaType(delivery.contentType());
        } catch (IllegalArgumentException exception) {
            mediaType = MediaType.APPLICATION_OCTET_STREAM;
        }
        return ResponseEntity.ok()
                .contentType(mediaType)
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"asset-content\"")
                .body(delivery.content());
    }

    @DeleteMapping("/{assetId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String projectId, @PathVariable String assetId) {
        assets.delete(projectId, assetId);
    }
}
