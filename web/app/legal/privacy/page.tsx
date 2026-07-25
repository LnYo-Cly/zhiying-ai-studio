import type { Metadata } from "next";

import { LegalDoc } from "@/components/legal/legal-doc";
import { LEGAL_DOCS } from "@/lib/zhiying/legal-content";

export const metadata: Metadata = {
  title: "隐私政策 · 知影",
  description: "知影隐私政策",
};

export default function PrivacyPage() {
  const doc = LEGAL_DOCS.privacy;
  return (
    <LegalDoc title={doc.title} updatedAt={doc.updatedAt}>
      {doc.body}
    </LegalDoc>
  );
}
