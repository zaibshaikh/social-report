// Draws a report. Used by the server site (public/app.js) and the GitHub site (web/app.js).
export const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null)); return n; };
const nf = new Intl.NumberFormat('en-IN');
const show = (v) => (v === null || v === undefined ? 'N/A' : nf.format(v));
const pct = (v) => (v === null || v === undefined ? 'N/A' : `${(v * 100).toFixed(2)}%`);
const day = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const pretty = { instagram: 'Instagram', linkedin: 'LinkedIn' };

function postCard(heading, p, platform, rateLabel) {
  if (!p) return el('section', { className: 'panel' }, el('h3', { textContent: heading }), el('p', { textContent: 'Not enough posts with numbers this month.' }));
  const rows = platform === 'linkedin'
    ? [['Likes', p.likes], ['Shares', p.reposts], ['Comments', p.comments], ['Impressions', p.impressions], ['Clicks', p.clicks], ['Engagement', p.engagement]]
    : [['Likes', p.likes], ['Shares', p.shares], ['Comments', p.comments], ['Reach', p.reach], ['Saves', p.saves], ['Engagement', p.engagement]];
  return el('section', { className: 'panel' }, el('h3', { textContent: heading }), el('p', { className: 'post-title' }, link(p)),
    el('p', { className: 'meta', textContent: `${p.format} · ${day(p.date)} · ${rateLabel} ${pct(p.rate)}` }),
    el('dl', { className: 'stats' }, ...rows.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: show(v) })))));
}
const link = (p) => (/^https:\/\//.test(p.url || '') ? el('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', textContent: p.title }) : document.createTextNode(p.title));

const photo = (p) => (/^data:image\/jpeg;base64,/.test(p.thumb || '') ? el('img', { className: 'thumb', src: p.thumb, alt: '', width: 64, height: 64 }) : el('span', { className: 'thumb' }));

/** cell(post, key) may return an input to show instead of the plain value. */
export function renderReport(target, r, cell = () => null) {
  const li = r.platform === 'linkedin';
  const pictures = r.posts.some((p) => p.thumb);
  const kpis = [['Posts', show(r.postCount)], ...(li ? [] : [['Followers gained', show(r.followersGained), r.unfollows !== null ? `${show(r.unfollows)} unfollowed` : ''], ['Followers', show(r.followers)]]),
    [r.audienceLabel, show(r.audience), li && r.uniqueReach !== null ? `${show(r.uniqueReach)} unique` : ''], ['Engagement', show(r.engagement)], [r.rateLabel, pct(r.rate), r.rateBy === 'followers' ? 'average per post' : '']];
  const max = Math.max(1, ...Object.values(r.formats));
  const cols = li
    ? [['Impressions', 'impressions'], ['Clicks', 'clicks'], ['Reactions', 'likes'], ['Comments', 'comments'], ['Reposts', 'reposts'], ['Engagement', 'engagement']]
    : [['Reach', 'reach'], ['Likes', 'likes'], ['Comments', 'comments'], ['Shares', 'shares'], ['Saves', 'saves'], ['Views', 'views'], ['Engagement', 'engagement']];
  target.replaceChildren(
    el('h2', { textContent: `${r.account.name} · ${pretty[r.platform]} · ${r.monthLabel}${r.sample ? ' · Sample data' : ''}` }),
    el('dl', { className: li ? 'kpis four' : 'kpis' }, ...kpis.map(([k, v, s]) => el('div', { className: 'panel' }, el('dt', { textContent: k }), el('dd', {}, v, s ? el('small', { textContent: s }) : null)))),
    ...(r.postCount ? [
      el('h2', { textContent: 'Type of posts' }),
      el('div', { className: 'panel formats' }, ...Object.entries(r.formats).sort((a, b) => b[1] - a[1]).flatMap(([f, n]) => {
        const fill = el('span', { className: 'fill' }); fill.style.width = `${(n / max) * 100}%`;
        return [el('span', { textContent: f }), el('span', { className: 'track', title: `${f}: ${n}` }, fill), el('strong', { textContent: n })];
      })),
      el('h2', { textContent: 'Best and least performing post' }),
      el('div', { className: 'pair' }, postCard('Best performing', r.best, r.platform, r.rateLabel), postCard('Least performing', r.least, r.platform, r.rateLabel)),
      el('h2', { textContent: 'All posts' }),
      el('div', { className: 'panel scroll', tabIndex: 0 }, el('table', {}, el('thead', {}, el('tr', {}, ...[...(pictures ? ['Photo'] : []), 'Post', 'Type', 'Date'].map((h) => el('th', { className: 'text', scope: 'col', textContent: h })), ...cols.map(([h]) => el('th', { scope: 'col', textContent: h })), el('th', { scope: 'col', textContent: r.rateBy === 'followers' ? 'Rate (followers)' : 'Rate' }))),
        el('tbody', {}, ...r.posts.map((p) => el('tr', {}, pictures ? el('td', { className: 'text' }, photo(p)) : null, el('td', { className: 'text title' }, link(p)), el('td', { className: 'text' }, cell(p, 'format') || p.format), el('td', { className: 'text', textContent: day(p.date) }), ...cols.map(([, k]) => el('td', {}, cell(p, k) || show(p[k]))), el('td', { textContent: pct(p.rate) })))))),
    ] : [el('p', { textContent: 'No posts went live in this month.' })]),
    el('h2', { textContent: 'How these numbers are counted' }), el('ul', { className: 'notes' }, ...[r.formula, ...r.notes].map((n) => el('li', { textContent: n }))));
}
