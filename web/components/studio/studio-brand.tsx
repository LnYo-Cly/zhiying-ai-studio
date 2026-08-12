import Image from "next/image";
import Link from "next/link";

export function StudioBrand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="inline-flex shrink-0 items-center gap-2 text-white" aria-label="知影首页">
      <Image src="/brand/zhiying-logo.svg" alt="" width={compact ? 30 : 32} height={compact ? 30 : 32} priority />
      {!compact ? <span className="text-[17px] font-black tracking-[-0.04em]">知影</span> : null}
    </Link>
  );
}
