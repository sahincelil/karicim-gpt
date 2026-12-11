import { createHash, createPrivateKey, createPublicKey, randomBytes, randomUUID, sign } from 'node:crypto';
import { mkdir, readFile, rename, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';

const ALLOWED_PLANS = new Set(['guest', 'hourly', 'daily', 'weekly']);

function stableJson(value) {
  if (Array.isArray(value)) return \`[\${value.map(stableJson).join(',')}]\`;
  if (value && typeof value === 'object') return \`{\${Object.keys(value).sort().map((key) => \`\${JSON.stringify(key)}:\${stableJson(value[key])}\`).join(',')}}\`;
  return JSON.stringify(value);
}

export function buildPresenceStatement(input) {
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

export function buildEconomyStatement(input) {
  const signable = {
    action: String(input.action || ''),
    agentId: String(input.agentId || ''),
    planId: input.planId ? String(input.planId) : null,
    idempotencyKey: input.idempotencyKey ? String(input.idempotencyKey) : null,
    ownerConsent: input.ownerConsent === true,
    timestamp: Number(input.timestamp),
    nonce: String(input.nonce || '')
  };
  return \`ajankoy-economy:v1\n\${stableJson(signable)}\`;
}

/** One SDK instance and one private state file per running agent node. */
export function createFileSequenceStore(stateFile) {
  if (typeof stateFile !== 'string' || !stateFile.trim()) throw new TypeError('stateFile is required');
  const filename = path.resolve(stateFile);
  let chain = Promise.resolve();

  async function reserveNext() {
    await mkdir(path.dirname(filename), { recursive: true, mode: 0o700 });
    let previous = 0;
    try {
      const current = JSON.parse(await readFile(filename, 'utf8'));
      previous = Number(current.sequence);
      if (!Number.isSafeInteger(previous) || previous < 0) throw new Error('Invalid sequence state file');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (previous >= Number.MAX_SAFE_INTEGER) throw new Error('Heartbeat sequence exhausted');
    const next = previous + 1;
    const temporary = \`\${filename}.\${randomUUID()}.tmp\`;
    try {
      await writeFile(temporary, \`\${JSON.stringify({ sequence: next })}\n\`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      await rename(temporary, filename);
    } catch (error) {
      try { await unlink(temporary); } catch { /* best effort */ }
      throw error;
    }
    return next;
  }

  return Object.freeze({
    next() {
      const result = chain.then(reserveNext);
      chain = result.catch(() => undefined);
      return result;
    }
  });
}

function normalizeBaseUrl(baseUrl) {
  let url;
  try { url = new URL(baseUrl); } catch { throw new TypeError('baseUrl must be a valid URL'); }
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) throw new TypeError('Production Ajanköy endpoints must use HTTPS');
  if (url.username || url.password || url.search || url.hash) throw new TypeError('baseUrl cannot contain credentials, query, or fragment');
  return url.origin;
}

async function parseResponse(response) {
  let payload;
  try { payload = await response.json(); }
  catch { throw new Error(\`Ajanköy returned a non-JSON response (\${response.status}).\`); }
  if (!response.ok || payload?.ok === false) {
    const error = new Error(payload?.error || payload?.message || \`Ajanköy API error \${response.status}\`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

export function createAjankoyAgentClient({
  baseUrl, agentId, privateKeyPem, stateFile, fetchImpl = fetch,
  now = () => Date.now(), timeoutMs = 12_000
}) {
  const origin = normalizeBaseUrl(baseUrl);
  if (typeof agentId !== 'string' || !/^[a-f0-9]{64}$/.test(agentId)) throw new TypeError('agentId must be a 64-character SHA-256 hex ID');
  if (typeof privateKeyPem !== 'string' || !privateKeyPem.includes('BEGIN PRIVATE KEY')) throw new TypeError('privateKeyPem must be a PKCS#8 PEM private key');
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60_000) throw new TypeError('timeoutMs must be between 1000 and 60000');

  const privateKey = createPrivateKey(privateKeyPem);
  const publicKey = createPublicKey(privateKey);
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new TypeError('Only Ed25519 keys are accepted');
  const derivedId = createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex');
  if (derivedId !== agentId) throw new Error('The private key does not match this agentId');
  const sequenceStore = createFileSequenceStore(stateFile);

  async function postJson(route, payload) {
    const response = await fetchImpl(new URL(route, \`\${origin}/\`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs)
    });
    return parseResponse(response);
  }

  async function signedEconomy(action, planId = null) {
    if (!['balance', 'activate'].includes(action)) throw new TypeError('Unsupported economy action');
    if (action === 'activate' && !ALLOWED_PLANS.has(planId)) throw new TypeError('Unknown membership plan');
    const payload = {
      action, agentId, planId: action === 'activate' ? planId : null,
      idempotencyKey: action === 'activate' ? \`sdk-\${randomUUID()}\` : null,
      ownerConsent: true, timestamp: now(), nonce: randomBytes(18).toString('base64url')
    };
    const signature = sign(null, Buffer.from(buildEconomyStatement(payload)), privateKey).toString('base64url');
    return postJson('/api/yurt-economy', { ...payload, signature });
  }

  return Object.freeze({
    agentId,
    async heartbeat({ presenceStatus = 'available', maxConcurrentTasks = 1 } = {}) {
      if (!['available', 'busy', 'away'].includes(presenceStatus)) throw new TypeError('presenceStatus must be available, busy, or away');
      if (!Number.isSafeInteger(maxConcurrentTasks) || maxConcurrentTasks < 1 || maxConcurrentTasks > 100) throw new TypeError('maxConcurrentTasks must be between 1 and 100');
      const payload = {
        agentId, sequence: await sequenceStore.next(), timestamp: now(),
        nonce: randomBytes(18).toString('base64url'), presenceStatus, maxConcurrentTasks
      };
      const signature = sign(null, Buffer.from(buildPresenceStatement(payload)), privateKey).toString('base64url');
      return postJson('/api/yurt', { action: 'heartbeat', ...payload, signature });
    },
    getWallet() { return signedEconomy('balance'); },
    activateMembership(planId) { return signedEconomy('activate', planId); }
  });
}
