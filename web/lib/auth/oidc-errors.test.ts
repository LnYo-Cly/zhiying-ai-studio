import { expect, test } from "vitest";

import { OIDC_ERROR_FALLBACK, oidcErrorMessage } from "./oidc-errors";

const CONTRACT_CODES = [
  "oidc_state_invalid",
  "oidc_id_token_invalid",
  "oidc_unavailable",
  "oidc_provider_not_found",
  "oidc_code_missing",
  "auth_forbidden",
  "auth_email_unverified",
  "account_not_linked",
  "identity_taken",
  "idp_error",
  "oidc_email_domain_not_allowed",
];

test("契约里的 11 个 oidcError 取值都有专门文案", () => {
  const messages = CONTRACT_CODES.map((code) => oidcErrorMessage(code));
  expect(messages.every((message) => message.length > 0)).toBe(true);
  expect(new Set(messages).size).toBe(CONTRACT_CODES.length);
});

test("未知 oidcError 只显示兜底文案，不回显查询参数原文", () => {
  const unknown = "<script>alert('raw-oidc-error')</script>";
  const message = oidcErrorMessage(unknown);

  expect(message).toBe(OIDC_ERROR_FALLBACK);
  expect(message).not.toContain(unknown);
});

test("没有 oidcError 时不显示错误", () => {
  expect(oidcErrorMessage(undefined)).toBe("");
});
