"use client";

import { useEffect, useMemo, useRef } from "react";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { inferReferenceImageRatio, reconcileReferenceImageRatio } from "@/lib/zhiying/reference-image-ratio";
import type { ComposerReferenceCard } from "./composer-reference-cards";
import type { ImageSettings } from "./node-local-composer-types";

/** 图片节点未锁定比例时跟随首张上游图片；锁定/移除/切模型后的收敛交给纯函数。 */
export function useReferenceImageRatio({
  imageSettings,
  references,
  pickableNodes,
  assetLibrary,
  allowedRatios,
  disabled,
  onChange,
}: {
  imageSettings: ImageSettings;
  references: ComposerReferenceCard[];
  pickableNodes: WorkflowNode[];
  assetLibrary?: AssetLibrary | null;
  allowedRatios: readonly string[];
  disabled: boolean;
  onChange: (settings: ImageSettings) => void;
}) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const allowedKey = allowedRatios.join("|");
  const inferred = useMemo(
    () => (disabled ? null : inferReferenceImageRatio({ references, pickableNodes, assetLibrary, allowedRatios })),
    // allowedKey 表达比例列表内容；数组每次渲染可能是新引用。
    [allowedKey, assetLibrary, disabled, pickableNodes, references],
  );

  useEffect(() => {
    const next = reconcileReferenceImageRatio(imageSettings, inferred, allowedRatios);
    if (next) onChangeRef.current(next);
  }, [allowedKey, imageSettings, inferred]);
}
