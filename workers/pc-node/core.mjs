import crypto from 'node:crypto';

export const SAFE_CATEGORIES = new Set([
  'delivery',
  'document_support',
  'translation',
  'creative',
  'appointment_coordination',
  'general_assistance'
]);

export function constantTimeTokenMatch(supplied, expected) {
  const a = Buffer.from(String(supplied || ''));
  const b = Buffer.from(String(expected || ''));
  return b.length >= 32 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function normalizeCloudTask(task, expectedWorkerId) {
  if (!task || typeof task !== 'object' || Array.isArray(task)) throw new Error('Cloud task geçersiz.');
  const id = String(task.id || '');
  const category = String(task.category || '');
  const description = String(task.description || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Cloud task id geçersiz.');
  if (task.status !== 'claimed') throw new Error('PC düğümü yalnızca kendisine atanmış görevleri kabul eder.');
  if (expectedWorkerId && String(task.worker_id || '') !== expectedWorkerId) throw new Error('Görev başka bir PC düğümüne atanmış.');
  if (!SAFE_CATEGORIES.has(category)) throw new Error('Fiziksel görev kategorisi izin listesinde değil.');
  if (!description || description.length > 400) throw new Error('Görev açıklaması geçersiz.');
  const areaLabel = String(task.area_label || '');
  if (areaLabel.length > 60 || /\d|\b(?:sokak|sokağı|sokagi|cadde|caddesi|mahalle|daire|apartman|apt\.?|kapı no|kapi no)\b/i.test(areaLabel)) throw new Error('Görev konumu açık adres içeremez.');
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(description) || /\+?\d[\d\s().-]{6,}\d/.test(description)) throw new Error('Görev açıklaması iletişim bilgisi içeremez.');
  const grossMinor = task.gross_minor === null || task.gross_minor === undefined ? null : Number(task.gross_minor);
  const feeMinor = task.commission_minor === null || task.commission_minor === undefined ? null : Number(task.commission_minor);
  const providerNetMinor = task.provider_net_minor === null || task.provider_net_minor === undefined ? null : Number(task.provider_net_minor);
  for (const amount of [grossMinor, feeMinor, providerNetMinor]) {
    if (amount !== null && (!Number.isSafeInteger(amount) || amount < 0 || amount > 100_000_000)) throw new Error('Sandbox teklif tutarı geçersiz.');
  }
  if (task.payment_status !== 'not_enabled' || task.payout_status !== 'not_enabled' || task.mode !== 'sandbox_only') {
    throw new Error('PC düğümü yalnızca sandbox görevlerini kabul eder.');
  }
  return {
    id,
    category,
    description,
    areaLabel: areaLabel.slice(0, 60),
    requestedWindow: String(task.requested_window || '').slice(0, 100),
    grossMinor,
    commissionMinor: feeMinor,
    providerNetMinor,
    currency: 'TRY',
    status: 'awaiting_operator',
    mode: 'sandbox_only',
    paymentStatus: 'not_enabled',
    payoutStatus: 'not_enabled',
    receivedAt: new Date().toISOString()
  };
}

export function validateOperatorDecision(input, currentStatus) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Operatör kararı geçersiz.');
  const decision = String(input.decision || '');
  const note = String(input.note || '').trim();
  if (!['approve', 'reject', 'complete'].includes(decision)) throw new Error('İzin verilen kararlar: approve, reject, complete.');
  if (decision === 'approve' && currentStatus !== 'awaiting_operator') throw new Error('Yalnızca operatör bekleyen görev onaylanabilir.');
  if (decision === 'reject' && currentStatus !== 'awaiting_operator') throw new Error('Yalnızca operatör bekleyen görev reddedilebilir.');
  if (decision === 'complete' && currentStatus !== 'approved_for_human_dispatch') throw new Error('Yalnızca insan hizmet sağlayıcısına devredilmiş görev tamamlanabilir.');
  if (note.length > 400 || (decision === 'complete' && note.length < 6)) throw new Error('Not en fazla 400 karakter olmalı; tamamlanma özeti en az 6 karakter olmalı.');
  return { decision, note };
}