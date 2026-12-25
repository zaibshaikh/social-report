// Builds the workbook in the same column order as the team's existing data sheet.
const INK = 'FF1F2937', HEAD = 'FF1F3A5F', SOFT = 'FFF1F5F9', LINE = 'FFD5DBE3';
const NA = 'N/A';

const IG = [
  ['Sr.No', 7], ['Post', 44, 'title'], ['Format', 12, 'format'], ['Reach', 11, 'reach'], ['Like', 9, 'likes'],
  ['Comment', 10, 'comments'], ['Share', 9, 'shares'], ['Repost', 9, 'reposts'], ['Saves', 9, 'saves'],
  ['Views', 11, 'views'], ['Follows', 9, 'follows'], ['Profile Visits', 13, 'profileVisits'],
  ['External link taps', 16, 'linkTaps'], ['Profile Activity', 14, 'profileActivity'],
  ['Engagement', 12, 'engagement'], ['Engagement Rate', 15, 'rate'], ['Posted on', 12, 'date'], ['Permalink', 42, 'url'],
];
const LI = [
  ['Sr. No', 7], ['Title', 44, 'title'], ['Permalink', 42, 'url'], ['Content Peg', 14, 'peg'],
  ['Impressions', 12, 'impressions'], ['Views', 10, 'views'], ['Clicks', 9, 'clicks'],
  ['Click through rate (CTR)', 14, 'ctr'], ['Reactions', 10, 'likes'], ['Comments', 10, 'comments'],
  ['Reposts', 9, 'reposts'], ['Engagement', 12, 'engagement'], ['Engagement Rate', 15, 'rate'],
  ['Format', 12, 'format'], ['Posted on', 12, 'date'],
];
const SUMS = new Set(['reach', 'likes', 'comments', 'shares', 'reposts', 'saves', 'views', 'follows', 'profileVisits',
  'linkTaps', 'profileActivity', 'engagement', 'impressions', 'clicks']);

const col = (n) => String.fromCharCode(64 + n);
const has = (v) => v !== null && v !== undefined;
const border = { bottom: { style: 'thin', color: { argb: LINE } } };

function headerRow(row) {
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD } };
    c.alignment = { vertical: 'middle', wrapText: true };
  });
  row.height = 32;
}

export function createWorkbook(ExcelJS, report) {
  const wb = new ExcelJS.Workbook();
  const name = report.platform === 'linkedin' ? 'LinkedIn' : 'Instagram';

  const s = wb.addWorksheet('Summary');
  s.columns = [{ width: 30 }, { width: 38 }, { width: 38 }];
  s.addRow([`${report.account.name} – ${name}`]).font = { bold: true, size: 16, color: { argb: INK } };
  s.addRow([`${report.monthLabel}${report.sample ? '  (SAMPLE DATA, NOT REAL)' : ''}`]);
  s.addRow([]);
  headerRow(s.addRow(['KPIs', report.monthLabel]));
  const kpi = (label, v, fmt = '#,##0') => {
    const r = s.addRow([label, has(v) ? v : NA]);
    r.getCell(2).numFmt = fmt; r.getCell(2).alignment = { horizontal: 'left' };
    r.eachCell((c) => { c.border = border; });
  };
  kpi('No. of Posts', report.postCount);
  for (const [f, n] of Object.entries(report.formats)) kpi(`   ${f}`, n);
  if (report.platform !== 'linkedin') { kpi('Followers', report.followers); kpi('Followers gained', report.followersGained); }
  if (has(report.unfollows)) kpi('Unfollows', report.unfollows);
  kpi(report.audienceLabel, report.audience);
  if (report.platform === 'linkedin') kpi('Unique impressions', report.uniqueReach);
  kpi('Engagement', report.engagement);
  const rateLabel = report.rateBy === 'followers' ? 'Engagement Rate (by followers)' : 'Engagement Rate';
  kpi(rateLabel, report.rate, '0.00%');

  s.addRow([]);
  headerRow(s.addRow(['Best & Least Performing Post', 'Best performing', 'Least performing']));
  const pair = (label, key, fmt = '#,##0') => {
    const val = (p) => (p && has(p[key]) ? (key === 'date' ? new Date(p.date) : p[key]) : NA);
    const r = s.addRow([label, val(report.best), val(report.least)]);
    r.eachCell((c, i) => { c.border = border; if (i > 1) { c.numFmt = fmt; c.alignment = { horizontal: 'left', vertical: 'top', wrapText: true }; } });
  };
  pair('Post', 'title'); pair('Format', 'format'); pair('Posted on', 'date', 'dd mmm yyyy');
  pair('Likes', 'likes');
  if (report.platform === 'instagram') { pair('Shares', 'shares'); pair('Reposts', 'reposts'); } else pair('Shares (reposts)', 'reposts');
  pair('Comments', 'comments');
  if (report.platform === 'instagram') { pair('Saves', 'saves'); pair('Reach', 'reach'); } else { pair('Clicks', 'clicks'); pair('Impressions', 'impressions'); }
  pair('Engagement', 'engagement'); pair(rateLabel, 'rate', '0.00%'); pair('Link', 'url');

  s.addRow([]);
  for (const n of [report.formula, `Best and least are ranked by ${report.rankBy === 'rate' ? 'engagement rate' : report.rankBy}.`, `Source: ${report.source}`, ...report.notes]) {
    const r = s.addRow([n]); s.mergeCells(r.number, 1, r.number, 3);
    r.getCell(1).alignment = { wrapText: true, vertical: 'top' }; r.getCell(1).font = { italic: true, color: { argb: 'FF5B6675' } }; r.height = 30;
  }

  const cols = report.platform === 'linkedin' ? LI : IG;
  const w = wb.addWorksheet(report.monthLabel.replace(' 20', ''), { views: [{ state: 'frozen', ySplit: 2 }] });
  w.columns = cols.map(([, width]) => ({ width }));
  w.addRow([name]).font = { bold: true, size: 13 };
  headerRow(w.addRow(cols.map(([h, , k]) => (k === 'rate' ? rateLabel : h))));
  report.posts.forEach((p, i) => {
    const r = w.addRow(cols.map(([, , k]) => {
      if (!k) return i + 1;
      if (k === 'peg') return '';
      if (k === 'date') return new Date(p.date);
      if (k === 'ctr') return has(p.clicks) && p.impressions > 0 ? p.clicks / p.impressions : NA;
      return has(p[k]) ? p[k] : NA;
    }));
    format(r);
  });
  const first = 3, last = 2 + report.posts.length;
  if (report.posts.length) {
    const at = (k) => col(cols.findIndex((c) => c[2] === k) + 1);
    const base = report.platform === 'linkedin' ? 'impressions' : 'reach';
    const total = (k) => {
      const vals = report.posts.map((p) => p[k]).filter(has);
      return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
    };
    const quot = (a, b) => (report.posts.every((p) => has(p[a]) && has(p[b])) && total(b) > 0
      ? { formula: `${at(a)}${last + 1}/${at(b)}${last + 1}`, result: total(a) / total(b) } : NA);
    const r = w.addRow(cols.map(([, , k], i) => {
      if (i === 0) return 'Total';
      if (SUMS.has(k)) return total(k) === null ? NA : { formula: `SUM(${col(i + 1)}${first}:${col(i + 1)}${last})`, result: total(k) };
      if (k === 'rate' && report.rateBy === 'followers') return has(report.rate) ? { formula: `AVERAGE(${at(k)}${first}:${at(k)}${last})`, result: report.rate } : NA;
      if (k === 'rate') return quot('engagement', base);
      if (k === 'ctr') return quot('clicks', 'impressions');
      return '';
    }));
    format(r);
    r.eachCell({ includeEmpty: true }, (c) => { c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SOFT } }; });
  }
  function format(r) {
    cols.forEach(([, , k], i) => {
      const c = r.getCell(i + 1);
      c.border = border; c.alignment = { vertical: 'top', horizontal: 'left', wrapText: k === 'title' };
      c.numFmt = k === 'rate' || k === 'ctr' ? '0.00%' : k === 'date' ? 'dd mmm yyyy' : '#,##0';
    });
  }
  return wb;
}

export const fileName = (r) => `${r.account.name} - ${r.platform === 'linkedin' ? 'LinkedIn' : 'Instagram'} - ${r.monthLabel}.xlsx`
  .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim();
