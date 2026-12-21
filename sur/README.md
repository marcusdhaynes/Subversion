# Subversion SUR uniform container (additive sur/**, web untouched)
Live-read 2026-12-21: marcusdhaynes/Subversion HEAD 5cdcfc1, no sur/ on main.
Android applicationId `com.marcusdhaynes.subversion` (existing identity), desktop `com.marcusdhaynes.subversion`.
Derived from CI-green Pheme shell + file chooser/media permissions. Bundle =
prepare.sh web build minus sw.js, schema-2, pin somniel-sur-2026-1, unsigned in CI.
Manifest PROPOSED https://marcusdhaynes.github.io/Subversion/sur/stable.json (not live).
Icon is a PLACEHOLDER solid PNG - replace with app icon before release.
iOS/TV/console: not staged here (Pheme iOS health/canonical TODO; TV leanback off - no use case).
Desktop health/rollback TODO inherited from Pheme. Unsigned artifacts only;
existing keystore signing is a separate approved step. versionCode=commit count
(verify > installed, esp. Tauri-generated).
## Native loss / honesty
Tauri Rust EMPTY shell - no native loss; ffmpeg native never existed (unverified claim dropped). vite.config.ts live-read: NO env defines/keys (base ./ default) - prior secret fear resolved for config, builder secret-scan still hard gate. server.ts/Genkit AI stays server-side: relative /api calls in container UNVERIFIED (likely broken without hosted API base).
## Ship gate
verify API base/hosting + live site (Dec 15 pages failure); versionCode check

Live API check: apiFetch() prepends API_BASE_URL to /api/* (project/translate/database) - value must be confirmed in built dist; not raw relative. Still a first-CI/device gate.
