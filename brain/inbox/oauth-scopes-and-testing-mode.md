---
title: YouTube OAuth scopes, incremental consent and Testing-mode token expiry
type: research
author: Het Chavadia
created: 2026-11-25
tags: [research, oauth, scopes, testing-mode, refresh-token]
status: inbox
sources:
  - url: https://developers.google.com/youtube/data/guides/authentication
    accessed: 2026-11-25
    section: "API scopes table"
  - url: https://developers.google.com/youtube/v3/guides/auth/installed-apps
    accessed: 2026-11-25
  - url: https://developers.google.com/identity/protocols/oauth2#expiration
    accessed: 2026-11-25
  - url: https://developers.google.com/youtube/v3/docs/playlists/insert
    accessed: 2026-11-25
  - url: https://developers.google.com/youtube/v3/docs/playlistItems/insert
    accessed: 2026-11-25
requirements: [FR-10, FR-08, FR-09, NFR-01]
---

# YouTube OAuth scopes, incremental consent and Testing-mode token expiry

## Summary

The SRS asks for read access first and write access as a separate later step (§3.3). Google's docs show two things that shape that: the YouTube scopes are broad, and **incremental authorization is not supported for desktop apps**. So a "separate step" means a second, full sign-in, not a small top-up. Also, while our Google Cloud project is in Testing status, refresh tokens last **7 days**, so the server must handle re-sign-in gracefully, as the project statement already says.

## Key points

**Scopes** (descriptions are Google's wording):

| Scope | What Google says it allows |
| --- | --- |
| `youtube.readonly` | "View your YouTube account." |
| `youtube` | "Manage your YouTube account." |
| `youtube.force-ssl` | "See, edit, and permanently delete your YouTube videos, ratings, comments, and captions." |
| `youtube.upload` | "Manage your YouTube videos." |

- `playlists.insert` and `playlistItems.insert` accept **any one of** `youtube`, `youtube.force-ssl` or `youtubepartner`. The SRS choice of `youtube.force-ssl` is valid, but it is not the only option, and neither listed option is narrow.
- For `videos.list` with `myRating=like`, `subscriptions.list` and `playlists.list` with `mine=true`, the method pages say only "properly authorized request" and name no scope. That `youtube.readonly` is enough is an inference, not stated. (UNVERIFIED)
- The auth guide says to "request the most narrow scope that supports your application's functionality."

**Incremental authorization**

- The installed-apps page says: "Incremental authorization is not supported for installed apps or devices." So `include_granted_scopes` is not available to us.
- Consequence: the write step is a **new full authorization request**, with the complete scope list the user should end up with (for example both `youtube.readonly` and `youtube.force-ssl`), not only the new scope. The user sees the consent screen again.

**Refresh-token lifetime** (Google OAuth overview, "expiration")

- Projects with an external user type and **Testing** status get "a refresh token expiring in 7 days". The only exception is a request limited to name, email and profile scopes, so YouTube scopes are not exempt.
- A refresh token also stops working if the user revokes access, if it is unused for six months, if the account exceeds **100 refresh tokens per client ID** (the oldest is invalidated "without warning"), or if an admin restricts the app.
- The 100-token cap matters for testing: repeated sign-ins during development silently kill older tokens.

**Consent screen and verification**

- A public app using scopes that give access to certain user data "must complete a verification process", and Google shows an "unverified app" screen until then.
- Whether any YouTube scope is formally "sensitive" or "restricted", and the cap on test users in Testing mode, were **not found** on the pages read.

## Relevance to the project

- **[FR-10](../../docs/srs/SRS.md#fr-10--sign-in)**: the server must distinguish "no token", "expired or revoked" (`invalid_grant`) and "too few scopes", and tell the user how to sign in again. A 7-day expiry means this will happen during the demo period.
- **SRS §3.3** wording to revisit: it says write permission is requested "as a separate step". That is still possible, but it is a full re-authorization, and the consent screen will list every scope again. It must explain this to the user (NFR text asks for a plain explanation of each permission).
- **Least privilege vs usability**: asking for `youtube.force-ssl` only when the user wants to create a playlist keeps normal use read-only. The cost is a second sign-in. Decide in the OAuth ADR.
- **Demo risk**: sign in again shortly before each demo. Do not rely on a token from a week earlier.
- **Test users**: in Testing mode only users added to the consent screen can sign in. Add every team member and the demo account.

## Open questions / to verify

- Is `youtube.readonly` enough for liked videos, subscriptions and playlists? Test with real calls (live-API workflow, small budget).
- Are YouTube scopes sensitive or restricted? Check the scope list in the Google Cloud Console consent-screen setup.
- Is there a test-user limit in Testing mode, and what does the unverified-app screen look like for our users?
- Do we request both scopes up front in one sign-in (simpler, but SRS §3.3 wants a separate step) or do two sign-ins? Needs the team's decision, then an ADR and possibly an SRS wording change.

## Related

- [[oauth-pkce-loopback]]
- [[youtube-playlist-write-api]]
- [[stage-1-requirements]]
