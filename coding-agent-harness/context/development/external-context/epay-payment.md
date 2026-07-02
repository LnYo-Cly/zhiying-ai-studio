# 外部服务开发上下文：Trovebox 易支付 / External Development Context: Trovebox EPay

Context Doc Type: external-development-context
Owner: project coordinator
Last Verified: 2026-07-02
Confidence: medium

## Index Links

| Service Profile | Source Pack | Integration Contracts | Last Verified | Confidence |
| --- | --- | --- | --- | --- |
| `coding-agent-harness/context/architecture/service-catalog.md#epay` | N/A - user-owned endpoint | `coding-agent-harness/context/integrations/epay-payment-api.md` | 2026-07-02 | medium |

## Development Use

用户有完整易支付后台，后续微信和支付宝都走同一易支付端点：`https://pay.trovebox.online/`。

本项目里，支付属于后期商业化能力，不进入 M1 一致性垂直切片。现在只保留边界：

- credits 充值、包月、包年会员都通过后端 payment/billing 模块创建订单。
- 前端不直接持有易支付密钥。
- 易支付签名密钥只读取 `EPAY_KEY` 环境变量。
- 支付成功后只通过服务端回调落 `payment_order` 和 `credit_ledger`，不要前端自己给用户加额度。

## Do Not Assume

- 不要把用户提供的密钥写入仓库、日志、前端 bundle 或测试快照。
- 不要在 M1 实现支付；只在 billing milestone 开始。
- 不要只靠同步跳转成功页发 credits；必须以后端异步通知/主动查单为准。
- 不要把会员权益和 credits 余额混成一个字段；余额以 ledger 为准。

## Mocks / Stubs

| Scenario | Stub / Mock | Command or Path | Source Evidence |
| --- | --- | --- | --- |
| Billing not implemented | `NoopBillingMeter` / no-op payment module | future backend | product plan |
| Create payment order | mock order with pending status | future billing tests | user-owned epay endpoint |
| Payment callback | mock signed callback; verify signature before crediting | future billing tests | epay integration contract |

## Cross-Repo Debug Notes

1. Billing milestone 前只维护接口边界，不接真实支付。
2. 实现时先确认易支付的签名算法、同步跳转、异步通知和查单接口。
3. 每笔支付先写 `payment_order`，再写 `credit_ledger`；需要 idempotency key 防重复回调。
4. 支付密钥如曾进入对话或日志，正式上线前轮换。

## Placement Rule

本文件只写知影开发时如何对接用户自有易支付后台。具体 payload、签名、回调和查单契约放 `coding-agent-harness/context/integrations/epay-payment-api.md`。
