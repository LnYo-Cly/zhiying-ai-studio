"use client";

import Image from "next/image";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

/**
 * 媒体查看层。用 shadcn Dialog（自带 portal / 遮罩 / ESC / focus trap），
 * 而不是 requestFullscreen —— 后者在 transform 缩放的画布内不可用。
 * 图片按原比例 contain，不裁切。
 */
export function MediaLightbox({ src, kind, onClose }: { src: string; kind: "image" | "video"; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        showCloseButton
        className="max-h-[92vh] w-auto max-w-[92vw] border-0 bg-transparent p-0 shadow-none sm:max-w-[92vw]"
      >
        <DialogTitle className="sr-only">媒体查看</DialogTitle>
        {kind === "video" ? (
          <video src={src} controls autoPlay className="max-h-[92vh] max-w-[92vw] rounded-lg" />
        ) : (
          // 尺寸未知：unoptimized + fill 会要求父容器定高；这里用固有尺寸让浏览器按原比例排版。
          <Image
            src={src}
            alt="媒体放大预览"
            width={0}
            height={0}
            sizes="92vw"
            unoptimized
            className="h-auto max-h-[92vh] w-auto max-w-[92vw] rounded-lg object-contain"
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
