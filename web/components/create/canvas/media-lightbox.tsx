"use client";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DeliveryImage, DeliveryVideo } from "@/components/canvas/asset-delivery-media";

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
          <DeliveryVideo src={src} controls autoPlay className="max-h-[92vh] max-w-[92vw] rounded-lg" />
        ) : (
          <DeliveryImage src={src} alt="媒体放大预览" className="h-auto max-h-[92vh] w-auto max-w-[92vw] rounded-lg object-contain" />
        )}
      </DialogContent>
    </Dialog>
  );
}
