# Beta and Cloudflare deployments

## Deploy policy

Push Orbyte web changes to `beta` first. The Pages workflow deploys `pages/` to the `orbytechat` Pages preview branch and `workspace-site/` to the `orbyte-workspace` preview branch. It does not deploy the API Worker or run production database migrations. Production Pages are published only when the owner merges a pull request from `beta` into `main`.

Before merging, open `https://beta.orbyte.fun` (or `https://beta.orbytechat.pages.dev`), review the changes, and use **Beta & releases → Review & promote beta** in Orbyte Workspace at `https://admin.orbyte.fun`. That button opens GitHub's branch comparison. The merge is the production approval step.

## GitHub Actions setup

The repository is currently a Cloudflare Pages Direct Upload project (`orbytechat`), not a Git-integrated Pages project. `.github/workflows/deploy-cloudflare.yml` provides the GitHub push-to-deploy path. It installs and exports the shared Expo app from `shared-mobile/` into the generated `pages/rn/` directory before staging Pages; the build output is ignored by Git. Add these repository Actions secrets in GitHub Settings → Secrets and variables → Actions:

- `CLOUDFLARE_API_TOKEN`: scoped to the Orbyte account with Cloudflare Pages edit/deploy permission.
- `CLOUDFLARE_ACCOUNT_ID`: Orbyte's Cloudflare account ID.

After the secrets are present, pushing a `pages/**`, `shared-mobile/**`, or `workspace-site/**` change to `beta` deploys both beta previews. The React Native Web preview is served at `/rn/` on the Orbyte Pages beta host. The current desktop and PWA clients remain in place while the shared client reaches feature parity. Merging a `beta` → `main` pull request deploys the production Pages projects. The workflow never deploys `api.js`, the API Worker, or D1 migrations.

## Beta hostnames

- `beta.orbyte.fun` can alias the `orbytechat` beta branch. `beta.admin.orbyte.fun` can alias the `orbyte-workspace` beta branch. `beta.as.orbyte.fun` needs a product-specific route for the AltStore site before it can alias beta safely.
- `beta.api.orbyte.fun` is served by the separately deployed `chat-beta` Worker, bound to the isolated `orbyte-beta-db` database and `orbyte-beta-media` bucket. The Pages proxy routes beta `/api/*` and `/media/*` traffic there; release Pages continue to use `https://api.orbyte.fun`.
- Keep the beta Worker’s secrets, D1 database, media storage, queues, and other bindings isolated. The Pages GitHub workflow deploys Pages only; it does not deploy the API Worker or run D1 migrations.
- Native iOS and Android binaries need a beta API/base URL build setting before they can use the isolated beta backend. The PWA is usable in iOS Safari/Home Screen and Android Chrome/install mode.
