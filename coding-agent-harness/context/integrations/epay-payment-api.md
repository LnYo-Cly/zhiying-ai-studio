# API 契约：Trovebox 易支付 / API Contract: Trovebox EPay

Context Doc Type: api-contract
Owner: project coordinator
Last Verified: 2026-07-02
Confidence: medium

## Contract Type

API - user-owned payment gateway for WeChat/Alipay checkout, credits recharge, and membership orders.

## Index Links

| Service Profile | Development Context | Contract Index | Last Verified | Confidence |
| --- | --- | --- | --- | --- |
| `coding-agent-harness/context/architecture/service-catalog.md#epay` | `coding-agent-harness/context/development/external-context/epay-payment.md` | `coding-agent-harness/context/integrations/README.md` | 2026-07-02 | medium |

## Auth

Credentials are environment-only:

| Variable | Meaning | Repo Policy |
| --- | --- | --- |
| `EPAY_BASE_URL` | Payment gateway base URL, currently `https://pay.trovebox.online/` | can be documented |
| `EPAY_PID` | Merchant ID | env only; do not hard-code |
| `EPAY_KEY` | Signing key | secret; never commit |

## Endpoints

Exact paths and parameters are pending confirmation from the user's 易支付 backend docs.

| Method | Path | Purpose | Request Payload | Response Payload | Errors | Source Evidence | Last Verified | Confidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TBD | TBD | Create payment order for credits/monthly/yearly plan | amount, product, out_trade_no, return_url, notify_url, signature | checkout URL or form | invalid signature / amount / merchant | user-provided endpoint | 2026-07-02 | low |
| TBD | TBD | Async payment notify callback | gateway callback params + signature | success/fail ack | duplicate callback / invalid signature | user-provided endpoint | 2026-07-02 | low |
| TBD | TBD | Optional order query | order id / out_trade_no + signature | payment status | not found / pending | user-provided endpoint | 2026-07-02 | low |

## Payload

Billing domain should map payment products into internal orders, not directly into credits:

```text
membership_plan / credit_package
→ payment_order(status=pending)
→ epay checkout
→ signed notify/query confirms paid
→ credit_ledger append or membership_entitlement update
```

Required internal safeguards:

- `out_trade_no` / idempotency key unique.
- Verify signature before changing credits or membership.
- Persist raw callback for audit, but redact secrets.
- Credit changes are append-only ledger rows.

## Errors

- Invalid signature: reject and do not credit.
- Duplicate callback: return success if already processed; do not double-credit.
- Amount mismatch: mark order suspicious, do not credit automatically.
- Timeout/pending: keep order pending and allow query/retry.

## Contract Tests

| Test | Command / Path | Expected Result |
| --- | --- | --- |
| Signature verification rejects tampered callback | future billing test | no ledger row written |
| Duplicate paid callback is idempotent | future billing test | one ledger row only |
| Amount mismatch blocks credit | future billing test | order marked suspicious/failed |
| Monthly/yearly entitlement activation | future billing test | membership row active after paid order |

## Placement Rule

本文件只写支付契约。用户、会员、credits 的领域表设计放后续 billing task；密钥只放 `.env`。
