"use client";

import { useEffect, useState } from "react";

import { listOidcProviders, oidcAuthorizeHref, type OidcProviderSummary } from "@/lib/auth/oidc-client";

export function SsoLoginOptions({ returnTo }: { returnTo: string }) {
  const [providers, setProviders] = useState<OidcProviderSummary[]>([]);

  useEffect(() => {
    let cancelled = false;
    listOidcProviders()
      .then((items) => {
        if (!cancelled) setProviders(items);
      })
      .catch(() => {
        if (!cancelled) setProviders([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (providers.length === 0) return null;

  return (
    <section data-sso-login-options aria-label="企业 SSO 登录" className="mt-5">
      <div className="flex items-center gap-3 text-xs text-auth-ink-soft before:h-px before:flex-1 before:bg-auth-line-soft after:h-px after:flex-1 after:bg-auth-line-soft">
        或使用企业 SSO
      </div>
      <div className="mt-3 grid gap-2">
        {providers.map((provider) => (
          <a
            key={provider.code}
            href={oidcAuthorizeHref(provider.code, returnTo)}
            className="inline-flex h-10 items-center justify-center rounded-[12px] border border-auth-line bg-white px-4 text-sm font-bold text-auth-ink-muted transition hover:border-auth-line-strong hover:bg-auth-paper-soft hover:text-auth-ink"
          >
            使用 {provider.displayName} 登录
          </a>
        ))}
      </div>
    </section>
  );
}
