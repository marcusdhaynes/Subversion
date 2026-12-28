// Somniel Login — additive sign-in surface for Subversion.
//
// The login UI and identity logic are NOT copied into this app. Both are
// loaded at runtime from the canonical hosted Somniel Login modules, always
// latest (?load=Date.now(), no version pinning), so any future Somniel Login
// change propagates to Subversion automatically:
//   https://marcusdhaynes.github.io/Somniel/somniel-login/v1/panel.mjs
//   https://marcusdhaynes.github.io/Somniel/somniel-login/v1/identity.mjs
//
// Zero Disruption: this is additive. Subversion previously had no real account login (only a local collaborator name/color profile in localStorage, kept intact); Somniel Login adds the real account sign-in surface alongside it.
// If the canonical modules cannot load, the panel area shows a graceful
// message and the rest of the app keeps working exactly as before.
//
// OAuth flow (same pattern as Seneternal/Marmalade/MeTABolic): the provider
// button stores a PKCE verifier + nonce, then navigates to the Somniel
// portal callback with a #subversion_oauth=1 relay request. The portal relay
// runs the provider OAuth against the allowlisted callback and returns the
// code to this app as ?subversion_oauth=<nonce>&code=..., which
// initSomnielLogin() exchanges on boot. NOTE: the portal-side relay entry
// for Subversion must exist in the Somniel repo for the round trip to
// complete (see SOMNIEL_LOGIN.md in this repo).
import React, { useEffect, useRef, useState } from 'react';

const PANEL_URL = 'https://marcusdhaynes.github.io/Somniel/somniel-login/v1/panel.mjs';
const IDENTITY_URL = 'https://marcusdhaynes.github.io/Somniel/somniel-login/v1/identity.mjs';
const CALLBACK = 'https://marcusdhaynes.github.io/Somniel/somniel-login/account/';
const SESSION_KEY = 'subversion.somniel.session.v1';
const PENDING_KEY = 'subversion.oauth.pending.v1';
const RETURN_PARAM = 'subversion_oauth';
const OWNER_APP_ID = 'subversion-pages';
const OWNER_CALLBACK = 'https://marcusdhaynes.github.io/Subversion/';
const OWNER_MODULES = 'https://marcusdhaynes.github.io/Somniel/somniel-login/v1/';

type AnyModule = Record<string, any>;

let modulesPromise: Promise<{ panel: AnyModule; identityApi: AnyModule }> | null = null;
let identity: any = null;
let somnielUser: any = null;
let authError = '';
let initPromise: Promise<void> | null = null;
let ownerAdapterPromise: Promise<any> | null = null;

function loadModules() {
  if (!modulesPromise) {
    const stamp = '?load=' + Date.now();
    modulesPromise = Promise.all([
      import(/* @vite-ignore */ PANEL_URL + stamp),
      import(/* @vite-ignore */ IDENTITY_URL + stamp),
    ]).then(([panel, identityApi]) => {
      if (typeof panel.mountSomnielLogin !== 'function' || typeof identityApi.SomnielIdentity !== 'function') {
        throw new Error('Somniel Login modules are incompatible.');
      }
      return { panel, identityApi };
    }).catch((err) => {
      modulesPromise = null; // allow a later retry
      throw err;
    });
  }
  return modulesPromise;
}

async function getIdentity() {
  const { identityApi } = await loadModules();
  if (!identity) {
    identity = new identityApi.SomnielIdentity(undefined, undefined, localStorage, { sessionKey: SESSION_KEY });
  }
  return identity;
}

// Optional hosted owner authorization: no change to ordinary or native sign-in.
function getOwnerAdapter(account: any): Promise<any> {
  if (typeof window === 'undefined' || window.top !== window ||
      location.origin + location.pathname !== OWNER_CALLBACK) return Promise.resolve(null);
  if (!ownerAdapterPromise) {
    ownerAdapterPromise = (async () => {
      try {
        const stamp = '?load=' + Date.now();
        const [client, config] = await Promise.all([
          import(/* @vite-ignore */ OWNER_MODULES + 'direct-owner-consent-client.mjs' + stamp),
          import(/* @vite-ignore */ OWNER_MODULES + 'shellagram-owner-consent-config.mjs' + stamp),
        ]);
        const capability = config.qualifiedShellagramOwnerConsent(OWNER_APP_ID, OWNER_CALLBACK);
        if (!capability || typeof client.createDirectOwnerConsentAdapter !== 'function') return null;
        return client.createDirectOwnerConsentAdapter({
          ...capability, identity: account, storage: sessionStorage,
          appId: OWNER_APP_ID, callback: OWNER_CALLBACK,
          postLaunch: ({ action, launch }: { action: string; launch: string }) => {
            const form = document.createElement('form');
            form.method = 'POST'; form.action = action; form.hidden = true;
            const input = document.createElement('input');
            input.type = 'hidden'; input.name = 'launch'; input.value = launch;
            form.append(input); document.body.append(form); form.submit();
          },
        });
      } catch { return null; }
    })();
  }
  return Promise.race([ownerAdapterPromise, new Promise(resolve => setTimeout(() => resolve(null), 4000))]);
}

const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function beginOAuth(provider: string, ownerRequested = false) {
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
  const nonce = encode(crypto.getRandomValues(new Uint8Array(24)));
  const challenge = encode(new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
  ));
  const adapter = await getOwnerAdapter(await getIdentity());
  const ownerCaptured = adapter?.capture({ requested: ownerRequested, provider, challenge }) === true;
  const pending = JSON.stringify({ verifier, nonce, started: Date.now(), provider, ownerCaptured });
  try { sessionStorage.setItem(PENDING_KEY, pending); } catch { /* storage unavailable */ }
  try { localStorage.setItem(PENDING_KEY, pending); } catch { /* storage unavailable */ }
  const params = new URLSearchParams({
    [RETURN_PARAM]: '1',
    origin: location.origin,
    nonce,
    provider,
    challenge,
  });
  if (ownerCaptured) params.set('owner_consent', '1');
  location.assign(CALLBACK + '#' + params.toString());
}

/**
 * Boot hook: completes a returning OAuth sign-in (if any) and restores an
 * existing Somniel session. Safe to call once from the app entry point;
 * never throws and never blocks the app.
 */
export function initSomnielLogin(): void {
  if (initPromise || typeof window === 'undefined') return;
  initPromise = (async () => {
    try {
      const url = new URL(location.href);
      const account = await getIdentity();
      if (url.searchParams.has('shellagram_result') || url.searchParams.has('shellagram_state')) {
        const adapter = await getOwnerAdapter(account);
        const returned = url.href;
        url.searchParams.delete('shellagram_result'); url.searchParams.delete('shellagram_state');
        history.replaceState(null, '', url.pathname + url.search + url.hash);
        await account.restore();
        if (account.signedIn && adapter) await adapter.completeOwnerReturn(returned);
        else adapter?.clear();
      } else if (url.searchParams.has(RETURN_PARAM)) {
        const nonce = url.searchParams.get(RETURN_PARAM);
        const code = url.searchParams.get('code');
        const failed = url.searchParams.has('error');
        let pending: any = null;
        try { pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || localStorage.getItem(PENDING_KEY) || 'null'); } catch { pending = null; }
        const adapter = pending?.ownerCaptured === true ? await getOwnerAdapter(account) : null;
        try { sessionStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
        try { localStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
        for (const key of [RETURN_PARAM, 'code', 'error', 'error_description']) url.searchParams.delete(key);
        history.replaceState(null, '', url.pathname + url.search + url.hash);
        if (
          failed || !code || code.length > 2048 || !pending || pending.nonce !== nonce ||
          !/^[-A-Za-z0-9_]{43}$/.test(pending.verifier || '') ||
          !Number.isFinite(pending.started) || Date.now() - pending.started < 0 ||
          Date.now() - pending.started > 600000
        ) {
          adapter?.clear();
          throw new Error('Somniel sign-in could not be completed. Open Somniel Login and try again.');
        }
        try { await account.exchangeCode(code, pending.verifier); }
        catch (error) { adapter?.clear(); throw error; }
        if (adapter) {
          const result = await adapter.afterPkce({ provider: pending.provider, verifier: pending.verifier, verifiedSignIn: true });
          if (result.kind === 'approval-pending') return;
        }
      } else {
        await account.restore();
      }
      somnielUser = account.signedIn ? await account.getUser() : null;
    } catch (err: any) {
      somnielUser = null;
      authError = err?.message || 'Somniel Login is unavailable right now.';
    }
    window.dispatchEvent(new Event('somniel-login-changed'));
  })();
}

export function getSomnielUser() {
  return somnielUser;
}

/**
 * The Somniel Login sign-in surface. Renders the canonical hosted panel;
 * shows the canonical account view when a Somniel session exists.
 */
export function SomnielLoginPanel({ className }: { className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState(authError);
  const [failed, setFailed] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const root = rootRef.current;
    if (!root) return;
    initSomnielLogin();
    (async () => {
      try {
        const { panel } = await loadModules();
        const account = await getIdentity();
        if (initPromise) await initPromise;
        if (cancelled || !root.isConnected) return;
        setFailed(false);
        const ownerAdapter = await getOwnerAdapter(account);
        if (cancelled || !root.isConnected) return;
        const mounted = panel.mountSomnielLogin(root, {
          appName: 'your Subversion workspace',
          compact: true,
          inlineAccount: true,
          shellagramConsent: ownerAdapter ? { officialOwnerApprovalReady: true, startOfficialOwnerApproval: (args: any) => ownerAdapter.afterPkce(args) } : null,
        });
        root.dataset.somnielVersion = panel.VERSION || '';
        root.dataset.somnielSource = 'live';
        if (somnielUser) {
          panel.showSomnielAccount(root, {
            identity: account,
            user: somnielUser,
            onSignOut: async () => {
              try { await account.signOut(); } catch { /* session already cleared locally */ }
              somnielUser = null;
              window.dispatchEvent(new Event('somniel-login-changed'));
              if (!cancelled) setReloadTick((t) => t + 1);
            },
          });
          return;
        }
        if (authError) setStatus(authError);
        const available = await account.providers().catch(() => ({}));
        if (cancelled || !root.isConnected) return;
        if (typeof panel.applyProviderAvailability === 'function') {
          panel.applyProviderAvailability(root, available);
        }
        for (const button of root.querySelectorAll('[data-provider]')) {
          (button as HTMLButtonElement).addEventListener('click', async (event) => {
            const provider = (button as HTMLElement).dataset.provider;
            if (!provider || (button as HTMLButtonElement).disabled) return;
            const ownerRequested = mounted?.shellagramConsent?.takeIntent(provider, event) === true;
            try {
              setStatus('');
              await beginOAuth(provider, ownerRequested);
            } catch (err: any) {
              setStatus(err?.message || 'Sign-in could not be started.');
            }
          });
        }
      } catch (err: any) {
        if (cancelled) return;
        setFailed(true);
        setStatus('Somniel Login could not be loaded. ' + (err?.message || 'Check your connection and try again.'));
      }
    })();
    const onChanged = () => { if (!cancelled) setReloadTick((t) => t + 1); };
    window.addEventListener('somniel-login-changed', onChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('somniel-login-changed', onChanged);
    };
  }, [reloadTick]);

  return (
    <div className={className}>
      <div ref={rootRef} data-somniel-login-mount="subversion" />
      {status ? (
        <p role="status" style={{ fontSize: 12, lineHeight: 1.4, marginTop: 8 }}>{status}</p>
      ) : null}
      {failed ? (
        <p style={{ fontSize: 12, lineHeight: 1.4, marginTop: 4 }}>
          <a href={CALLBACK} target="_blank" rel="noopener noreferrer">Open your Somniel account</a>
          {' '}— the rest of Subversion keeps working as before.
        </p>
      ) : null}
    </div>
  );
}
