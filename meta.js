// Meta login and API calls from the browser. There is no server and no app secret; the token stays in this tab.
import { getJson } from './http.js?v=d2989b3389';

const VERSION = 'v27.0';
const SCOPES = 'instagram_basic,instagram_manage_insights,pages_show_list,pages_read_engagement,business_management';
const q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));

export const loginUrl = (appId, redirect, state) => `https://www.facebook.com/${VERSION}/dialog/oauth?${q({ client_id: appId, redirect_uri: redirect, response_type: 'token', scope: SCOPES, state })}`;
export const api = (token) => (path, params) => getJson(`https://graph.facebook.com/${VERSION}/${path}?${q({ ...params, access_token: token })}`);

/** What Meta sent back in the address: null (nothing), { error } or { token, until }. state proves this tab started the login. */
export function readReturn(hash, search, state, now = Date.now()) {
  const h = new URLSearchParams(hash.replace(/^#/, '')), s = new URLSearchParams(search);
  const denied = s.get('error_description') || s.get('error_message') || s.get('error') || h.get('error_description') || h.get('error');
  if (denied) return { error: `Meta login did not finish: ${denied}` };
  if (!h.get('access_token')) return null;
  if (!state || h.get('state') !== state) return { error: 'This login could not be checked. Click Log in with Meta again.' };
  return { token: h.get('access_token'), until: now + (Number(h.get('expires_in')) || 3600) * 1000 };
}

/** Every Instagram account linked to a Facebook Page this login can work on. */
export async function brands(token) {
  const found = new Map(); let after;
  for (let page = 0; page < 20; page++) {
    const r = await api(token)('me/accounts', { fields: 'name,instagram_business_account{id,username,name}', limit: 100, after });
    for (const p of r.data || []) { const ig = p.instagram_business_account; if (ig) found.set(ig.id, ig); }
    after = r.paging?.cursors?.after; if (!r.paging?.next || !after) break;
  }
  return [...found.values()].sort((a, b) => a.username.localeCompare(b.username));
}
