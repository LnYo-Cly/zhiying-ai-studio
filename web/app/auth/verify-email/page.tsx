import type { Metadata } from "next";

import { VerifyEmailPage } from "@/components/auth/verify-email-page";

export const metadata: Metadata = {
  title: "邮箱验证 · 知影",
  description: "验证知影账号邮箱。",
};

export default async function EmailVerifyRoute({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[]; returnTo?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const rawReturnTo = Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo;
  return <VerifyEmailPage token={token} returnTo={sanitizeReturnTo(rawReturnTo)} />;
}

function sanitizeReturnTo(value?: string) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f]/.test(value)) {
    return "/projects";
  }
  return value;
}
