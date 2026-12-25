// The GitHub site. It has no server: LinkedIn comes from export files, Instagram comes from Meta's official API after Log in with Meta.
import { buildReport, monthLabel, monthRange, num } from './report.js?v=d2989b3389';
import { exportMonths, parseExport, POST_TYPES, readSheets } from './linkedin-export.js?v=d2989b3389';
import { createWorkbook, fileName } from './excel.js?v=d2989b3389';
import { el, renderReport } from './render.js?v=d2989b3389';
import { fetchInstagram } from './instagram-api.js?v=d2989b3389';
import { META_APP_ID } from './config.js?v=d2989b3389';
import { api, brands, loginUrl, readReturn } from './meta.js?v=d2989b3389';

const $ = (id) => document.getElementById(id);
const TYPES = { instagram: ['Reel', 'Static', 'Carousel', 'Video'], linkedin: POST_TYPES };
const EDIT = { instagram: ['reach', 'likes', 'comments', 'shares', 'saves', 'views'], linkedin: [] };
const TOTALS = {
  instagram: [['reach', 'Reach'], ['engagement', 'Engagement'], ['followersGained', 'Followers gained'], ['followers', 'Total followers']],
  linkedin: [],
};
// What is loaded per platform. Typed numbers live in edits/totals so they survive changing the ranking.
const open = { instagram: null, linkedin: null };
let platform = 'instagram', job = 0, login = null;

const say = (id, text, bad) => { $(id).textContent = text; $(id).className = bad ? 'error' : ''; };
const script = (src) => new Promise((ok, bad) => { document.head.append(el('script', { src, onload: ok, onerror: () => bad(new Error('Could not load the Excel library. Check your internet.')) })); });
const monthEdits = (o) => (o.edits[$('month').value] ||= { posts: {}, totals: {} });

function current() {
  const o = open[platform]; if (!o) return null;
  const month = $('month').value;
  let base;
  if (platform === 'linkedin') {
    const x = parseExport(o.sheets, month);
    base = { posts: x.posts, totals: x.totals, notes: x.notes, source: 'LinkedIn analytics export', hasPosts: x.hasPosts };
  } else {
    if (o.month !== month) throw new Error(`Click "Get report" to read ${monthLabel(month)} from Instagram.`);
    base = o.data;
  }
  const e = monthEdits(o);
  const posts = base.posts.map((p) => ({ ...p, ...e.posts[p.id] }));
  const unset = posts.filter((p) => p.format === 'Not set').length;
  const notes = unset ? [`LinkedIn did not give the type of ${unset} post(s).`, ...base.notes] : base.notes;
  return { original: base, unset, r: buildReport({ platform, month, ...base, notes, posts, totals: { ...base.totals, ...e.totals }, account: { name: o.name || 'Brand', handle: o.name || '' } }, $('rank').value) };
}

const input = (key, value, label, save) => {
  const i = el('input', { type: 'number', min: '0', step: '1', value: value ?? '', placeholder: 'N/A', ariaLabel: label });
  i.dataset.key = key;
  i.addEventListener('change', () => { const v = num(i.value); save(v !== null && v >= 0 ? Math.round(v) : null); redraw(); });
  return i;
};

function draw() {
  const o = open[platform];
  $('instagram').hidden = platform !== 'instagram'; $('linkedin').hidden = platform !== 'linkedin';
  $('tabInstagram').setAttribute('aria-pressed', String(platform === 'instagram')); $('tabLinkedin').setAttribute('aria-pressed', String(platform === 'linkedin'));
  $('excel').disabled = true; $('fill').hidden = true;
  if (!o) { $('report').replaceChildren(); return; }
  try {
    const { r, original, unset } = current(); const e = monthEdits(o);
    $('totals').replaceChildren(
      el('label', {}, 'Brand name', Object.assign(el('input', { value: o.name, maxLength: 80, onchange: (ev) => { o.name = ev.target.value.trim(); redraw(); } }))),
      ...TOTALS[platform].map(([k, l]) => el('label', {}, l, input(`total:${k}`, k in e.totals ? e.totals[k] : original.totals[k], l, (v) => { e.totals[k] = v; }))));
    $('fill').hidden = false; $('fillTitle').textContent = platform === 'linkedin' ? 'Report name' : 'Fill in from Insights'; $('fillHelp').hidden = platform === 'linkedin'; $('excel').disabled = false;
    if (platform === 'linkedin') say('liStatus', !original.hasPosts ? 'No post list in this file. Export from Content, not Followers.' : unset ? `LinkedIn did not give the type of ${unset} post(s). Choose it in the All posts table below.` : 'Report is ready.');
    renderReport($('report'), r, (p, key) => {
      const save = (k, v) => { e.posts[p.id] = { ...e.posts[p.id], [k]: v }; };
      if (key === 'format') {
        const s = el('select', { ariaLabel: `Type of ${p.title}` }, ...[...new Set([p.format, ...TYPES[platform]])].map((t) => el('option', { value: t, textContent: t })));
        s.value = p.format; s.dataset.key = `${p.id}:format`; s.addEventListener('change', () => { save('format', s.value); redraw(); });
        return s;
      }
      const from = original.posts.find((x) => x.id === p.id);
      return EDIT[platform].includes(key) && from[key] === null ? input(`${p.id}:${key}`, p[key], `${key} of ${p.title}`, (v) => save(key, v)) : null;
    });
  } catch (err) { if (platform === 'linkedin') say('liStatus', ''); $('report').replaceChildren(el('p', { className: 'error', textContent: err.message })); }
}
// Redraw after the browser has moved to the next box, then put the cursor and scroll back.
function redraw() {
  setTimeout(() => {
    const key = document.activeElement?.dataset?.key; const left = document.querySelector('.scroll')?.scrollLeft || 0;
    draw();
    const box = document.querySelector('.scroll'); if (box) box.scrollLeft = left;
    if (key) [...document.querySelectorAll('[data-key]')].find((n) => n.dataset.key === key)?.focus({ preventScroll: true });
  });
}

// ---- Instagram, through Meta login. The login stays in this tab only and ends when the tab closes.
const store = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* private window */ } }, drop: (k) => { try { sessionStorage.removeItem(k); } catch { /* private window */ } } };
function showLogin() { $('metaLogin').hidden = Boolean(login); $('brandRow').hidden = !login; }
function logOut(message = '', bad = false) { login = null; job++; open.instagram = null; store.drop('login'); $('read').disabled = false; showLogin(); draw(); say('igStatus', message, bad); }
const problem = (e) => (e.code === 190 ? logOut('Your Meta login has ended. Log in again.', true) : say('igStatus', `Meta said: ${e.message}`, true));

async function listBrands() {
  const mine = ++job; $('read').disabled = true; say('igStatus', 'Getting your brands…');
  try {
    const list = await brands(login.token); if (mine !== job) return;
    $('brand').replaceChildren(...list.map((b) => el('option', { value: b.id, textContent: `${b.name || b.username} (@${b.username})` })));
    $('read').disabled = !list.length;
    if (list.length) say('igStatus', `Found ${list.length} brand(s). Choose one and click Get report.`);
    else say('igStatus', 'No brand found. The Instagram account must be Business or Creator, linked to a Facebook Page, and that Page must be ticked while logging in.', true);
  } catch (e) { if (mine === job) problem(e); }
}
$('metaLogin').onclick = () => {
  if (!META_APP_ID) return say('igStatus', 'Meta login is not set up yet: the app ID is missing.', true);
  const state = crypto.randomUUID(); store.set('state', state);
  return location.assign(loginUrl(META_APP_ID, location.origin + location.pathname, state));
};
$('logout').onclick = () => logOut();
$('instagram').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const month = $('month').value, igId = $('brand').value;
  if (!login || !igId) return undefined;
  if (!month) return say('igStatus', 'Choose a month first.', true);
  if (login.until < Date.now()) return logOut('Your Meta login has ended. Log in again.', true);
  const mine = ++job; $('read').disabled = true; say('igStatus', 'Getting posts and insights…');
  try {
    const data = await fetchInstagram({ api: api(login.token), igId }, month, Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (mine !== job) return undefined;
    const same = open.instagram?.igId === igId;
    open.instagram = { data, igId, month, name: same ? open.instagram.name : data.account.name, edits: same ? open.instagram.edits : {} };
    say('igStatus', `Found ${data.posts.length} post(s) in ${monthLabel(month)}.`); draw();
  } catch (e) { if (mine === job) problem(e); }
  if (login) $('read').disabled = false;
  return undefined;
});

// ---- LinkedIn, from export files
$('files').addEventListener('change', async () => {
  const files = [...$('files').files]; if (!files.length) return;
  const mine = ++job; say('liStatus', 'Reading the file…');
  try {
    if (!window.XLSX) await script('xlsx.js?v=d2989b3389');
    const sheets = await readSheets(window.XLSX, files); if (mine !== job) return;
    const months = exportMonths(sheets);
    if (!months.length) throw new Error('This does not look like a LinkedIn analytics export. LinkedIn must be in English when you export.');
    if (!months.includes($('month').value)) $('month').value = months.at(-1);
    open.linkedin = { sheets, edits: {}, name: files[0].name.replace(/_(content|followers|visitors)_.*$|\.\w+$/i, '').replace(/[-_]+/g, ' ') };
    draw();
  } catch (e) { if (mine === job) { open.linkedin = null; draw(); say('liStatus', e.message, true); } }
});
$('linkedin').addEventListener('submit', (e) => e.preventDefault()); $('fill').addEventListener('submit', (e) => e.preventDefault());

$('tabInstagram').onclick = () => { platform = 'instagram'; draw(); };
$('tabLinkedin').onclick = () => { platform = 'linkedin'; draw(); };
$('month').addEventListener('change', draw); $('rank').addEventListener('change', draw);
$('excel').onclick = async () => {
  try {
    if (!window.ExcelJS) await script('exceljs.js?v=d2989b3389');
    const { r } = current();
    const url = URL.createObjectURL(new Blob([await createWorkbook(window.ExcelJS, r).xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    el('a', { href: url, download: fileName(r) }).click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (e) { say(platform === 'linkedin' ? 'liStatus' : 'igStatus', `Could not make the Excel: ${e.message}`, true); }
};

const now = new Date(); const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
$('month').max = ym(now); $('month').value = ym(new Date(now.getFullYear(), now.getMonth() - 1, 1));
draw();
const back = readReturn(location.hash, location.search, store.get('state'));
if (back) { history.replaceState(null, '', location.pathname); store.drop('state'); } // the token must not stay in the address
if (back?.token) { login = back; store.set('login', JSON.stringify(back)); } else { try { const old = JSON.parse(store.get('login')); if (old?.until > Date.now()) login = old; } catch { /* not logged in */ } }
showLogin(); if (login) listBrands(); if (back?.error) say('igStatus', back.error, true);
