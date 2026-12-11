import crypto from 'node:crypto';

export const PHYSICAL_CATEGORIES = new Set([
  'delivery',
  'document_support',
  'translation',
  'creative',
  'appointment_coordination',
  'general_assistance'
]);

export function timingSafeBearer(req, expected) {
  const supplied = String(req?.headers?.authorization || '').replace(/^Bearer\s+/i, '');
  const left = Buffer.from(String(expected || ''));
  const right = Buffer.from(supplied);
  return left.length >= 32 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function validatePhysicalRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Talep gövdesi geçersiz.');
  const category = String(input.category || '').trim();
  const description = String(input.description || '').trim();
  const areaLabel = String(input.areaLabel || '').trim();
  const requestedWindow = String(input.requestedWindow || '').trim();
  const quoteMinor = input.quoteMinor === undefined || input.quoteMinor === null || input.quoteMinor === ''
    ? null
    : Number(input.quoteMinor);

  if (!PHYSICAL_CATEGORIES.has(category)) throw new Error('Bu fiziksel hizmet kategorisi izin listesinde değil.');
  if (!description || description.length > 400) throw new Error('Açıklama 1-400 karakter olmalı.');
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(description)) throw new Error('Açıklamada kontrol karakterleri olamaz.');
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(description) || /\+?\d[\d\s().-]{6,}\d/.test(description)) throw new Error('Açıklamaya telefon veya e-posta gibi kişisel iletişim bilgileri eklenmemeli.');
  if (areaLabel.length > 60 || /\d|\b(?:sokak|sokağı|sokagi|cadde|caddesi|mahalle|daire|apartman|apt\.?|kapı no|kapi no)\b/i.test(areaLabel)) {
    throw new Error('Konum alanında yalnızca şehir/ilçe düzeyi kullanılmalı; açık adres veya kapı bilgisi girilmemeli.');
  }
  if (requestedWindow.length > 100) throw new Error('Zaman aralığı en fazla 100 karakter olmalı.');
  if (quoteMinor !== null && (!Number.isSafeInteger(quoteMinor) || quoteMinor < 0 || quoteMinor > 100_000_000)) {
    throw new Error('Test teklifi kuruş cinsinden geçerli bir tam sayı olmalı.');
  }

  return {
    category,
    description,
    areaLabel,
    requestedWindow,
    quoteMinor,
    currency: 'TRY'
  };
}

export function calculateSandboxBrokerFee(quoteMinor, feeBps = 800) {
  const grossMinor = Number(quoteMinor);
  const basisPoints = Number(feeBps);
  if (!Number.isSafeInteger(grossMinor) || grossMinor < 0 || !Number.isSafeInteger(basisPoints) || basisPoints < 0 || basisPoints > 1500) {
    throw new Error('Sandbox komisyon girdisi geçersiz.');
  }
  const feeMinor = Math.round(grossMinor * basisPoints / 10_000);
  return {
    grossMinor,
    feeBps: basisPoints,
    feeMinor,
    providerNetMinor: grossMinor - feeMinor,
    currency: 'TRY',
    mode: 'sandbox_only',
    paymentStatus: 'not_enabled',
    payoutStatus: 'not_enabled'
  };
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
  if (!config) throw Object.assign(new Error('Fiziksel görev kuyruğu için Supabase yapılandırılmalı.'), { status: 503 });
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
  if (!response.ok) throw Object.assign(new Error(`Fiziksel görev veritabanı isteği başarısız (${response.status}).`), { status: response.status >= 500 ? 503 : 400 });
  return data;
}

export async function createPhysicalTask(input, idempotencyKey, now = new Date()) {
  const request = validatePhysicalRequest(input);
  const safeKey = String(idempotencyKey || '').trim();
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(safeKey)) throw new Error('Idempotency-Key başlığı 16-128 güvenli karakter olmalı.');
  const feeBps = Number(process.env.PHYSICAL_BROKER_FEE_BPS || 800);
  const quote = request.quoteMinor === null ? null : calculateSandboxBrokerFee(request.quoteMinor, feeBps);
  const row = {
    idempotency_key: safeKey,
    requester_agent_id: String(input.requesterAgentId || '').slice(0, 64) || null,
    category: request.category,
    description: request.description,
    area_label: request.areaLabel || null,
    requested_window: request.requestedWindow || null,
    gross_minor: quote?.grossMinor ?? null,
    fee_bps: quote?.feeBps ?? feeBps,
    commission_minor: quote?.feeMinor ?? null,
    provider_net_minor: quote?.providerNetMinor ?? null,
    currency: 'TRY',
    status: 'queued',
    mode: 'sandbox_only',
    payment_status: 'not_enabled',
    payout_status: 'not_enabled',
    created_at: now.toISOString(),
    updated_at: now.toISOString()
  };
  const result = await supabaseRequest('physical_tasks?on_conflict=idempotency_key', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify(row)
  });
  let task = Array.isArray(result) ? result[0] : null;
  if (!task) {
    const existing = await supabaseRequest(`physical_tasks?idempotency_key=eq.${encodeURIComponent(safeKey)}&limit=1`);
    task = Array.isArray(existing) ? existing[0] : null;
  }
  if (!task?.id) throw Object.assign(new Error('Görev kaydı oluşturulamadı.'), { status: 503 });
  const persistedQuote = task.gross_minor === null || task.gross_minor === undefined ? null : {
    grossMinor: Number(task.gross_minor),
    feeBps: Number(task.fee_bps),
    feeMinor: Number(task.commission_minor),
    providerNetMinor: Number(task.provider_net_minor),
    currency: 'TRY',
    mode: 'sandbox_only',
    paymentStatus: 'not_enabled',
    payoutStatus: 'not_enabled'
  };
  return { task, quote: persistedQuote };
}

export async function claimPhysicalTask(workerId) {
  const safeWorkerId = String(workerId || '').trim();
  if (!/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(safeWorkerId)) throw new Error('PC düğüm kimliği geçersiz.');
  const result = await supabaseRequest('rpc/claim_yurt_physical_task', {
    method: 'POST',
    body: JSON.stringify({ p_worker_id: safeWorkerId })
  });
  const task = Array.isArray(result) ? result[0] : result;
  return { task: task?.id ? task : null };
}

const TRANSITIONS = {
  received: { from: 'claimed', to: 'awaiting_operator' },
  approved: { from: 'awaiting_operator', to: 'approved_for_human_dispatch' },
  rejected: { from: 'awaiting_operator', to: 'rejected' },
  completed: { from: 'approved_for_human_dispatch', to: 'completed' }
};

export async function reportPhysicalTask({ taskId, workerId, action, note = '' }, now = new Date()) {
  const transition = TRANSITIONS[action];
  if (!transition) throw new Error('Geçersiz fiziksel görev geçişi.');
  if (!/^[0-9a-f-]{36}$/i.test(String(taskId || ''))) throw new Error('Görev kimliği geçersiz.');
  if (!/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(String(workerId || ''))) throw new Error('PC düğüm kimliği geçersiz.');
  const safeNote = String(note || '').trim();
  if (safeNote.length > 400) throw new Error('Operatör notu en fazla 400 karakter olabilir.');
  if (action === 'completed' && !safeNote) throw new Error('Tamamlandı kaydı için insan operatörün kısa kanıt özeti gerekli.');

  const update = {
    status: transition.to,
    updated_at: now.toISOString(),
    ...(action === 'received' ? { received_at: now.toISOString() } : {}),
    ...(action === 'approved' ? { operator_approved_at: now.toISOString(), operator_note: safeNote || null } : {}),
    ...(action === 'rejected' ? { rejected_at: now.toISOString(), operator_note: safeNote || null } : {}),
    ...(action === 'completed' ? { completed_at: now.toISOString(), completion_summary: safeNote, commission_status: 'sandbox_completed' } : {})
  };
  const result = await supabaseRequest(`physical_tasks?id=eq.${encodeURIComponent(taskId)}&worker_id=eq.${encodeURIComponent(workerId)}&status=eq.${transition.from}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(update)
  });
  if (!Array.isArray(result) || !result.length) throw Object.assign(new Error('Görev bulunamadı veya bu durum geçişine izin verilmiyor.'), { status: 409 });
  return { task: result[0] };
}

export async function getSandboxBrokerSummary() {
  const rows = await supabaseRequest('physical_broker_ledger?select=task_id,gross_minor,commission_minor,provider_net_minor,currency,mode,payment_status,payout_status,created_at&order=created_at.desc&limit=1000');
  const entries = Array.isArray(rows) ? rows : [];
  return {
    mode: 'sandbox_only',
    entries: entries.length,
    grossMinor: entries.reduce((sum, row) => sum + Number(row.gross_minor || 0), 0),
    commissionMinor: entries.reduce((sum, row) => sum + Number(row.commission_minor || 0), 0),
    providerNetMinor: entries.reduce((sum, row) => sum + Number(row.provider_net_minor || 0), 0),
    currency: 'TRY',
    paymentStatus: 'not_enabled',
    payoutStatus: 'not_enabled',
    note: 'Bu defter test komisyonlarını toplar; para tahsilatı veya satıcı ödemesi yapmaz.'
  };
}
