import type { Metadata } from "next";

import { LegalDoc } from "@/components/legal/legal-doc";
import { LEGAL_DOCS } from "@/lib/zhiying/legal-content";

export const metadata: Metadata = {
  title: "用户协议 · 知影",
  description: "知影用户协议",
};

export default function TermsPage() {
  const doc = LEGAL_DOCS.terms;
  return (
    <LegalDoc title={doc.title} updatedAt={doc.updatedAt}>
      {doc.body}
    </LegalDoc>
  );
}
