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

## Notes

- `.env` is ignored. Keep only shape/defaults in `.env.example`.
- Do not create `backend/` until a task needs server-side persistence/proxy logic.
