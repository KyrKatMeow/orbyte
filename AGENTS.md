# Orbyte agent deployment policy

- Treat `beta` as the only deployment target while implementing or reviewing changes.
- Never deploy to production directly. Do not run Wrangler against the production API Worker, apply production D1 migrations, deploy Pages with `--branch main`, push directly to `main`, or change production DNS/custom domains.
- Deploy previews to the `orbytechat` Pages project using branch `beta`. The expected preview alias is `beta.orbytechat.pages.dev`; the friendly beta host is `beta.orbyte.fun` when its custom domain is configured.
- Keep beta APIs and data isolated. Beta Pages routes `/api/*` and `/media/*` through the Pages proxy to `https://beta.api.orbyte.fun`; the `chat-beta` Worker is bound to `orbyte-beta-db` and `orbyte-beta-media`. Never fall back to the production API for beta requests, and never point a beta API Worker at production D1 or production secrets.
- Production promotion is an owner-initiated review from Orbyte Workspace at `https://admin.orbyte.fun`, followed by merging the `beta` → `main` pull request. Read the diff and confirm the beta experience before merging. A merge may publish the release.
- Do not add tokens, passwords, private keys, `.wrangler` state, `.env` files, account data, or production database copies to GitHub.
- Keep `AGENTS.md` and the deployment workflow in sync on GitHub so these rules apply to future agent sessions.
