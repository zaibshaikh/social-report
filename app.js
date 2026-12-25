// The GitHub site. It has no server: LinkedIn comes from export files, Instagram comes from the Chrome plugin.
import { buildReport, monthLabel, monthRange, num } from './report.js?v=662f534006';
import { exportMonths, parseExport, POST_TYPES, readSheets } from './linkedin-export.js?v=662f534006';
import { createWorkbook, fileName } from './excel.js?v=662f534006';
import { el, renderReport } from './render.js?v=662f534006';

const $ = (id) => document.getElementById(id);
const APP = 'monthly-social-report';
const TYPES = { instagram: ['Reel', 'Static', 'Carousel', 'Video'], linkedin: POST_TYPES };
const EDIT = { instagram: ['reach', 'likes', 'comments', 'shares', 'saves', 'views'], linkedin: [] };
const TOTALS = {
  instagram: [['reach', 'Reach'], ['engagement', 'Engagement'], ['followersGained', 'Followers gained'], ['followers', 'Total followers']],
  linkedin: [],
};
// What is loaded per platform. Typed numbers live in edits/totals so they survive changing the ranking.
const open = { instagram: null, linkedin: null };
let platform = 'instagram', job = 0, plugin = false, previews = 'idle';

const say = (id, text, bad) => { $(id).textContent = text; $(id).className = bad ? 'error' : ''; };
const script = (src) => new Promise((ok, bad) => { document.head.append(el('script', { src, onload: ok, onerror: () => bad(new Error('Could not load the Excel library. Check your internet.')) })); });
const monthEdits = (o) => (o.edits[$('month').value] ||= { posts: {}, totals: {} });

function current() {
  const o = open[platform]; if (!o) return null;
  const month = $('month').value;
  let base;
  if (platform === 'linkedin') {
    const x = parseExport(o.sheets, month);
    // The export has no pictures, and often no post type. The plugin gets both from the post's public page.
    const posts = x.posts.map((p) => { const v = o.previews[p.url]; return v ? { ...p, thumb: v.thumb, format: p.format === 'Not set' && v.type ? v.type : p.format } : p; });
    base = { posts, totals: x.totals, notes: x.notes, source: 'LinkedIn analytics export', hasPosts: x.hasPosts };
  } else {
    if (o.month !== month) throw new Error(`Click "Get report" to read ${monthLabel(month)} from Instagram.`);
    const notes = ['Followers is the count on the day this report was made.', 'Instagram shows shares for Reels only. Where a number is N/A, engagement does not include it.', o.data.totals ? `Reach, account engagement, follows, saves and shares come from Meta Business Suite${o.data.suite.last.slice(0, 7) === month ? ` (up to ${o.data.suite.last}, Pacific time)` : ''}. Followers gained is new follows, before unfollows.` : 'Reach, saves, views and followers gained were typed in from Insights where shown.'];
    if (!o.data.complete) notes.push('The page may not have loaded every post from this month. Check the post count.');
    base = { posts: o.data.posts, totals: { ...o.data.totals, followers: o.data.followers }, notes, source: 'Instagram page, read by the Chrome plugin' };
  }
  const e = monthEdits(o);
  const posts = base.posts.map((p) => ({ ...p, ...e.posts[p.id] }));
  const unset = posts.filter((p) => p.format === 'Not set').length;
  if (unset) base.notes.unshift(`LinkedIn did not give the type of ${unset} post(s).`);
  return { original: base, unset, r: buildReport({ platform, month, ...base, posts, totals: { ...base.totals, ...e.totals }, account: { name: o.name || 'Brand', handle: o.name || '' } }, $('rank').value) };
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
    if (platform === 'linkedin') say('liStatus', !original.hasPosts ? 'No post list in this file. Export from Content, not Followers.' : unset ? `LinkedIn did not give the type of ${unset} post(s). Choose it in the All posts table below.${previewNote()}` : 'Report is ready.' + previewNote());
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

// ---- Instagram, through the plugin
const waiting = new Map();
const post = (m) => window.postMessage({ app: APP, from: 'site', ...m }, location.origin);
const pluginState = () => { $('setup').open = !plugin; if (!open.instagram) say('igStatus', plugin ? 'Plugin found. Keep Instagram logged in on this Chrome.' : 'The Chrome plugin is not installed yet, or this is not Chrome on a computer.'); };
window.addEventListener('message', (e) => {
  if (e.source !== window || e.origin !== location.origin || e.data?.app !== APP || e.data.from !== 'plugin') return;
  if (e.data.type === 'ready' && !plugin) { plugin = e.data.version || '1.0'; pluginState(); loadPreviews(); }
  if (e.data.type === 'result') { waiting.get(e.data.id)?.(e.data.result); waiting.delete(e.data.id); }
});
const remembered = () => { try { return JSON.parse(localStorage.getItem('handles')) || []; } catch { return []; } };
const suiteIds = () => { try { return JSON.parse(localStorage.getItem('suite')) || {}; } catch { return {}; } };
const listHandles = () => $('handles').replaceChildren(...remembered().map((h) => el('option', { value: h })));

// Popup with the two logins the plugin needs. Resolves true for Continue, false for Cancel or Escape.
function askLogins() {
  try { if (localStorage.getItem('skipLogins')) return true; } catch { /* private window */ }
  const box = $('before');
  return new Promise((done) => {
    let go = false;
    $('beforeGo').onclick = () => { go = true; box.close(); };
    $('beforeCancel').onclick = () => box.close();
    box.onclose = () => {
      if (go && $('skipBefore').checked) { try { localStorage.setItem('skipLogins', '1'); } catch { /* private window */ } }
      done(go);
    };
    box.showModal(); $('beforeGo').focus();
  });
}

$('instagram').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const handle = $('handle').value.trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
  const month = $('month').value;
  if (!plugin) return say('igStatus', 'Install the Chrome plugin first (steps below), then reload this page.', true);
  if (!/^[A-Za-z0-9._]{1,30}$/.test(handle)) return say('igStatus', 'Type the Instagram username, like brandname.', true);
  if (!month) return say('igStatus', 'Choose a month first.', true);
  if (!(await askLogins())) return undefined;
  const mine = ++job; $('read').disabled = true;
  say('igStatus', 'Reading Instagram, then Meta Business Suite. A tab opens, works by itself and closes, in about a minute. Please do not touch it.');
  const { start, end } = monthRange(month, Intl.DateTimeFormat().resolvedOptions().timeZone);
  const id = `${Date.now()}-${mine}`;
  const result = await new Promise((done) => {
    waiting.set(id, done); setTimeout(() => done({ error: 'Instagram took too long. Try again.' }), 420_000);
    post({ type: 'read-instagram', id, handle, start, end, month, ids: suiteIds()[handle.toLowerCase()] });
  });
  $('read').disabled = false;
  if (!result || result.error) return say('igStatus', result?.error || 'Nothing came back. Try again.', true);
  const same = open.instagram?.data.handle === result.handle;
  open.instagram = { data: result, month, name: same ? open.instagram.name : result.name, edits: same ? open.instagram.edits : {} };
  try { localStorage.setItem('handles', JSON.stringify([...new Set([result.handle, ...remembered()])].slice(0, 30))); if (result.suite?.ids) localStorage.setItem('suite', JSON.stringify({ ...suiteIds(), [result.handle.toLowerCase()]: result.suite.ids })); } catch { /* private window */ }
  listHandles(); const got = `Found ${result.posts.length} post(s) in ${monthLabel(month)}. `;
  if (result.totals) say('igStatus', `${got}Reach and follows came from Business Suite.`);
  else say('igStatus', `${got}Reach is missing: ${result.suite?.error || 'your plugin is old. Download the new one below, replace the old folder and reload it.'} Engagement rate is shown by followers instead. If you type the reach, it changes to rate by reach.`, true);
  $('month').value = month; draw();
});

// ---- LinkedIn, from export files
const newEnough = () => plugin && plugin.localeCompare('1.2', undefined, { numeric: true }) >= 0;
function previewNote() {
  if (!newEnough()) return plugin ? ' For post photos, download the new plugin from the Instagram tab.' : ' For post photos, install the Chrome plugin (see the Instagram tab).';
  return previews === 'loading' ? ' Getting post photos…' : '';
}
async function loadPreviews() {
  const o = open.linkedin; if (!o || !newEnough()) return;
  let links; try { links = parseExport(o.sheets, $('month').value).posts.map((p) => p.url).filter((u) => u && !o.asked.has(u)); } catch { return; }
  if (!links.length) return;
  links.forEach((u) => o.asked.add(u)); previews = 'loading'; redraw();
  // A few at a time, so photos appear as they arrive. Asked twice if the plugin does not answer.
  for (let i = 0; i < links.length && open.linkedin === o; i += 5) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const id = `p${Date.now()}-${i}-${attempt}`;
      const result = await new Promise((done) => { waiting.set(id, done); setTimeout(() => done(null), 30_000); post({ type: 'linkedin-previews', id, links: links.slice(i, i + 5) }); });
      waiting.delete(id);
      if (result && !result.error) { Object.assign(o.previews, result); break; }
    }
    if (open.linkedin === o) redraw();
  }
  previews = 'idle'; if (open.linkedin === o) redraw();
}
$('files').addEventListener('change', async () => {
  const files = [...$('files').files]; if (!files.length) return;
  const mine = ++job; say('liStatus', 'Reading the file…');
  try {
    if (!window.XLSX) await script('xlsx.js?v=662f534006');
    const sheets = await readSheets(window.XLSX, files); if (mine !== job) return;
    const months = exportMonths(sheets);
    if (!months.length) throw new Error('This does not look like a LinkedIn analytics export. LinkedIn must be in English when you export.');
    if (!months.includes($('month').value)) $('month').value = months.at(-1);
    open.linkedin = { sheets, edits: {}, previews: {}, asked: new Set(), name: files[0].name.replace(/_(content|followers|visitors)_.*$|\.\w+$/i, '').replace(/[-_]+/g, ' ') };
    draw(); loadPreviews();
  } catch (e) { if (mine === job) { open.linkedin = null; draw(); say('liStatus', e.message, true); } }
});
$('linkedin').addEventListener('submit', (e) => e.preventDefault()); $('fill').addEventListener('submit', (e) => e.preventDefault());

$('tabInstagram').onclick = () => { platform = 'instagram'; draw(); };
$('tabLinkedin').onclick = () => { platform = 'linkedin'; draw(); };
$('month').addEventListener('change', () => { draw(); loadPreviews(); }); $('rank').addEventListener('change', draw);
$('excel').onclick = async () => {
  try {
    if (!window.ExcelJS) await script('exceljs.js?v=662f534006');
    const { r } = current();
    const url = URL.createObjectURL(new Blob([await createWorkbook(window.ExcelJS, r).xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    el('a', { href: url, download: fileName(r) }).click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (e) { say(platform === 'linkedin' ? 'liStatus' : 'igStatus', `Could not make the Excel: ${e.message}`, true); }
};

const now = new Date(); const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
$('month').max = ym(now); $('month').value = ym(new Date(now.getFullYear(), now.getMonth() - 1, 1));
listHandles(); draw(); post({ type: 'ping' }); setTimeout(pluginState, 600);
