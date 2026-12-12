export function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}
export function sendError(res, error) {
  const status = Number(error?.status) || 500;
  json(res, status, { error: status === 500 ? 'internal_error' : (error.message || 'request_error') });
}
export async function readJson(req, maxBytes = 32_000) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error('body_too_large'), { status: 413 });
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); }
  catch { throw Object.assign(new Error('invalid_json'), { status: 400 }); }
}
export function requireMethod(req, method) {
  if (req.method !== method) throw Object.assign(new Error('method_not_allowed'), { status: 405 });
}
export function boundedString(value, name, max = 160) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw Object.assign(new Error(`invalid_${name}`), { status: 400 });
  }
  return value.trim();
}
