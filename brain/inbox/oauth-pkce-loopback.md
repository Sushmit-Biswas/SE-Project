---
title: Google OAuth 2.0 for desktop apps (PKCE and loopback redirect)
type: research
author: Het Chavadia
created: 2026-11-25
tags: [research, oauth, pkce, security, sign-in]
status: inbox
sources:
  - url: https://developers.google.com/identity/protocols/oauth2/native-app
    accessed: 2026-11-25
requirements: [FR-10, NFR-01]
---

# Google OAuth 2.0 for desktop apps (PKCE and loopback redirect)

## Summary

Our server is a desktop-style ("installed") app, so Google's native-app flow applies: open the system browser to Google's consent page, receive the result on a temporary HTTP listener bound to the loopback address on a random free port, and exchange the code for tokens using PKCE. Google no longer supports custom URI schemes or copy-and-paste codes for this client type. This confirms the design already written in SRS §3.3, and it fills in the details we still have to decide.

## Key points

- **Redirect method.** Use `http://127.0.0.1:<port>` (or `[::1]`), where the port is "a random available port". `localhost` works but "may cause issues with client firewalls". The redirect URI must match exactly what is registered. Custom URI schemes ("no longer supported due to the risk of app impersonation") and manual copy/paste are not supported.
- **PKCE.** "Always use PKCE" for desktop clients. The `code_verifier` is 43 to 128 characters from `[A-Za-z0-9-._~]`. `code_challenge = BASE64URL(SHA256(verifier))` with method `S256`. If `code_challenge_method` is left out, Google assumes `plain`, so we must send `S256` explicitly.
- **Endpoints.** Authorize at `https://accounts.google.com/o/oauth2/v2/auth`. Exchange and refresh at `https://oauth2.googleapis.com/token`. Revoke at `https://oauth2.googleapis.com/revoke`.
- **Authorization request parameters.** `client_id`, `redirect_uri`, `response_type=code`, `scope` (space-separated), `code_challenge`, `code_challenge_method`, and `state`. The page lists `state` as needed for CSRF protection and says to validate what comes back.
- **Token exchange.** `client_id`, `code`, `code_verifier`, `grant_type=authorization_code`, `redirect_uri`. `client_secret` is listed as **optional**. The page says desktop apps "are public clients and cannot keep secrets confidential", so a desktop client secret is not a real secret. Treat it as configuration, not a credential to protect, but still keep it out of the repo.
- **Refresh tokens.** "Refresh tokens are always returned for installed applications." Refresh by POSTing `grant_type=refresh_token`. `invalid_grant` on refresh means the user must go through consent again. Revoking either token revokes the pair.
- **Security advice on the page.** Use `state` and PKCE, request minimal scopes and check the scope actually granted in the token response, store tokens somewhere secure and long-lived, and prefer the `Authorization: Bearer` header over query strings because query strings show up in logs. The page does not say "never log tokens", but NFR-01 does.
- **Not covered by the page.** Closing the listener, handling more than one redirect, and a timeout are all left to us.

## Relevance to the project

- **[FR-10](../../docs/srs/SRS.md#fr-10--sign-in)** and SRS [§3.3](../../docs/srs/SRS.md#33-authorization-and-configuration): the SRS design (PKCE, temporary loopback listener on a free port, MCP stays on stdio) matches Google's guidance.
- **Listener rules we must define ourselves** (the OAuth tests in SRS §7.1 already ask for these): bind to loopback only, accept exactly one response, check `state`, show the user a "you can close this tab" page, close the listener afterwards, and give up after a timeout.
- **[NFR-01](../../docs/srs/SRS.md#nfr-01--keep-keys-and-local-data-safe)**: tokens go in the user's local app folder with owner-only permissions, never in the repo, logs or tool results. Never print the authorization URL's `state` or the code to stderr.
- **Stage 2 ADR** (Lane C): OAuth and token storage, including whether the OAuth client ID and secret ship with the app or each user creates their own in Google Cloud.

## Open questions / to verify

- Does a Google "Desktop app" client work without `client_secret` in practice, or does the token endpoint still demand it? The page says optional. Test with a real client before relying on it. (UNVERIFIED)
- The page's parameter list does not include `access_type=offline` or `prompt`, but says a refresh token is always returned for installed apps. Confirm the refresh token actually arrives on every first sign-in, and what we need to do when it does not (for example after a previous consent).
- Access token lifetime is not fixed on the page; read `expires_in` from the response rather than assuming one hour.
- No last-updated date was visible on the page. Re-check before implementation, as SRS §1.4 asks.

## Related

- [[oauth-scopes-and-testing-mode]]
- [[mcp-elicitation-form-mode]]
- [[stage-1-requirements]]
