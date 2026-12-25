// Reads the files LinkedIn itself gives from Analytics > Export.
import { monthLabel, num } from './report.js?v=662f534006';
const clean = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

export function parseDate(v) {
  if (v instanceof Date) return Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), 12);
  const m = String(v ?? '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?!\d)/); // LinkedIn writes MM/DD/YYYY
  if (m) return +m[1] <= 12 && +m[2] <= 31 ? Date.UTC(+m[3] + (m[3].length === 2 ? 2000 : 0), m[1] - 1, +m[2], 12) : null;
  const i = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return i ? Date.UTC(+i[1], i[2] - 1, +i[3], 12) : null;
}

function tableWith(rows, needed) {
  const at = rows.findIndex((r) => needed.every((n) => r.some((c) => clean(c).startsWith(n))));
  if (at < 0) return null;
  const head = rows[at].map(clean);
  return { head, rows: rows.slice(at + 1).filter((r) => r.some((c) => c !== '' && c !== null && c !== undefined)) };
}
const finder = (head) => (...names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };

function formatOf(...labels) {
  const t = labels.map(clean).join(' ');
  if (/^(organic|sponsored)?$/.test(t.trim())) return 'Not set'; // LinkedIn often leaves this blank for images and documents
  if (/document|carousel|multi/.test(t)) return 'Carousel';
  if (/video/.test(t)) return 'Video';
  if (/article|newsletter|link/.test(t)) return 'Article';
  if (/poll/.test(t)) return 'Poll';
  if (/image|photo/.test(t)) return 'Static';
  return /text/.test(t) ? 'Text' : 'Other';
}

/** Turns the chosen files into row arrays. XLSX is the SheetJS library, passed in by the page. */
export async function readSheets(XLSX, files) {
  const sheets = [];
  for (const f of files) {
    if (f.size > 15e6) throw new Error(`${f.name} is too big.`);
    let wb;
    try { wb = XLSX.read(await f.arrayBuffer()); } catch { throw new Error(`${f.name} could not be opened. Use the file exactly as LinkedIn gave it.`); }
    for (const n of wb.SheetNames) sheets.push(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' }));
  }
  return sheets;
}

/** Months (YYYY-MM) the files have data for, oldest first. */
export function exportMonths(sheets) {
  const found = new Set();
  for (const rows of sheets) {
    const t = tableWith(rows, ['post title', 'impressions']) || tableWith(rows, ['date', 'impressions']) || tableWith(rows, ['date', 'total followers']);
    if (!t) continue;
    const at = Math.max(t.head.indexOf('created date'), t.head.indexOf('date'));
    for (const r of t.rows) { const d = parseDate(r[at]); if (d !== null) found.add(new Date(d).toISOString().slice(0, 7)); }
  }
  return [...found].sort();
}

export const POST_TYPES = ['Static', 'Carousel', 'Video', 'Article', 'Text', 'Poll', 'Other'];

/** sheets: array of row arrays. Returns null parts for anything the files did not contain. */
export function parseExport(sheets, month) {
  const inMonth = (d) => d !== null && new Date(d).toISOString().slice(0, 7) === month;
  let posts = null, daily = null, gained = null; const notes = [];
  for (const rows of sheets) {
    const p = tableWith(rows, ['post title', 'impressions']);
    if (p) {
      const f = finder(p.head); const c = {
        title: f('post title'), url: f('post link'), type: f('content type'), kind: f('post type'), date: f('created date'),
        impressions: f('impressions'), views: f('views', 'views (excluding offsite video views)'), clicks: f('clicks'), likes: f('likes', 'reactions'), comments: f('comments'), reposts: f('reposts', 'shares'), follows: f('follows'),
      };
      if (c.date < 0) throw new Error('This export has no "Created date" column, so posts cannot be matched to a month.');
      const val = (r, k) => (c[k] < 0 ? null : num(r[c[k]]));
      posts = (posts || []).concat(p.rows.map((r) => ({ r, date: parseDate(r[c.date]) })).filter(({ date }) => inMonth(date)).map(({ r, date }, i) => ({
        id: String(r[c.url] || i), url: /^https:\/\//.test(r[c.url] || '') ? r[c.url] : null, date,
        title: (String(r[c.title] || '').split('\n').map((s) => s.trim()).find(Boolean) || '(no text)').slice(0, 110), format: formatOf(r[c.type], r[c.kind]),
        impressions: val(r, 'impressions'), views: val(r, 'views'), clicks: val(r, 'clicks'), likes: val(r, 'likes'), comments: val(r, 'comments'), reposts: val(r, 'reposts'), follows: val(r, 'follows'),
      })));
      continue;
    }
    const m = tableWith(rows, ['date', 'impressions']);
    if (m) {
      const f = finder(m.head); const cols = {
        impressions: f('impressions (total)', 'impressions'), clicks: f('clicks (total)', 'clicks'), likes: f('reactions (total)', 'reactions'), comments: f('comments (total)', 'comments'), reposts: f('reposts (total)', 'reposts'),
      };
      const days = m.rows.filter((r) => inMonth(parseDate(r[m.head.findIndex((h) => h.startsWith('date'))])));
      const add = (k) => { if (cols[k] < 0 || !days.length) return null; const v = days.map((r) => num(r[cols[k]])); return v.some((x) => x !== null) ? v.reduce((a, b) => a + (b ?? 0), 0) : null; };
      const parts = ['clicks', 'likes', 'comments', 'reposts'].map(add);
      daily = { days: days.length, impressions: add('impressions'), engagement: parts.every((x) => x !== null) ? parts.reduce((a, b) => a + b, 0) : null };
      continue;
    }
    const g = tableWith(rows, ['date', 'total followers']);
    if (g) {
      const f = finder(g.head); const days = g.rows.filter((r) => inMonth(parseDate(r[f('date')])));
      if (days.length) gained = { days: days.length, total: days.reduce((t, r) => t + (num(r[f('total followers')]) ?? 0), 0) };
    }
  }
  const [y, mo] = month.split('-').map(Number); const length = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  for (const [label, d] of [['Content', daily], ['Followers', gained]]) if (d && d.days < length) notes.push(`The ${label} export covers only ${d.days} of ${length} days in this month.`);
  const covered = exportMonths(sheets);
  if (!covered.length) throw new Error('These do not look like LinkedIn analytics exports (English LinkedIn is needed).');
  if (!covered.includes(month)) throw new Error(`This file has no data for ${monthLabel(month)}. It covers: ${covered.map(monthLabel).join(', ')}.`);
  if (daily) notes.push('Totals are the sum of LinkedIn\'s daily numbers and include activity on older posts and paid activity, if any.');
  return { posts: posts || [], hasPosts: Boolean(posts), notes, totals: { impressions: daily?.impressions ?? null, engagement: daily?.engagement ?? null, followersGained: gained?.total ?? null, followers: null } };
}
