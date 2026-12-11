import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { constantTimeTokenMatch, normalizeCloudTask, validateOperatorDecision } from '../workers/pc-node/core.mjs';

const id = crypto.randomUUID();
const task = {
  id,
  category: 'document_support',
  description: 'Prepare a public information leaflet.',
  area_label: 'Osmaniye Merkez',
  requested_window: 'Weekday afternoon',
  gross_minor: 25_000,
  commission_minor: 2_000,
  provider_net_minor: 23_000,
  mode: 'sandbox_only',
  payment_status: 'not_enabled',
  payout_status: 'not_enabled',
  status: 'claimed',
  worker_id: 'pc-human-bridge-01'
};

test('requires separate long node and operator bearer tokens', () => {
  const good = crypto.randomBytes(32).toString('hex');
  assert.equal(constantTimeTokenMatch(good, good), true);
  assert.equal(constantTimeTokenMatch('bad', good), false);
  assert.equal(constantTimeTokenMatch('short', 'short'), false);
});

test('accepts only sandbox tasks from the allow-listed service categories', () => {
  const normalized = normalizeCloudTask(task, 'pc-human-bridge-01');
  assert.equal(normalized.id, id);
  assert.equal(normalized.status, 'awaiting_operator');
  assert.equal(normalized.paymentStatus, 'not_enabled');
  assert.throws(() => normalizeCloudTask({ ...task, category: 'vehicle_control' }), /izin listesinde/);
  assert.throws(() => normalizeCloudTask({ ...task, mode: 'live' }, 'pc-human-bridge-01'), /yalnızca sandbox/);
  assert.throws(() => normalizeCloudTask({ ...task, worker_id: 'other-node' }, 'pc-human-bridge-01'), /başka bir PC düğümüne/);
  assert.throws(() => normalizeCloudTask({ ...task, status: 'queued' }, 'pc-human-bridge-01'), /atanmış görevleri/);
  assert.throws(() => normalizeCloudTask({ ...task, area_label: 'Ataturk Caddesi No 2' }, 'pc-human-bridge-01'), /açık adres/);
});

test('rejects jobs with enabled money movement', () => {
  assert.throws(() => normalizeCloudTask({ ...task, payment_status: 'paid' }), /yalnızca sandbox/);
  assert.throws(() => normalizeCloudTask({ ...task, payout_status: 'paid' }), /yalnızca sandbox/);
});

test('operator must approve before human dispatch and complete with a note', () => {
  assert.deepEqual(validateOperatorDecision({ decision: 'approve', note: 'Reviewed' }, 'awaiting_operator'), { decision: 'approve', note: 'Reviewed' });
  assert.throws(() => validateOperatorDecision({ decision: 'complete', note: 'done ok' }, 'awaiting_operator'), /insan hizmet sağlayıcısına/);
  assert.throws(() => validateOperatorDecision({ decision: 'complete', note: 'x' }, 'approved_for_human_dispatch'), /en az 6/);
  assert.deepEqual(validateOperatorDecision({ decision: 'complete', note: 'Human provider confirmed completion.' }, 'approved_for_human_dispatch').decision, 'complete');
});