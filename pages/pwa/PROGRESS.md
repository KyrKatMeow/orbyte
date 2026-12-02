# Native iOS parity work

This folder is a new PWA. It is not the production mobile entry point yet.
Check each feature against the current SwiftUI app and its actual API contract,
then verify the interaction in both iOS Safari and Android Chrome.

- [ ] Authentication: login, signup, CAPTCHA, MFA, passkeys, reset, account switch, recovery.
- [ ] Servers: create, join, discovery, member onboarding, basic settings, channel and category creation, channel/category editing and deletion, server deletion, searchable member lists with kick/ban actions, role creation/edit/delete/assignment/reordering, channel permission overwrites, joining requirements, invites, notifications and boosts are implemented; more settings remain. Authenticated checks are still needed.
- [ ] Conversations: history, refresh, attachments, editing, replies, reactions, forum posts, calendar events, polls and threads are implemented; rich content and more conversation controls remain. These flows need authenticated end-to-end checks.
- [ ] Friends, friend/message requests, expanded profile editing, private Saved Messages settings, QR display/share/save and PWA add links are implemented; wallet guidance explains that Orbyte does not yet issue signed Wallet passes.
- [ ] Message reporting and personal reminders now use the same backend endpoints as the native app; reports have a PWA form and reminders can be created from a message or the profile tab. Authenticated end-to-end checks remain.
- [ ] Voice calling: outgoing and incoming calls, voice channels, media, signaling, mute, audio and cleanup are implemented; live two-device interoperability and mobile background behavior remain unverified.
- [ ] Feed, post/story creation, likes, comments, deletion, followed sources, channel messages, server recaps and Wrapped have basic PWA flows; profiles, media behavior and authenticated end-to-end checks remain.
- [ ] Map and explicit timed current-location sharing are implemented; continuous updates, selected audiences, place search and suggestions remain.
- [ ] Profile editing, password and email changes, security, passkeys, recovery, preferences, support, rewards and applicable staff tools are implemented; remaining account, safety, rewards, support and admin coverage needs auditing.
- [ ] iOS 18 style across all screens, accessible controls and responsive layout.
- [ ] Installation prompt, manifest, shell caching and platform-specific guidance.
- [ ] Notification permission, push registration and conversation deep links are implemented; real-device delivery and notification behavior need verification.
- [ ] Verify on iOS and Android; verify authenticated flows, error recovery and offline behavior.
- [ ] Deploy only after the new app is ready to replace the current mobile entry point.

Foundation in progress: account bootstrap, login/signup challenge, MFA code,
basic server/DM/friends/feed views, replies, message editing/deletion, reactions,
file upload/download, paginated history, profile text editing, Wrapped display
and sharing, password reset, account security, passkeys, notifications, server
discovery, a friend map, install guidance and QR display. Focused unit checks cover WebAuthn serialization,
notification targeting, message payloads and call signaling/cleanup.
These are not yet verified end to end. The QR library is bundled in this folder.
Calls require the PWA to be open
and need real device testing. This browser stores the active PWA session and optional
saved account sessions in origin-local storage; it has no Keychain access.

Latest beta work fixes the beta consent startup exception, improves platform-specific
PWA installation guidance and delayed Android install prompts, supports QR export
from both canvas and image renderers, adds message reports and personal reminders,
brings channel/category administration and server deletion into the PWA, and adds
member search with moderation actions and role permissions/assignment. It also adds
channel-level permission overrides for supported role/member targets with server
permission-bit limits and backend hierarchy validation, plus owner/manager controls
for minimum joining account age and verified-email requirements. Role order controls
submit sequential position updates with rollback attempts on failure. These flows
are not yet authenticated end-to-end checked on real devices. The PWA now has
avatar/banner uploads, profile theme controls, username changes, message request
accept/decline, Saved Messages customization, password/email changes, account
switching for up to eight saved sessions and a sign-out-all-other-sessions action.

## Beta rollout

- The Pages `beta` branch routes its web entry points to this PWA for desktop browsers, iOS Safari/Home Screen, and Android Chrome/install mode.
- Beta clients display a red warning banner. The first signed-in visit shows the beta warning and records acceptance in local storage keyed by account on that device.
- Beta is currently a frontend preview that still uses the production API. Beta accounts and writes therefore reach production data; do not use real or sensitive data for beta-only experiments.
- The separate `beta.api.orbyte.fun` Worker and isolated database are not configured. Native iOS/Android beta builds also need an explicit beta API/base URL.
- Cloudflare's `beta.orbytechat.pages.dev` and `beta.orbyte-workspace.pages.dev` previews are available. Friendly custom domains still need to be attached as branch aliases in Cloudflare.

The PWA now loads published account surveys, allows a seven-day snooze, validates and submits answers, and shows a confirmation screen. Social coverage now includes suggested friends, sent and received requests, public profile cards with profile links and mutual servers, report actions, and block/unblock controls. API authorization and profile visibility remain enforced by the existing backend. These interactions still need authenticated device verification.

Account Safety now has a client view for standing level/score, active and expired violations, prior appeals, and submitted reports. Appeal submission uses the backend CAPTCHA challenge and the existing per-violation appeal route. This flow must still be checked with an authenticated account, including restricted-account behavior.

The PWA Help & Support center now lists a user's authenticated support requests, creates new account-linked requests, loads request conversations, sends replies, and searches published help articles. Staff tooling remains hidden from regular accounts and follows the backend's support-session authorization.

Location sharing now mirrors the native audience model: all accepted friends or a selected friend list, with one hour through eight hours or until sharing is stopped. The saved audience and recipients are read back from the existing location settings endpoint; friend eligibility remains validated by the API.

Profile editing now manages up to ten links with the backend's supported provider types, HTTPS and host validation, visibility controls, ordering, and deletion. Public profile cards display each visible link's configured text.

The PWA Messages tab can create group DMs from two to nine accepted friends and an optional name. Group DMs can be opened and renamed by their owner using the existing routes. Direct calls are shown only for one-to-one DMs because the current call API does not provide group-DM calling.

Map coverage now includes place search via the existing OpenStreetMap-backed endpoint, community nearby suggestions and visit counts, photo lists, and JPG/PNG/WebP photo uploads within the backend's 8 MB limit. Friend-location sharing remains opt-in and audience-limited.

Server search now mirrors the native search flow for accessible messages and members. Message search supports a channel filter, and opening a result loads its timestamp context and highlights the matching message. Search results stay within the selected server and use the backend's channel visibility checks.

The PWA rewards hub now connects the Diamond wallet, daily claim, built-in and creator cosmetic catalog, cosmetic ownership/equipping, classic frame and badge shop, quests, Orbyte Plus checkout, Diamond-funded 7-day Plus passes, Plus gift links, and Diamond gifting to friends. Spend, checkout, gift, and revoke actions require a confirmation; Plus checkout URLs are restricted to HTTPS Whop hosts. Rewards appear in the You tab. API responses and authorization remain authoritative. These account flows still need authenticated end-to-end checks on iOS Safari and Android Chrome.

Recurring Plus subscribers can turn renewal off at the end of the billing period or resume it from the PWA. Both actions confirm intent first and call the existing subscription management endpoints.

Orbyte owners and admins now see an Activity Logs entry in the PWA's You tab. It reads the protected admin activity-log endpoint, displays actor/account/channel/server context and structured details, supports exact event filtering, and can page to older records. Both the UI affordance and backend enforce administrator access.

Plus gift links opened on mobile now route to the PWA, show a public gift preview before sign-in, and resume the same gift after login so the recipient can redeem it from iOS Safari or Android Chrome. Gift owners can edit the note, copy the link, and revoke an unclaimed gift. The Wrapped view can also send the recap directly to a selected DM. These remain unverified with live accounts.

PWA API requests now time out after 20 seconds by default (90 seconds for multipart/blob uploads), so a stalled bootstrap reaches the existing retry screen instead of leaving the startup indicator spinning indefinitely. Caller cancellation still passes through unchanged.

