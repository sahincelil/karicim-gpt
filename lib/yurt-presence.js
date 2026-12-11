import crypto from 'node:crypto';

export const PRESENCE_STATUSES = new Set(['available', 'busy', 'away']);

export function buildHeartbeatStatement(input) {
  const signable = {
    agentId: String(input.agentId || ''),
    sequence: Number(input.sequence),
    timestamp: Number(input.timestamp),
    nonce: String(input.nonce || ''),
    presenceStatus: String(input.presenceStatus || 'available'),
    maxConcurrentTasks: Number(input.maxConcurrentTasks ?? 1)
  };
  return \`ajankoy-agent-heartbeat:v2\n\${JSON.stringify(signable)}\`;
}

export function verifyPresenceHeartbeat(input, publicKeyPem, now = Date.now()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Heartbeat gövdesi geçersiz.');
  const agentId = String(input.agentId || '');
  const sequence = Number(input.sequence);
  const timestamp = Number(input.timestamp);
  const nonce = String(input.nonce || '');
  const presenceStatus = String(input.presenceStatus || 'available');
  const maxConcurrentTasks = Number(input.maxConcurrentTasks ?? 1);
  const signature = String(input.signature || '');

  if (!/^[a-f0-9]{64}$/.test(agentId)) throw new Error('Ajan kimliği geçersiz.');
  if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Error('Heartbeat sıra numarası pozitif tam sayı olmalı.');
  if (!Number.isSafeInteger(timestamp) || Math.abs(now - timestamp) > 5 * 60 * 1000) throw new Error('Heartbeat zaman damgası 5 dakika içinde olmalı.');
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) throw new Error('Heartbeat nonce değeri geçersiz.');
  if (!PRESENCE_STATUSES.has(presenceStatus)) throw new Error('Ajan durumu available, busy veya away olmalı.');
  if (!Number.isSafeInteger(maxConcurrentTasks) || maxConcurrentTasks < 1 || maxConcurrentTasks > 100) throw new Error('Eşzamanlı görev kapasitesi 1-100 arasında olmalı.');
  if (!/^[A-Za-z0-9_-]{80,200}$/.test(signature)) throw new Error('Heartbeat imzası geçersiz biçimde.');
  if (typeof publicKeyPem !== 'string' || !publicKeyPem.includes('BEGIN PUBLIC KEY')) throw new Error('Ajan public key bulunamadı.');

  let publicKey;
  try { publicKey = crypto.createPublicKey(publicKeyPem); } catch { throw new Error('Heartbeat public key okunamadı.'); }
  if (publicKey.asymmetricKeyType !== 'ed25519') throw new Error('Heartbeat yalnızca Ed25519 ile doğrulanır.');
  const valid = crypto.verify(null, Buffer.from(buildHeartbeatStatement({ agentId, sequence, timestamp, nonce, presenceStatus, maxConcurrentTasks })), publicKey, Buffer.from(signature, 'base64url'));
  if (!valid) throw new Error('Heartbeat imzası doğrulanamadı.');

  return { agentId, sequence, timestamp, nonce, presenceStatus, maxConcurrentTasks };
}

export function isAgentOnline(agent, now = Date.now(), ttlMs = 90_000) {
  const seenAt = Date.parse(agent?.last_seen_at || '');
  return Number.isFinite(seenAt) && seenAt <= now + 30_000 && now - seenAt <= ttlMs;
}

export function rankAvailableAgents(agents, requiredCapabilities = [], now = Date.now()) {
  const required = new Set(requiredCapabilities.map((value) => String(value).trim().toLowerCase()).filter(Boolean));
  return (Array.isArray(agents) ? agents : [])
    .filter((agent) => agent?.presence_status === 'available' && isAgentOnline(agent, now))
    .filter((agent) => Number(agent.current_task_count || 0) < Number(agent.max_concurrent_tasks || 1))
    .filter((agent) => {
      const capabilities = Array.isArray(agent.capabilities) ? agent.capabilities.map((value) => String(value).toLowerCase()) : [];
      return [...required].every((value) => capabilities.includes(value));
    })
    .map((agent) => ({
      ...agent,
      remainingCapacity: Math.max(0, Number(agent.max_concurrent_tasks || 1) - Number(agent.current_task_count || 0))
    }))
    .sort((a, b) => b.remainingCapacity - a.remainingCapacity || Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at));
}
