package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;

import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.Base64;

import javax.imageio.ImageIO;

/**
 * 外部模型内联素材 data URI 的唯一入口：统一尺寸上限与真实 MIME。
 *
 * <p>中转网关对大 base64 不稳（约 330KB 起超时/错误流），超过
 * {@link #LIMIT_BYTES} 的图片缩到最长边 1024 重编码为 JPEG；解码失败或视频/音频
 * 一律原样内联并保留原 MIME。写入边界是「把存储字节交给外部模型」的地方，
 * 因此生图编辑、反推提示词、分镜解析都只调用这里，不再各自拼 data URL。
 */
public final class VisionMediaDataUri {

    /** 内联体积阈值：超过即缩放重编码（与既有 editSourceDataUri 同一规则）。 */
    static final int LIMIT_BYTES = 300 * 1024;

    private static final int MAX_EDGE = 1024;

    private VisionMediaDataUri() {
    }

    /**
     * @param content      存储读出的字节与原始 contentType
     * @param fallbackMime contentType 缺失时按调用场景给出的兜底 MIME（如 video/mp4）
     */
    public static String dataUri(StorageService.StoredContent content, String fallbackMime) {
        byte[] bytes = content.content();
        String mime = content.contentType() == null || content.contentType().isBlank()
                ? fallbackMime : content.contentType().split(";")[0].trim();
        if (mime.startsWith("image/") && bytes.length > LIMIT_BYTES) {
            String compressed = compressToJpeg(bytes);
            if (compressed != null) return compressed;
        }
        return "data:" + mime + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }

    /** 解码失败（ImageIO 不支持的格式）返回 null，由调用方原样内联。 */
    private static String compressToJpeg(byte[] bytes) {
        try {
            BufferedImage image = ImageIO.read(new ByteArrayInputStream(bytes));
            if (image == null) return null;
            double scale = Math.min(1.0, (double) MAX_EDGE / Math.max(image.getWidth(), image.getHeight()));
            // 总是画进 RGB 画布：jpg writer 不接受带 alpha 的图（会写出空字节）；透明处铺白。
            int w = (int) Math.round(image.getWidth() * scale);
            int h = (int) Math.round(image.getHeight() * scale);
            BufferedImage rgb = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
            var g = rgb.createGraphics();
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.setColor(java.awt.Color.WHITE);
            g.fillRect(0, 0, w, h);
            g.drawImage(image, 0, 0, w, h, null);
            g.dispose();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (!ImageIO.write(rgb, "jpg", out) || out.size() == 0) return null;
            return "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(out.toByteArray());
        } catch (Exception ignored) {
            return null;
        }
    }
}
