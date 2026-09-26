/**
 * 创意片头合成（LibTV1.5）：视频帧图 + 片名排版 → 单张片头图（JPEG）。
 * 前端 canvas 模板合成——底部渐变压暗 + 下三分之一居中大字片名 + 细装饰线，
 * 产物是普通图片资产（可作首帧参考/成片封面）。无动画轨：动效片头需要
 * 时间线合成面，本版只落地真实可达的帧图+排版路径。
 */
export async function composeTitleCard(frame: Blob, title: string): Promise<Blob> {
  const bitmap = await createImageBitmap(frame);
  try {
    const out = document.createElement("canvas");
    out.width = bitmap.width;
    out.height = bitmap.height;
    const ctx = out.getContext("2d");
    if (!ctx) throw new Error("canvas 2d 不可用");
    ctx.drawImage(bitmap, 0, 0);

    const w = out.width;
    const h = out.height;
    // 底部 55% 渐变压暗，保证片名在任何画面上可读。
    const scrim = ctx.createLinearGradient(0, h * 0.45, 0, h);
    scrim.addColorStop(0, "rgba(0,0,0,0)");
    scrim.addColorStop(1, "rgba(0,0,0,0.82)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, h * 0.45, w, h * 0.55);

    const fontSize = Math.max(28, Math.round(w * 0.062));
    const centerX = w / 2;
    const baselineY = h * 0.86;
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "rgba(255,255,255,0.96)";
    // canvas 无 CSS letter-spacing：逐字铺开，字距 = 字号 18%，超宽等比缩字号。
    drawSpacedText(ctx, title.trim(), centerX, baselineY, fontSize, w * 0.86);

    // 片名下细装饰线（片头排版件）。
    const lineHalf = Math.min(w * 0.16, 140);
    const lineY = baselineY + fontSize * 0.45;
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = Math.max(1, Math.round(h * 0.002));
    ctx.beginPath();
    ctx.moveTo(centerX - lineHalf, lineY);
    ctx.lineTo(centerX + lineHalf, lineY);
    ctx.stroke();

    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) throw new Error("片头合成失败");
    return blob;
  } finally {
    bitmap.close();
  }
}

/** 逐字居中排版：按字宽+字距累计，整体居中；超宽按 maxWidth 等比缩字号重排。 */
function drawSpacedText(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, fontSize: number, maxWidth: number) {
  const chars = [...text];
  if (!chars.length) return;
  const font = (size: number) => `600 ${size}px "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
  let size = fontSize;
  let spacing = size * 0.18;
  ctx.font = font(size);
  let widths = chars.map((ch) => ctx.measureText(ch).width);
  let total = widths.reduce((sum, width) => sum + width, 0) + spacing * (chars.length - 1);
  if (total > maxWidth && total > 0) {
    size = Math.max(12, Math.floor(size * (maxWidth / total)));
    spacing = size * 0.18;
    ctx.font = font(size);
    widths = chars.map((ch) => ctx.measureText(ch).width);
    total = widths.reduce((sum, width) => sum + width, 0) + spacing * (chars.length - 1);
  }
  let x = cx - total / 2;
  ctx.textAlign = "left";
  chars.forEach((ch, index) => {
    ctx.fillText(ch, x, y);
    x += widths[index]! + spacing;
  });
}
