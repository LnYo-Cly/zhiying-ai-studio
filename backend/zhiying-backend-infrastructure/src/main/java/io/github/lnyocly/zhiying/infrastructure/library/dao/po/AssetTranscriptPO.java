package io.github.lnyocly.zhiying.infrastructure.library.dao.po;

import java.time.Instant;

public class AssetTranscriptPO {

    private String assetId;
    private String model;
    private String language;
    private Double duration;
    /** segments JSONB 原文（[{id,start,end,text,speaker?}]），解析/序列化由 adapter 负责。 */
    private String segments;
    private Instant createdAt;
    private Instant updatedAt;

    public AssetTranscriptPO() {
    }

    public String getAssetId() {
        return assetId;
    }

    public void setAssetId(String assetId) {
        this.assetId = assetId;
    }

    public String getModel() {
        return model;
    }

    public void setModel(String model) {
        this.model = model;
    }

    public String getLanguage() {
        return language;
    }

    public void setLanguage(String language) {
        this.language = language;
    }

    public Double getDuration() {
        return duration;
    }

    public void setDuration(Double duration) {
        this.duration = duration;
    }

    public String getSegments() {
        return segments;
    }

    public void setSegments(String segments) {
        this.segments = segments;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
