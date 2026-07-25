import type { ReactNode } from "react";

export type LegalDocKey = "terms" | "privacy";

export const LEGAL_DOCS: Record<LegalDocKey, { title: string; updatedAt: string; body: ReactNode }> = {
  terms: {
    title: "用户协议",
    updatedAt: "2026-07-25",
    body: (
      <>
        <p>欢迎使用知影。使用本服务即表示你已阅读并同意本协议。</p>
        <section className="space-y-2">
          <h3 className="text-sm font-black text-[#202328]">1. 服务说明</h3>
          <p>知影提供账号、项目、资产沉淀与创作编排能力；生成能力依赖外部模型服务。</p>
        </section>
        <section className="space-y-2">
          <h3 className="text-sm font-black text-[#202328]">2. 账号与安全</h3>
          <p>请妥善保管账号与密码。因保管不善导致的损失由你自行承担。</p>
        </section>
        <section className="space-y-2">
          <h3 className="text-sm font-black text-[#202328]">3. 内容与资产</h3>
          <p>你上传或生成的内容权利归你或合法权利人；不得上传违法侵权内容。</p>
        </section>
        <section className="space-y-2">
          <h3 className="text-sm font-black text-[#202328]">4. 免责</h3>
          <p>本服务按现状提供；因不可抗力或第三方中断导致的损失，在法律允许范围内免责。</p>
        </section>
      </>
    ),
  },
  privacy: {
    title: "隐私政策",
    updatedAt: "2026-07-25",
    body: (
      <>
        <p>本政策说明知影如何收集、使用与保护你的个人信息。</p>
        <section className="space-y-2">
          <h3 className="text-sm font-black text-[#202328]">1. 收集的信息</h3>
          <p>可能包括邮箱、显示名、登录凭证摘要、项目与资产元数据、操作日志，以及你上传的素材。</p>
        </section>
        <section className="space-y-2">
          <h3 className="text-sm font-black text-[#202328]">2. 使用目的</h3>
          <p>用于注册验证、登录态、项目资产存储、安全审计、故障排查与产品改进。</p>
        </section>
        <section className="space-y-2">
          <h3 className="text-sm font-black text-[#202328]">3. 存储与第三方</h3>
          <p>数据保存在你配置的服务环境；邮件、对象存储、外部模型可能由第三方处理。</p>
        </section>
        <section className="space-y-2">
          <h3 className="text-sm font-black text-[#202328]">4. 你的权利</h3>
          <p>你可查询、更正资料，或申请注销与删除相关数据。</p>
        </section>
      </>
    ),
  },
};
