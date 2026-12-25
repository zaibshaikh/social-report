// Pure report maths. Used by the website and by the Chrome plugin.
// Rule everywhere: a number we do not have is null, never 0.

export const FORMULA = {
  instagram: 'Engagement = likes + comments + shares + reposts + saves. Rate = engagement ÷ reach.',
  linkedin: 'Engagement = clicks + reactions + comments + reposts. Rate = engagement ÷ impressions.',
};

const PARTS = {
  instagram: ['likes', 'comments', 'shares', 'reposts', 'saves'],
  linkedin: ['clicks', 'likes', 'comments', 'reposts'],
};
// Without these an engagement figure would be misleading, so it stays empty.
const REQUIRED = { instagram: ['likes', 'comments'], linkedin: ['clicks', 'likes', 'comments', 'reposts'] };

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};
const ratio = (a, b) => (isNum(a) && isNum(b) && b > 0 ? a / b : null);
const sumAll = (list) => (list.length && list.every(isNum) ? list.reduce((a, b) => a + b, 0) : null);

export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function offsetMs(utcMs, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(utcMs).map((x) => [x.type, x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(utcMs / 1000) * 1000;
}

/** Start (inclusive) and end (exclusive) of a YYYY-MM month in a time zone, in ms. */
export function monthRange(month, timeZone = 'UTC') {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Month must look like 2026-11');
  const [y, m] = month.split('-').map(Number);
  const at = (utc) => utc - offsetMs(utc - offsetMs(utc, timeZone), timeZone);
  return { start: at(Date.UTC(y, m - 1, 1)), end: at(Date.UTC(y, m, 1)) };
}

export function scorePost(platform, post) {
  const complete = REQUIRED[platform].every((k) => isNum(post[k]));
  const engagement = complete
    ? PARTS[platform].reduce((t, k) => t + (isNum(post[k]) ? post[k] : 0), 0)
    : null;
  const base = platform === 'linkedin' ? post.impressions : post.reach;
  return { ...post, engagement, rate: ratio(engagement, base) };
}

export const RANKS = { engagement: 'Engagement', rate: 'Engagement rate', reach: 'Reach' };

/**
 * input: { platform, account:{name,handle}, month, posts, totals, source, sample, notes }
 * totals: { followers, followersGained, unfollows, reach, impressions, engagement } (any may be null)
 */
export function buildReport(input, rankBy = 'engagement') {
  const { platform, month } = input;
  const totals = input.totals || {};
  const notes = [...(input.notes || [])];
  const posts = input.posts.map((p) => scorePost(platform, p)).sort((a, b) => a.date - b.date);
  const formats = {};
  for (const p of posts) formats[p.format] = (formats[p.format] || 0) + 1;

  const viewKey = platform === 'linkedin' ? 'impressions' : 'reach';
  const pick = (key, label) => {
    if (isNum(totals[key])) return totals[key];
    const s = sumAll(posts.map((p) => p[key]));
    if (s !== null) notes.push(`${label} is the sum of this month's posts, because no account-level number was available.`);
    return s;
  };
  const audience = pick(viewKey, platform === 'linkedin' ? 'Impressions' : 'Reach');
  const engagement = pick('engagement', 'Engagement');
  // Reach is private to the account. Without it, use the public follower count for every post, never a mix of the two.
  const byFollowers = platform === 'instagram' && audience === null && totals.followers > 0;
  if (byFollowers) {
    for (const p of posts) p.rate = ratio(p.engagement, totals.followers);
    notes.push('Reach was not available, so engagement rate is by followers: the average post engagement ÷ followers. It is much lower than a rate by reach, so do not compare the two.');
  }
  const rates = posts.map((p) => p.rate);

  const rankKey = rankBy === 'reach' ? viewKey : rankBy;
  const ranked = posts.filter((p) => isNum(p[rankKey]))
    .sort((a, b) => b[rankKey] - a[rankKey] || (b[viewKey] ?? 0) - (a[viewKey] ?? 0));
  if (posts.length && ranked.length < posts.length) {
    notes.push(`${posts.length - ranked.length} post(s) had no ${RANKS[rankBy].toLowerCase()} number and were left out of best/least.`);
  }

  return {
    platform, month, monthLabel: monthLabel(month), account: input.account,
    source: input.source || '', sample: Boolean(input.sample), rankBy,
    postCount: posts.length, formats, posts,
    followers: totals.followers ?? null,
    followersGained: totals.followersGained ?? null,
    unfollows: totals.unfollows ?? null,
    audience,
    audienceLabel: platform === 'linkedin' ? 'Reach (impressions)' : 'Reach',
    uniqueReach: platform === 'linkedin' ? totals.reach ?? null : null,
    engagement, rate: byFollowers ? ratio(sumAll(rates), posts.length) : ratio(engagement, audience), rateBy: byFollowers ? 'followers' : viewKey,
    rateLabel: byFollowers ? 'Engagement rate (by followers)' : 'Engagement rate',
    best: ranked[0] || null,
    least: ranked.length > 1 ? ranked[ranked.length - 1] : null,
    formula: byFollowers ? FORMULA.instagram.replace('engagement ÷ reach', 'engagement ÷ followers') : FORMULA[platform], notes,
  };
}
