# Somniel Login

Canonical source: https://github.com/marcusdhaynes/Somniel/tree/main/public/somniel-login
Runtime panel: https://marcusdhaynes.github.io/Somniel/somniel-login/v1/panel.mjs
Runtime identity: https://marcusdhaynes.github.io/Somniel/somniel-login/v1/identity.mjs

Subversion loads the canonical hosted Somniel Login panel + identity modules at
runtime (always latest, `?load=Date.now()`, no copied implementation, no
version pinning) from `src/somniel/SomnielLogin.tsx`, so future Somniel Login
changes propagate automatically. Google + Telegram are the enabled
providers; the panel grays out the rest.

Additive / Zero Disruption: Subversion previously had no real account login (only a local collaborator name/color profile in localStorage, kept intact); Somniel Login adds the real account sign-in surface alongside it.

OAuth round trip: provider buttons navigate to the Somniel portal callback
with a `#subversion_oauth=1&origin=...&nonce=...&provider=...&challenge=...`
relay request (Seneternal/Marmalade pattern); the portal relay must return
the code to this app as `?subversion_oauth=<nonce>&code=...`, which
`initSomnielLogin()` (called from the app entry point) exchanges via PKCE.
The portal-side relay entry for Subversion lives in the Somniel repo
(`public/somniel-login/account/`) and is required for the round trip to
complete; session restore and the account view work without it once a
session exists. Per-app session key: `subversion.somniel.session.v1`.
