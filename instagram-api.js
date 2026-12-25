// Reads one Instagram Business or Creator account from Meta's official API. Used by the server and by the GitHub site.
import { mapLimit, titleOf } from './http.js?v=d2989b3389';
import { monthRange, num } from './report.js?v=d2989b3389';

export function formatOf(m) {
  if (m.media_type === 'CAROUSEL_ALBUM') return 'Carousel';
  if (m.media_product_type === 'REELS') return 'Reel';
  return m.media_type === 'VIDEO' ? 'Video' : 'Static';
}

const metricValue = (m) => num(m?.total_value?.value ?? m?.values?.[0]?.value);

async function accountTotal(api, igId, metric, since, until, extra = {}) {
  const r = await api(`${igId}/insights`, { metric, period: 'day', metric_type: 'total_value', since: Math.floor(since / 1000), until: Math.floor(until / 1000), ...extra });
  return r.data?.[0] || null;
}

async function postInsights(api, id, reel) {
  const core = 'reach,likes,comments,shares,saved,views';
  const read = async (metric) => {
    const r = await api(`${id}/insights`, { metric });
    return Object.fromEntries((r.data || []).map((m) => [m.name, metricValue(m)]));
  };
  const main = await read(core);
  // Profile metrics exist for feed posts only; losing them must not lose the rest.
  const extra = reel ? {} : await read('follows,profile_visits,profile_activity').catch(() => ({}));
  return { ...main, ...extra };
}

/** api(path, params) reads the Graph API. profile is where the account's own fields live: 'me' or its ID. */
export async function fetchInstagram({ api, igId, profile = igId }, month, timeZone) {
  const { start, end } = monthRange(month, timeZone);
  const until = Math.min(end - 1000, Date.now());
  const notes = ['Instagram does not share Repost or External link tap numbers with connected apps, so those columns say N/A and reposts are not in the engagement.'];
  if (end > Date.now()) notes.push('This month is not over yet, so the numbers will still change.');
  const me = await api(profile, { fields: 'username,name,followers_count' });

  const media = [];
  let after, truncated = true;
  for (let page = 0; page < 60; page++) {
    const r = await api(`${igId}/media`, { fields: 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,media_url,thumbnail_url', limit: 50, after });
    const rows = (r.data || []).map((m) => ({ ...m, date: Date.parse(m.timestamp) }));
    media.push(...rows.filter((m) => m.date >= start && m.date < end));
    after = r.paging?.cursors?.after;
    if (!r.paging?.next || !after || (rows.length && rows.every((m) => m.date < start))) { truncated = false; break; }
  }
  if (truncated) notes.push('This account has too many newer posts to scan, so some posts from this month may be missing.');

  let missing = 0;
  const posts = await mapLimit(media.filter((m) => m.media_product_type !== 'STORY'), 4, async (m) => {
    const x = await postInsights(api, m.id, m.media_product_type === 'REELS').catch((e) => {
      if (e.code === 190) throw e;
      missing++; return {};
    });
    return {
      id: m.id, url: m.permalink, title: titleOf(m.caption), date: m.date, format: formatOf(m),
      thumb: m.thumbnail_url || (m.media_type === 'VIDEO' ? null : m.media_url) || null,
      reach: x.reach ?? null, likes: x.likes ?? num(m.like_count), comments: x.comments ?? num(m.comments_count),
      shares: x.shares ?? null, saves: x.saved ?? null, reposts: null, views: x.views ?? null,
      follows: x.follows ?? null, profileVisits: x.profile_visits ?? null, profileActivity: x.profile_activity ?? null, linkTaps: null,
    };
  });
  if (missing) notes.push(`Instagram gave no insights for ${missing} post(s); only likes and comments are counted for them.`);

  const totals = { followers: num(me.followers_count) };
  const optional = async (label, fn) => {
    try { await fn(); } catch (e) { if (e.code === 190) throw e; notes.push(`${label} not available: ${e.message}`); }
  };
  const thirty = 30 * 864e5 - 1000;
  const windows = until - start > thirty ? [[start, start + thirty], [start + thirty + 1000, until]] : [[start, until]];

  await Promise.all([
    optional('Reach', async () => {
      try { totals.reach = metricValue(await accountTotal(api, igId, 'reach', start, until)); }
      catch (e) {
        if (windows.length < 2 || e.code === 190) throw e;
        // Unique people cannot be added across windows, so use the longest one allowed.
        totals.reach = metricValue(await accountTotal(api, igId, 'reach', until - thirty, until));
        notes.push('Reach covers the last 30 days of the month: Instagram refused the full 31-day range.');
      }
    }),
    optional('Engagement', async () => {
      const parts = await Promise.all(windows.filter(([a, b]) => b > a).map(([a, b]) => accountTotal(api, igId, 'total_interactions', a, b)));
      const v = parts.map(metricValue);
      totals.engagement = v.every((x) => x !== null) ? v.reduce((a, b) => a + b, 0) : null;
      if (totals.engagement !== null) notes.push('Engagement is the account total for the month, so it can include activity on older posts and stories.');
    }),
    optional('Followers gained', async () => {
      const parts = await Promise.all(windows.filter(([a, b]) => b > a).map(([a, b]) => accountTotal(api, igId, 'follows_and_unfollows', a, b, { breakdown: 'follow_type' })));
      const add = (type) => {
        const v = parts.map((p) => num((p?.total_value?.breakdowns?.[0]?.results || []).find((r) => r.dimension_values?.[0] === type)?.value));
        return v.some((x) => x !== null) ? v.reduce((a, b) => a + (b ?? 0), 0) : null;
      };
      totals.followersGained = add('FOLLOWER'); totals.unfollows = add('NON_FOLLOWER');
      if (totals.followersGained === null) notes.push('Followers gained is empty: Instagram only gives it to accounts with 100+ followers.');
    }),
  ]);
  if (totals.followers !== null) notes.push('Followers is the count right now, not at the end of the month.');
  return { platform: 'instagram', month, posts, totals, notes, source: 'Instagram official API', account: { name: me.name || me.username, handle: me.username } };
}
