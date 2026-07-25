import type { Metadata } from "next";

import { LegalDoc } from "@/components/legal/legal-doc";

export const metadata: Metadata = {
  title: "隐私政策 · 知影",
  description: "知影隐私政策",
};

export default function PrivacyPage() {
  return (
    <LegalDoc title="隐私政策" updatedAt="2026-07-25">
      <p>本政策说明知影如何收集、使用与保护你的个人信息。</p>
      <section className="space-y-2"><h2 className="text-base font-black text-[#202328]">1. 收集的信息</h2><p>可能包括邮箱、显示名、登录凭证摘要、项目与资产元数据、操作日志，以及你上传的素材。</p></section>
      <section className="space-y-2"><h2 className="text-base font-black text-[#202328]">2. 使用目的</h2><p>用于注册验证、登录态、项目资产存储、安全审计、故障排查与产品改进。</p></section>
      <section className="space-y-2"><h2 className="text-base font-black text-[#202328]">3. 存储与第三方</h2><p>数据保存在你配置的服务环境；邮件、对象存储、外部模型可能由第三方处理。</p></section>
      <section className="space-y-2"><h2 className="text-base font-black text-[#202328]">4. 你的权利</h2><p>你可查询、更正资料，或申请注销与删除相关数据。</p></section>
      <p className="text-xs text-[#8f9498]">早期静态版本，正式上线前可替换为法务审定文本。</p>
    </LegalDoc>
  );
}
