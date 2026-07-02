# 本地启动 / Local Setup

Context Doc Type: local-setup
Owner: project coordinator
Last Verified: 2026-07-02
Confidence: high

## Commands

| Task | Command | Expected Result | Source Evidence | Last Verified | Confidence |
| --- | --- | --- | --- | --- | --- |
| Frontend dev | `npm run dev --prefix web` | Next dev server at `http://localhost:3000` | `web/package.json` | 2026-07-02 | high |
| Frontend build | `npm run build --prefix web` | Next production build succeeds | actual run 2026-07-02 | 2026-07-02 | high |
| Harness check | `harness check --profile target-project .` | Harness check passed; dirty-state warning allowed until initial commit | actual run 2026-07-02 | 2026-07-02 | high |
| Harness status | `harness status --json .` | v2 manifest status; core configured | actual run 2026-07-02 | 2026-07-02 | high |

## Environment

| Variable | Required | Purpose | Source Evidence |
| --- | --- | --- | --- |
| `CHATFIRE_API_KEY` | yes for live generation | Chatfire Bearer token; never commit | `.env.example`, `coding-agent-harness/context/integrations/chatfire-video-api.md` |
| `CHATFIRE_BASE_URL` | optional | Defaults to `https://api.chatfire.cn` if omitted | Chatfire docs, `README.md` |
| `EPAY_BASE_URL` | no until billing milestone | 易支付网关地址，当前记录为 `https://pay.trovebox.online/` | user-provided |
| `EPAY_PID` | no until billing milestone | 易支付商户 ID；不要硬编码 | user-provided |
| `EPAY_KEY` | no until billing milestone | 易支付签名密钥；只放 `.env`，不要提交 | user-provided secret |

## Notes

- `.env` is ignored. Keep only shape/defaults in `.env.example`.
- Do not create `backend/` until a task needs server-side persistence/proxy logic.
