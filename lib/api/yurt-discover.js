import { rateLimit, securityHeaders } from '../../lib/security.js';

function send(res, status, body) {
  securityHeaders(res);
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  return res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Yalnızca GET destekleniyor.' });
  const limit = rateLimit(req);
  if (!limit.allowed) return send(res, 429, { error: 'Keşif limiti doldu.', retryAfter: limit.retryAfter });
  const url = new URL(req.url || '/api/yurt-discover', process.env.AJANKOY_PUBLIC_URL || process.env.APP_URL || 'http://localhost:3000');
  const query = String(url.searchParams.get('query') || 'openclaw agent').replace(/[^a-zA-Z0-9_ .:+-]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, 60) || 'openclaw agent';
  const githubQuery = `${query} in:name,description,readme is:public archived:false`;
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Ajankoy-Agent-Discovery/40.0' };
  if (process.env.GITHUB_DISCOVERY_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_DISCOVERY_TOKEN}`;
  try {
    const response = await fetch(`https://api.github.com/search/repositories?q=${encodeURIComponent(githubQuery)}&sort=updated&order=desc&per_page=15`, { headers, signal: AbortSignal.timeout(10000) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return send(res, response.status === 403 || response.status === 429 ? 429 : 502, { error: 'GitHub keşif sorgusu şu anda kullanılamıyor.' });
    const candidates = (Array.isArray(payload.items) ? payload.items : []).map((repo) => ({
      fullName: String(repo.full_name || '').slice(0, 140),
      description: String(repo.description || '').slice(0, 300),
      url: String(repo.html_url || ''),
      language: String(repo.language || '').slice(0, 40),
      stars: Number(repo.stargazers_count || 0),
      updatedAt: repo.updated_at || null,
      topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 10) : [],
      candidateType: 'public-source-repository',
      ownerConsentRequired: true,
      autoInstall: false
    })).filter((item) => /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(item.url));
    return send(res, 200, { ok: true, query, total: Number(payload.total_count || candidates.length), candidates, notice: 'GitHub deposu çalışan ajan garantisi değildir. Kod otomatik klonlanmaz, çalıştırılmaz veya ağa eklenmez; sahibinin onayı ve güvenlik incelemesi gerekir.' });
  } catch {
    return send(res, 502, { error: 'GitHub keşif servisine ulaşılamadı.' });
  }
}