package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.port.VideoPosterPort;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.LibraryObjectRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.LibraryObjectEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * 视频海报帧启动回填（与 {@link io.github.lnyocly.zhiying.cases.billing.BillingProvisioner}
 * 同一模式）：每次启动扫描 preview_uri 为空的现存视频资产，抽首帧写 preview 文件并回填。
 * 只挑 preview_uri IS NULL 的行，天然幂等；上次中断的部分下次启动继续。
 *
 * <p>ffmpeg 抽帧按秒计，同步执行会拖慢就绪探针，因此回填主体跑在 daemon 线程上，
 * 进程退出自动收尾，剩余行下次启动再补。
 */
@Component
public class VideoPosterBackfill implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(VideoPosterBackfill.class);
    private static final int PAGE_SIZE = 50;
    private static final String POSTER_FILENAME = "poster.jpg";
    private static final String POSTER_CONTENT_TYPE = "image/jpeg";

    private final AssetRepository assets;
    private final AssetFileRepository files;
    private final LibraryObjectRepository objects;
    private final StorageService storage;
    private final VideoPosterPort poster;

    public VideoPosterBackfill(AssetRepository assets, AssetFileRepository files,
                               LibraryObjectRepository objects,
                               StorageService storage, VideoPosterPort poster) {
        this.assets = assets;
        this.files = files;
        this.objects = objects;
        this.storage = storage;
        this.poster = poster;
    }

    @Override
    public void run(String... args) {
        Thread worker = new Thread(this::backfill, "video-poster-backfill");
        worker.setDaemon(true);
        worker.start();
    }

    /**
     * 回填主体（同步、幂等）：返回本次成功补帧的资产数；测试直接调用。
     * 一页全部失败即停止，避免源文件损坏的行造成空转。
     */
    public int backfill() {
        if (poster == null || !poster.available()) {
            log.info("video poster backfill: ffmpeg unavailable, skipped");
            return 0;
        }
        int done = 0;
        while (true) {
            List<AssetEntity> batch;
            try {
                batch = assets.listVideoMissingPreview(PAGE_SIZE);
            } catch (Exception exception) {
                log.warn("video poster backfill: cannot list assets: {}", exception.toString());
                break;
            }
            if (batch.isEmpty()) {
                break;
            }
            int progressed = 0;
            for (AssetEntity asset : batch) {
                if (backfillOne(asset)) {
                    progressed++;
                }
            }
            done += progressed;
            if (progressed == 0) {
                log.warn("video poster backfill: page made no progress, deferring remaining rows");
                break;
            }
        }
        if (done > 0) {
            log.info("video poster backfill: {} video asset(s) got poster frames", done);
        }
        return done;
    }

    /**
     * 单资产补帧：源视频 → 抽帧 → preview 文件行 → 条件写 preview_uri。
     * 文件行先写、preview_uri 后写：中途崩溃遗留的 preview 文件行仍可用，而
     * preview_uri 保持 null 时下次启动会重扫重试。
     */
    private boolean backfillOne(AssetEntity asset) {
        if (asset.getStorageUri() == null || asset.getStorageUri().isBlank()) {
            return false;
        }
        try {
            byte[] frame = poster.extractFirstFrame(storage.read(asset.getStorageUri()).content());
            StorageService.StoredFile stored = storage.store(asset.getProjectId(), asset.getId(), "preview",
                    new StorageService.UploadFile(frame, POSTER_FILENAME, POSTER_CONTENT_TYPE));
            LibraryObjectEntity object = objects.upsertEnsureReady(new LibraryObjectEntity(
                    stored.checksumSha256(), stored.storageUri(), stored.sizeBytes(),
                    stored.contentType(), LibraryObjectEntity.STATUS_READY, Instant.now()));
            Instant now = Instant.now();
            AssetFileEntity file = new AssetFileEntity(
                    "asf_" + UUID.randomUUID(),
                    asset.getId(),
                    "preview",
                    object.getStorageUri(),
                    stored.checksumSha256(),
                    stored.sizeBytes(),
                    stored.originalFilename(),
                    stored.contentType(),
                    now
            );
            file.setObjectHash(object.getContentHash());
            files.insert(file);
            return assets.updatePreviewUriIfAbsent(asset.getId(), object.getStorageUri(), now) == 1;
        } catch (Exception exception) {
            log.warn("video poster backfill: asset {} failed: {}", asset.getId(), exception.toString());
            return false;
        }
    }
}
