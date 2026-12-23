// Leaving for a workspace that lives in another app (team accounts, O-4).
//
// The server answers `{ step: "handoff", handoff: { app, url } }` instead of a
// session whenever the chosen workspace belongs to another app. `url` carries a
// 60-second, single-use code for the vendor dashboard and the storefront, the
// agent app's plain address for an agent workspace, and is `null` when the
// server has no address for that app — then all we can do is say which app.

import { isNative } from '@/platform/env';
import { openExternal } from '@/platform/browser';
import type { Handoff } from '@/types/workspace.types';

/**
 * The `workspace.apps.*` key (in the `auth` namespace — resolve it with
 * `useTranslation('auth')`) naming the app a workspace or handoff points at.
 */
export function handoffAppKey(app: string): `workspace.apps.${'agency' | 'vendor' | 'customer' | 'agent' | 'other'}` {
  return app === 'agency' || app === 'vendor' || app === 'customer' || app === 'agent'
    ? `workspace.apps.${app}`
    : 'workspace.apps.other';
}

/**
 * Open the other app. Resolves `false` when there is no URL to open, so the
 * caller can show "open the other app" instead.
 *
 * The web navigates this tab — the code is single-use and short-lived, and the
 * person asked to go there. The native shell cannot navigate its WebView to
 * another site without losing the app, so it opens the system browser.
 */
export async function openHandoff(handoff: Handoff): Promise<boolean> {
  if (!handoff.url) return false;
  if (isNative) {
    await openExternal(handoff.url);
  } else {
    window.location.assign(handoff.url);
  }
  return true;
}
