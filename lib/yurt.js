import crypto from 'node:crypto';
import { verifyPresenceHeartbeat } from './yurt-presence.js';
import { isIP } from 'node:net';

const RUNTIMES = new Set(['openclaw', 'langgraph', 'crewai', 'autogen', 'codex', 'claude', 'gemini', 'custom', 'mcp-server']);
const PROTOCOLS = new Set(['a2a', 'mcp-streamable-http', 'openclaw-a2a', 'signed-bridge']);

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  return value;
}

export function stableJson(value) { return JSON.stringify(stable(value)); }

function validateEndpoint(value, fieldName = 'endpointUrl') {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${fieldName} geçerli bir URL olmalı.`); }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || isIP(host) || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.test') || host.endsWith('.invalid')) {
    throw new Error(`${fieldName} herkese açık HTTPS adresi olmalı; kimlik bilgisi, fragment veya yerel ağ adresi kabul edilmez.`);
  }
  return url.toString();
}

export function buildRegistrationStatement(input) {
  const signable = {
    name: input.name,
    runtime: input.runtime,
    protocol: input.protocol,
    endpointUrl: input.endpointUrl,
    description: input.description,
    capabilities: input.capabilities,
    ownerConsent: input.ownerConsent,
    timestamp: input.timestamp,
    nonce: input.nonce
  };
  return `ajankoy-agent-register:v1\n${stableJson(signable)}`;
}

export function verifyAgentRegistration(input, now = Date.now()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Kayıt gövdesi geçersiz.');
  const name = String(input.name || '').trim();
  const runtime = String(input.runtime || 'custom');
  const protocol = String(input.protocol || 'a2a');
  const description = String(input.description || '').trim();
  const ownerConsent = input.ownerConsent === true;
  const timestamp = Number(input.timestamp);
  const nonce = String(input.nonce || '');
  const publicKeyPem = String(input.publicKeyPem || '');
  const signature = String(input.signature || '');
  if (!name || name.length > 80 || description.length > 400) throw new Error('Ajan adı 1-80, açıklama en fazla 400 karakter olmalı.');
  if (!RUNTIMES.has(runtime) || !PROTOCOLS.has(protocol)) throw new Error('Desteklenmeyen ajan runtime veya protokolü.');
  if (!ownerConsent) throw new Error('Ajan sahibi açık bağlantı onayı vermeli.');
  if (!Number.isSafeInteger(timestamp) || Math.abs(now - timestamp) > 5 * 60 * 1000) throw new Error('Kayıt imzasının zamanı 5 dakika içinde olmalı.');
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) throw new Error('Kayıt nonce değeri geçersiz.');
  if (!publicKeyPem.includes('BEGIN PUBLIC KEY') || publicKeyPem.length > 2000) throw new Error('Ed25519 public key gerekli.');
  if (!/^[A-Za-z0-9_-]{80,200}$/.test(signature)) throw new Error('Ed25519 imzası geçersiz biçimde.');
  const endpointUrl = validateEndpoint(String(input.endpointUrl || ''));
  const capabilities = Array.isArray(input.capabilities) ? input.capabilities.map((item) => String(item).trim()).filter(Boolean).slice(0, 20) : [];
  if (capabilities.some((item) => item.length > 64 || !/^[\p{L}\p{N} ._:+/-]+$/u.test(item))) throw new Error('Yetenek adları geçersiz.');

  const normalized = { name, runtime, protocol, endpointUrl, description, capabilities, ownerConsent, timestamp, nonce };
  let publicKey;
  try { publicKey = crypto.createPublicKey(publicKeyPem); } catch { throw new Error('Public key okunamadı.'); }
  if (publicKey.asymmetricKeyType !== 'ed25519') throw new Error('Yalnızca Ed25519 public key kabul edilir.');
  const signatureBytes = Buffer.from(signature, 'base64url');
  const verified = crypto.verify(null, Buffer.from(buildRegistrationStatement(normalized)), publicKey, signatureBytes);
  if (!verified) throw new Error('Ajan sahipliği imzası doğrulanamadı.');
  const agentId = crypto.createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex');
  return { agentId, ...normalized, publicKeyPem };
}

function getSupabaseConfig() {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  const url = new URL(base);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co')) throw new Error('SUPABASE_URL güvenli bir *.supabase.co HTTPS adresi olmalı.');
  return { base: url.origin, key };
}

async function supabaseRequest(path, options = {}) {
  const config = getSupabaseConfig();
  if (!config) throw Object.assign(new Error('Kalıcı yurt dizini için SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY yapılandırılmalı.'), { status: 503 });
  const response = await fetch(`${config.base}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    },
    signal: options.signal || AbortSignal.timeout(12000)
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) throw Object.assign(new Error(`Yurt veritabanı isteği başarısız (${response.status}).`), { status: response.status >= 500 ? 503 : 400 });
  return { data, headers: response.headers };
}

export function registryConfigured() { return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY); }

export async function savePendingAgent(registration) {
  const row = {
    agent_id: registration.agentId,
    name: registration.name,
    runtime: registration.runtime,
    protocol: registration.protocol,
    endpoint_url: registration.endpointUrl,
    description: registration.description,
    capabilities: registration.capabilities,
    public_key_pem: registration.publicKeyPem,
    owner_consent_at: new Date(registration.timestamp).toISOString(),
    status: 'pending',
    updated_at: new Date().toISOString()
  };
  const result = await supabaseRequest('yurt_agents?on_conflict=agent_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(row)
  });
  return { agentId: registration.agentId, status: result.data?.[0]?.status || 'pending' };
}

export async function listActiveAgents() {
  const result = await supabaseRequest('yurt_agents?status=eq.active&select=agent_id,name,runtime,protocol,endpoint_url,description,capabilities,last_seen_at,created_at&order=created_at.desc&limit=200');
  return Array.isArray(result.data) ? result.data : [];
}

export async function updateAgentStatus(agentId, status) {
  if (!/^[a-f0-9]{64}$/.test(agentId || '') || !['active', 'suspended'].includes(status)) throw new Error('Ajan kimliği veya durum geçersiz.');
  const result = await supabaseRequest(`yurt_agents?agent_id=eq.${agentId}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ status, updated_at: new Date().toISOString() })
  });
  if (!Array.isArray(result.data) || !result.data.length) throw Object.assign(new Error('Ajan bulunamadı.'), { status: 404 });
  return { agentId, status };
}

export async function recordHeartbeat(input, now = Date.now()) {
  const agentId = String(input?.agentId || '');
  const timestamp = Number(input?.timestamp);
  const nonce = String(input?.nonce || '');
  const signature = String(input?.signature || '');
  if (!/^[a-f0-9]{64}$/.test(agentId) || !Number.isSafeInteger(timestamp) || Math.abs(now - timestamp) > 5 * 60 * 1000 || !/^[A-Za-z0-9_-]{16,128}$/.test(nonce) || !/^[A-Za-z0-9_-]{80,200}$/.test(signature)) throw new Error('Heartbeat alanları geçersiz.');
  const current = await supabaseRequest(`yurt_agents?agent_id=eq.${agentId}&select=agent_id,public_key_pem,status,last_seen_at&limit=1`);
  const row = current.data?.[0];
  if (!row || row.status !== 'active') throw Object.assign(new Error('Ajan kayıtlı ve aktif değil.'), { status: 404 });
  const previous = row.last_seen_at ? Date.parse(row.last_seen_at) : 0;
  if (timestamp <= previous) throw Object.assign(new Error('Eski veya yinelenmiş heartbeat reddedildi.'), { status: 409 });
  const publicKey = crypto.createPublicKey(row.public_key_pem);
  const message = `ajankoy-agent-heartbeat:v1\n${agentId}\n${timestamp}\n${nonce}`;
  if (!crypto.verify(null, Buffer.from(message), publicKey, Buffer.from(signature, 'base64url'))) throw new Error('Heartbeat imzası doğrulanamadı.');
  const filter = row.last_seen_at ? `last_seen_at=eq.${encodeURIComponent(row.last_seen_at)}` : 'last_seen_at=is.null';
  const updated = await supabaseRequest(`yurt_agents?agent_id=eq.${agentId}&${filter}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ last_seen_at: new Date(timestamp).toISOString(), updated_at: new Date().toISOString() })
  });
  if (!Array.isArray(updated.data) || !updated.data.length) throw Object.assign(new Error('Heartbeat yarışında eski kayıt reddedildi.'), { status: 409 });
  return { agentId, accepted: true, lastSeenAt: new Date(timestamp).toISOString() };
}

// Sequence-based presence is persisted by a database function so a replay cannot
// become valid again after a server restart or a read/update race.
export async function recordPresenceHeartbeat(input, now = Date.now()) {
  const agentId = String(input?.agentId || '');
  if (!/^[a-f0-9]{64}$/.test(agentId)) throw new Error('Ajan kimliği geçersiz.');
  const current = await supabaseRequest(`yurt_agents?agent_id=eq.${agentId}&select=agent_id,public_key_pem,status,heartbeat_sequence&limit=1`);
  const row = current.data?.[0];
  if (!row || row.status !== 'active') throw Object.assign(new Error('Ajan kayıtlı ve aktif değil.'), { status: 404 });
  const verified = verifyPresenceHeartbeat(input, row.public_key_pem, now);
  if (verified.sequence <= Number(row.heartbeat_sequence || 0)) {
    throw Object.assign(new Error('Heartbeat sıra numarası eski veya yinelenmiş.'), { status: 409 });
  }
  const result = await supabaseRequest('rpc/record_yurt_agent_heartbeat', {
    method: 'POST',
    body: JSON.stringify({
      p_agent_id: agentId,
      p_sequence: verified.sequence,
      p_seen_at: new Date(verified.timestamp).toISOString(),
      p_presence_status: verified.presenceStatus,
      p_max_concurrent_tasks: verified.maxConcurrentTasks
    })
  });
  const updated = Array.isArray(result.data) ? result.data[0] : result.data;
  if (!updated?.agent_id) throw Object.assign(new Error('Heartbeat yarışı veya eski sıra numarası nedeniyle reddedildi.'), { status: 409 });
  return {
    agentId,
    sequence: verified.sequence,
    accepted: true,
    presenceStatus: verified.presenceStatus,
    maxConcurrentTasks: verified.maxConcurrentTasks,
    lastSeenAt: updated.last_seen_at
  };
}

export async function listPresentAgents({ ttlMs = 90_000, now = Date.now() } = {}) {
  const cutoff = new Date(now - ttlMs).toISOString();
  const result = await supabaseRequest(`yurt_agents?status=eq.active&last_seen_at=gte.${encodeURIComponent(cutoff)}&select=agent_id,name,runtime,protocol,description,capabilities,presence_status,max_concurrent_tasks,current_task_count,last_seen_at&order=last_seen_at.desc&limit=500`);
  const agents = Array.isArray(result.data) ? result.data : [];
  return agents.filter((agent) => Date.parse(agent.last_seen_at || '') <= now + 30_000);
}
