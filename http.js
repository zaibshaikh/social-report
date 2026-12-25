export class ApiError extends Error {
  constructor(message, { status, code, body } = {}) { super(message); this.status = status; this.code = code; this.body = body; }
}

/** JSON request with a timeout and one retry on rate limits / server errors. */
export async function getJson(url, options = {}, attempt = 0) {
  let res;
  try { res = await fetch(url, { ...options, signal: AbortSignal.timeout(25_000) }); }
  catch (e) { throw new ApiError(`Could not reach ${new URL(url).host} (${e.name})`); }
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = null; }
  if (res.ok && body) return body;
  if ((res.status === 429 || res.status >= 500) && attempt < 1) {
    await new Promise((r) => setTimeout(r, 1500));
    return getJson(url, options, attempt + 1);
  }
  const err = body?.error;
  const message = err?.message || body?.error_message || body?.error_description || body?.message || `HTTP ${res.status}`;
  throw new ApiError(message, { status: res.status, code: err?.code ?? body?.serviceErrorCode, body });
}

export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

export const titleOf = (text) => {
  const line = (text || '').split('\n').map((s) => s.trim()).find(Boolean) || '(no caption)';
  return line.length > 110 ? `${line.slice(0, 107)}...` : line;
};
