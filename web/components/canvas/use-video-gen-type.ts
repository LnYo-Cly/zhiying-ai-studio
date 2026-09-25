"use client";

import { useEffect, useRef, useState } from "react";
import type { VideoGenerationType } from "@/lib/zhiying/workflow-model";
import type { GEN_TYPES } from "./node-local-composer-types";

/**
 * 视频生成方式状态（G12）：模型能力归一化 + 接入上游图片引用时自动切
 * 「图生视频」并提示；用户手选后不再覆盖（touched 直到换节点才复位）。
 */
export function useVideoGenType(
  isVideo: boolean,
  generationTypes: typeof GEN_TYPES,
  hasImageRef: boolean,
) {
  const [genType, setGenType] = useState<VideoGenerationType>("text-to-video");
  const [genTypeHint, setGenTypeHint] = useState<string | null>(null);
  const touchedRef = useRef(false);

  useEffect(() => {
    if (!generationTypes.some((type) => type.value === genType)) {
      setGenType(generationTypes[0]?.value ?? "text-to-video");
    }
  }, [genType, generationTypes]);

  useEffect(() => {
    if (!isVideo || touchedRef.current) return;
    if (hasImageRef && genType === "text-to-video" && generationTypes.some((type) => type.value === "image-to-video")) {
      setGenType("image-to-video");
      setGenTypeHint("已接入参考图，生成方式切换为图生视频");
    }
  }, [genType, generationTypes, hasImageRef, isVideo]);

  const setGenTypeManual = (value: VideoGenerationType) => {
    touchedRef.current = true;
    setGenTypeHint(null);
    setGenType(value);
  };
  const resetGenType = () => {
    touchedRef.current = false;
    setGenTypeHint(null);
    setGenType("text-to-video");
  };
  return { genType, setGenType: setGenTypeManual, genTypeHint, resetGenType };
}
