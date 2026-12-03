# Orbyte Workspace

A separate Cloudflare Pages app intended for https://admin.orbyte.fun. It uses the existing Orbyte API Worker and D1/R2 bindings. The app does not create duplicate administrator credentials: it signs in through Orbyte’s current username/password, login CAPTCHA, and session APIs, then allows only active owner and admin roles. The API independently checks that role on every Workspace request.

## Current working features

- Secure administrator sign-in through the existing Orbyte login and CAPTCHA endpoints.
- Server-verified Workspace access and sign-out.
- Live dashboard counts from Orbyte accounts, communities, administrator roles, and Workspace Drive metadata.
- Read-only, paginated account directory.
- Combined Workspace and existing Orbyte activity logs.
- Shared administrator Drive with folders, upload, download, rename, star, Trash, and restore.
- Maximum upload size of 25 MiB enforced by both the browser and API. Files are stored in the existing MEDIA R2 bucket; file bytes are not stored in D1.
- Internal text documents with autosave and optimistic version checks.
- Basic spreadsheets with 30 × 12 cells, formula support for SUM, AVERAGE, MIN, MAX, and COUNT, plus CSV export.
- Light/dark themes and responsive navigation.
- Owner-only administrator role changes for existing Orbyte accounts, using the existing Orbyte staff hierarchy; owner accounts cannot be assigned through the API.
- Owner-only administrator session revocation and password reset through existing protected account APIs. Password resets require the owner’s current password.

Workspace item metadata, document versions, and Workspace audit entries are created idempotently in D1 on first use. The D1 tables are workspace_items, workspace_item_versions, and workspace_audit_logs.

## Current limits

This is an internal first release, not a full Google Workspace replacement yet. Docs currently stores plain text; Sheets currently has one sheet and CSV export but no import. File sharing is organization-wide among active Orbyte admins. Mail status only reports whether the existing Resend sending key is configured; it does not claim to provide receiving inboxes, aliases, or shared mailbox hosting. Calendar, Slides, Notes, Tasks, Forms, Contacts, and per-item permission controls are not implemented. The account directory is read-only; suspension and moderation remain in the existing Orbyte admin tools.

Do not add a new administrator credential store or expose API tokens in this static app. Use the current Orbyte owner/admin roles and role-assignment checks. Keep the https://admin.orbyte.fun origin in the API CORS allowlist.

## Deploy

From this directory, after the API Worker change is deployed:

    npx wrangler pages project create orbyte-workspace --production-branch main
    npx wrangler pages deploy . --project-name orbyte-workspace --branch main --commit-message "Initial Orbyte Workspace"

If the project already exists, omit the create command. Attach admin.orbyte.fun to the orbyte-workspace Pages project in Cloudflare Pages custom domains and ensure its DNS record is active. The browser calls https://api.orbyte.fun; no Cloudflare or Resend secret is shipped to the client.

Deploy the API Worker from the repository root with:

    npx wrangler deploy --config wrangler.api.jsonc

No extra D1 migration or R2 bucket is needed: the app uses the existing orbyte-db database and orbyte-chat-media bucket binding. New environment variables are not required. Resend remains optional and is only surfaced as configured/not configured.
