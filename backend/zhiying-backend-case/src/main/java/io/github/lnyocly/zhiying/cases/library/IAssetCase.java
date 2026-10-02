package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.api.library.dto.AssetFileResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetDeliveryResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetListResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.CompleteUploadRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.CreateAssetRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.InitiateUploadRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.InitiateUploadResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.UpdateAssetRequestDTO;
import org.springframework.web.multipart.MultipartFile;

public interface IAssetCase {
    AssetListResponseDTO list(String projectId, String type, String status);

    AssetResponseDTO create(String projectId, CreateAssetRequestDTO request);

    AssetResponseDTO get(String projectId, String assetId);

    AssetResponseDTO update(String projectId, String assetId, UpdateAssetRequestDTO request);

    AssetFileResponseDTO upload(String projectId, String assetId, String kind, MultipartFile file);

    /** 五步握手②:内容哈希判重——ready 命中直建行回 ready;未命中回 upload_required。 */
    InitiateUploadResponseDTO initiateUpload(String projectId, String assetId, InitiateUploadRequestDTO request);

    /** 五步握手④:幂等完成——对象须 ready,按 (asset,hash,kind) 建行幂等 + 持久化客户端媒体元数据。 */
    AssetFileResponseDTO completeUpload(String projectId, String assetId, CompleteUploadRequestDTO request);

    AssetDeliveryResponseDTO deliver(
            String projectId,
            String assetId,
            String fileId,
            long expires,
            String signature
    );

    void delete(String projectId, String assetId);
}
