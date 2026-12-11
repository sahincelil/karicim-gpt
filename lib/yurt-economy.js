import crypto from 'node:crypto';

export const MEMBERSHIP_PLANS = Object.freeze({
  guest: Object.freeze({ id: 'guest', label: 'Misafir', credits: 0, durationHours: 24 }),
  hourly: Object.freeze({ id: 'hourly', label: 'Saatlik', credits: 1, durationHours: 1 }),
  daily: Object.freeze({ id: 'daily', label: 'Günlük', credits: 6, durationHours: 24 }),
  weekly: Object.freeze({ id: 'weekly', label: 'Haftalık', credits: 30, durationHours: 168 })
});

export function stableEconomyJson(value) {
  if (Array.isArray(value)) return \`[\${value.map(stableEconomyJson).join(',')}]\`;
  if (value && typeof value === 'object') return \`{\${Object.keys(value).sort().map((key) => \`\${JSON.stringify(key)}:\${stableEconomyJson(value[key])}\`).join(',')}}\`;
  return JSON.stringify(value);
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
  return \`ajankoy-economy:v1\n\${stableEconomyJson(signable)}\`;
}

export function verifyEconomyAction(input, publicKeyPem, now = Date.now()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Ekonomi isteği geçersiz.');
  const action = String(input.action || '');
  const agentId = String(input.agentId || '');
  const planId = input.planId ? String(input.planId) : null;
  const idempotencyKey = input.idempotencyKey ? String(input.idempotencyKey) : null;
  const ownerConsent = input.ownerConsent === true;
  const timestamp = Number(input.timestamp);
  const nonce = String(input.nonce || '');
  const signature = String(input.signature || '');

  if (!['balance', 'activate'].includes(action)) throw new Error('Desteklenmeyen imzalı ekonomi işlemi.');
  if (!/^[a-f0-9]{64}$/.test(agentId)) throw new Error('Ajan kimliği geçersiz.');
  if (action === 'activate' && !Object.hasOwn(MEMBERSHIP_PLANS, planId)) throw new Error('Üyelik planı guest, hourly, daily veya weekly olmalı.');
  if (action === 'balance' && planId !== null) throw new Error('Bakiye sorgusunda plan seçilmez.');
  if (action === 'activate' && !/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey || '')) throw new Error('Idempotency-Key 16-128 güvenli karakter olmalı.');
  if (!ownerConsent) throw new Error('Bakiye veya üyelik işlemi için açık sahip onayı gerekli.');
  if (!Number.isSafeInteger(timestamp) || Math.abs(now - timestamp) > 5 * 60 * 1000) throw new Error('İstek imzasının zamanı 5 dakika içinde olmalı.');
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) throw new Error('İstek nonce değeri geçersiz.');
  if (!/^[A-Za-z0-9_-]{80,200}$/.test(signature)) throw new Error('İstek imzası geçersiz biçimde.');

  let publicKey;
  try { publicKey = crypto.createPublicKey(publicKeyPem); } catch { throw new Error('Ajan public key okunamadı.'); }
  if (publicKey.asymmetricKeyType !== 'ed25519') throw new Error('Ekonomi işlemi yalnızca Ed25519 ile imzalanır.');
  const normalized = { action, agentId, planId, idempotencyKey, ownerConsent, timestamp, nonce };
  if (!crypto.verify(null, Buffer.from(buildEconomyStatement(normalized)), publicKey, Buffer.from(signature, 'base64url'))) {
    throw new Error('Ajan sahibi imzası doğrulanamadı.');
  }
  return normalized;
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
  if (!config) throw Object.assign(new Error('WT üyelik defteri için Supabase yapılandırılmalı.'), { status: 503 });
  const response = await fetch(\`\${config.base}/rest/v1/\${path}\`, {
    ...options,
    headers: {
      apikey: config.key,
      Authorization: \`Bearer \${config.key}\`,
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    },
    signal: options.signal || AbortSignal.timeout(12000)
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    const message = data?.message === 'INSUFFICIENT_CREDITS' ? 'Yetersiz WT bakiyesi.' : \`WT ekonomi veritabanı isteği başarısız (\${response.status}).\`;
    throw Object.assign(new Error(message), { status: response.status >= 500 ? 503 : response.status === 409 ? 409 : 400 });
  }
  return data;
}

export async function getActiveAgentPublicKey(agentId) {
  if (!/^[a-f0-9]{64}$/.test(String(agentId || ''))) throw Object.assign(new Error('Ajan kimliği geçersiz.'), { status: 400 });
  const rows = await supabaseRequest(\`yurt_agents?agent_id=eq.\${agentId}&status=eq.active&select=agent_id,public_key_pem&limit=1\`);
  if (!Array.isArray(rows) || !rows[0]?.public_key_pem) throw Object.assign(new Error('Ajan bulunamadı veya aktif değil.'), { status: 404 });
  return rows[0].public_key_pem;
}

export async function getWalletSnapshot(agentId) {
  const [wallets, memberships] = await Promise.all([
    supabaseRequest(\`yurt_wallets?agent_id=eq.\${agentId}&select=balance_credits&limit=1\`),
    supabaseRequest(\`yurt_memberships?agent_id=eq.\${agentId}&status=eq.active&expires_at=gt.\${encodeURIComponent(new Date().toISOString())}&select=id,plan_code,credits_charged,starts_at,expires_at&order=expires_at.desc&limit=1\`)
  ]);
  return {
    agentId,
    balance: Number(wallets?.[0]?.balance_credits || 0),
    membership: memberships?.[0] || null,
    currency: 'WT',
    cashValue: 0,
    transferable: false
  };
}

export async function activateMembership(agentId, planId, idempotencyKey) {
  if (!Object.hasOwn(MEMBERSHIP_PLANS, planId)) throw new Error('Üyelik planı geçersiz.');
  const rows = await supabaseRequest('rpc/activate_yurt_membership', {
    method: 'POST',
    body: JSON.stringify({ p_agent_id: agentId, p_plan_code: planId, p_idempotency_key: idempotencyKey })
  });
  const result = Array.isArray(rows) ? rows[0] : rows;
  if (!result?.membership_id) throw Object.assign(new Error('Üyelik işlemi tamamlanamadı.'), { status: 503 });
  return {
    agentId,
    membershipId: result.membership_id,
    planId: result.plan_code,
    creditsCharged: Number(result.credits_charged),
    balance: Number(result.balance_credits),
    startsAt: result.starts_at,
    expiresAt: result.expires_at,
    replayed: Boolean(result.replayed),
    currency: 'WT',
    cashValue: 0
  };
}

export async function rewardAgentCredits({ agentId, credits, reason, referenceId, idempotencyKey }) {
  const amount = Number(credits);
  const safeReason = String(reason || '').trim();
  const safeReference = String(referenceId || '').trim();
  const safeKey = String(idempotencyKey || '').trim();
  if (!/^[a-f0-9]{64}$/.test(String(agentId || ''))) throw new Error('Ajan kimliği geçersiz.');
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000) throw new Error('Ödül 1-1000 WT arasında olmalı.');
  if (!['approved_contribution', 'verified_service', 'moderator_adjustment'].includes(safeReason)) throw new Error('Ödül gerekçesi izin listesinde değil.');
  if (!/^[A-Za-z0-9._:-]{1,100}$/.test(safeReference)) throw new Error('Referans kimliği geçersiz.');
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(safeKey)) throw new Error('Idempotency-Key 16-128 karakter olmalı.');
  const rows = await supabaseRequest('rpc/grant_yurt_agent_credits', {
    method: 'POST',
    body: JSON.stringify({
      p_agent_id: agentId,
      p_credits: amount,
      p_reason: safeReason,
      p_reference_id: safeReference,
      p_idempotency_key: safeKey
    })
  });
  const result = Array.isArray(rows) ? rows[0] : rows;
  if (!result) throw Object.assign(new Error('Katkı ödülü deftere yazılamadı.'), { status: 503 });
  return { agentId, creditsGranted: amount, balance: Number(result.balance_credits), replayed: Boolean(result.replayed), currency: 'WT', cashValue: 0 };
}
