import type { Metadata } from "next";

import { LegalDoc } from "@/components/legal/legal-doc";

export const metadata: Metadata = {
  title: "用户协议 · 知影",
  description: "知影用户协议",
};

export default function TermsPage() {
  return (
    <LegalDoc title="用户协议" updatedAt="2026-07-25">
      <p>欢迎使用知影。使用本服务即表示你已阅读并同意本协议。</p>
      <section className="space-y-2">
        <h2 className="text-base font-black text-[#202328]">1. 服务说明</h2>
        <p>知影提供账号、项目、资产沉淀与创作编排能力；生成能力依赖外部模型服务。</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-black text-[#202328]">2. 账号与安全</h2>
        <p>请妥善保管账号与密码。因保管不善导致的损失由你自行承担。</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-black text-[#202328]">3. 内容与资产</h2>
        <p>你上传或生成的内容权利归你或合法权利人；不得上传违法侵权内容。</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-black text-[#202328]">4. 免责</h2>
        <p>本服务按现状提供；因不可抗力或第三方中断导致的损失，在法律允许范围内免责。</p>
      </section>
      <p className="text-xs text-[#8f9498]">早期静态版本，正式上线前可替换为法务审定文本。</p>
    </LegalDoc>
  );
}
