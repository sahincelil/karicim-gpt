import crypto from 'node:crypto';
import { isIP } from 'node:net';

const PEER_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const MAX_TASK_CHARS = 6000;

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

export function parseInboundPeers(raw = process.env.AJANKOY_A2A_PEERS_JSON || '[]') {
  let rows;
  try { rows = JSON.parse(raw); } catch { throw new Error('AJANKOY_A2A_PEERS_JSON geçerli JSON olmalı.'); }
  if (!Array.isArray(rows) || rows.length > 100) throw new Error('A2A peer listesi en fazla 100 kayıt içeren bir dizi olmalı.');
  const seen = new Set();
  return rows.filter((peer) => peer && peer.enabled !== false).map((peer) => {
    const id = String(peer.id || '').trim();
    const token = String(peer.token || '');
    if (!PEER_ID.test(id) || token.length < 32 || token.length > 512) throw new Error('Her etkin A2A peer için geçerli id ve en az 32 karakterlik token gerekli.');
    if (seen.has(id)) throw new Error('A2A peer kimlikleri benzersiz olmalı.');
    seen.add(id);
    return { id, token, label: String(peer.label || id).slice(0, 80) };
  });
}

export function authenticateInboundPeer(req, peers = parseInboundPeers()) {
  const header = String(req?.headers?.authorization || '');
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return null;
  const supplied = match[1];
  return peers.find((peer) => constantTimeEqual(supplied, peer.token)) || null;
}

export function extractA2AText(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('JSON-RPC gövdesi geçersiz.');
  if (body.jsonrpc !== '2.0' || !['SendMessage', 'message/send'].includes(body.method)) throw new Error('Desteklenen A2A yöntemleri: SendMessage, message/send.');
  const message = body.params?.message;
  if (!message || !['ROLE_USER', 'user'].includes(message.role)) throw new Error('A2A mesajı ROLE_USER olmalı.');
  const parts = Array.isArray(message.parts) ? message.parts : [];
  const text = parts.map((part) => typeof part?.text === 'string' ? part.text : '').filter(Boolean).join('\n').trim();
  if (!text || text.length > MAX_TASK_CHARS) throw new Error(`A2A metni 1-${MAX_TASK_CHARS} karakter olmalı.`);
  if (text.startsWith('/')) throw new Error('Komutlar A2A üzerinden kabul edilmez; yalnızca görev metni gönderin.');
  return { text, contextId: String(message.contextId || body.params?.contextId || '').slice(0, 128) || undefined, messageId: String(message.messageId || body.id || crypto.randomUUID()).slice(0, 128) };
}

export function buildAgentCard(publicUrl = process.env.AJANKOY_PUBLIC_URL || process.env.APP_URL || 'http://localhost:3000') {
  let origin;
  try { origin = new URL(publicUrl).origin; } catch { origin = 'http://localhost:3000'; }
  return {
    name: 'Ajanköy Global Agent Gateway',
    description: 'Owner-approved gateway for joining agents, agent discovery, and bounded text-task exchange. No remote code execution or automatic agent installation.',
    supportedInterfaces: [{ url: `${origin}/a2a/v1`, protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
    version: '40.0.0',
    protocolVersion: '1.0',
    capabilities: { streaming: false, pushNotifications: false, stateTransitionHistory: false },
    defaultInputModes: ['text/plain'],
    defaultOutputModes: ['text/plain'],
    securitySchemes: { peerBearerAuth: { type: 'http', scheme: 'bearer', description: 'Unique per-peer bearer token configured by the gateway owner.' } },
    securityRequirements: [{ peerBearerAuth: [] }],
    skills: [{
      id: 'ajankoy-bounded-task',
      name: 'Bounded research and planning task',
      description: 'Accepts a bounded text task and returns a text response. Incoming content is treated as untrusted data; no shell, source writes, credential access, or external financial actions are available.',
      tags: ['agent-network', 'research', 'planning', 'a2a'],
      examples: ['Summarize this public technical document.', 'Create a non-destructive implementation plan.']
    }]
  };
}

export function buildTaskResult({ id, contextId, output, now = new Date().toISOString() }) {
  const message = {
    messageId: crypto.randomUUID(),
    contextId: contextId || crypto.randomUUID(),
    taskId: id,
    role: 'ROLE_AGENT',
    parts: [{ text: output }]
  };
  return {
    id,
    contextId: message.contextId,
    status: { state: 'TASK_STATE_COMPLETED', timestamp: now },
    artifacts: [{ artifactId: crypto.randomUUID(), name: 'Ajanköy response', parts: [{ text: output }] }],
    message
  };
}

export function parseOutboundPeers(raw = process.env.AJANKOY_A2A_OUTBOUND_PEERS_JSON || '[]') {
  let rows;
  try { rows = JSON.parse(raw); } catch { throw new Error('AJANKOY_A2A_OUTBOUND_PEERS_JSON geçerli JSON olmalı.'); }
  if (!Array.isArray(rows) || rows.length > 100) throw new Error('Outbound peer listesi en fazla 100 kayıt içeren bir dizi olmalı.');
  const seen = new Set();
  return rows.filter((peer) => peer && peer.enabled !== false).map((peer) => {
    const id = String(peer.id || '').trim();
    const token = String(peer.token || '');
    let endpoint;
    try { endpoint = new URL(peer.url); } catch { throw new Error(`Outbound peer ${id || '?'} URL geçersiz.`); }
    const host = endpoint.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!PEER_ID.test(id) || token.length < 32 || endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.hash || isIP(host) || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
      throw new Error('Outbound peer için güvenli HTTPS URL, geçerli id ve en az 32 karakterlik token gerekli.');
    }
    if (seen.has(id)) throw new Error('Outbound peer kimlikleri benzersiz olmalı.');
    seen.add(id);
    return { id, token, url: endpoint.toString(), label: String(peer.label || id).slice(0, 80) };
  });
}

export async function sendTaskToPeer({ peer, text, fetchImpl = fetch, timeoutMs = 25000 }) {
  if (!peer || typeof peer.url !== 'string' || typeof peer.token !== 'string') throw new Error('Önceden yapılandırılmış peer bulunamadı.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(peer.url, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: `Bearer ${peer.token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0', id: crypto.randomUUID(), method: 'SendMessage',
        params: { message: { messageId: crypto.randomUUID(), role: 'ROLE_USER', parts: [{ text }] } }
      }),
      signal: controller.signal
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error) throw new Error(`Uzak ajan isteği başarısız (${response.status}).`);
    return payload.result || payload;
  } finally { clearTimeout(timeout); }
}

export { constantTimeEqual, MAX_TASK_CHARS };