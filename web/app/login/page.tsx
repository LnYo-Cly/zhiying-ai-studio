import type { Metadata } from "next";

import { AuthPage } from "@/components/auth/auth-page";

export const metadata: Metadata = {
  title: "登录 · 知影",
  description: "登录知影创作工作台。",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[]; oidcError?: string | string[] }>;
}) {
  const params = await searchParams;
  const returnTo = Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo;
  const oidcError = Array.isArray(params.oidcError) ? params.oidcError[0] : params.oidcError;
  return <AuthPage mode="login" returnTo={returnTo} oidcError={oidcError} />;
}
