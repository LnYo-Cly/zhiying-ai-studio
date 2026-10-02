package io.github.lnyocly.zhiying.api.library.dto;

/**
 * 上传握手 initiate 应答:ready=对象已存在（秒传，fileId/deliveryUrl 已给）;
 * upload_required=需继续 PUT 字节再 complete。
 */
public record InitiateUploadResponseDTO(
        String status,
        String fileId,
        String deliveryUrl
) {
    public static InitiateUploadResponseDTO ready(String fileId, String deliveryUrl) {
        return new InitiateUploadResponseDTO("ready", fileId, deliveryUrl);
    }

    public static InitiateUploadResponseDTO uploadRequired() {
        return new InitiateUploadResponseDTO("upload_required", null, null);
    }
}
