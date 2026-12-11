import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { MEMBERSHIP_PLANS, buildEconomyStatement, verifyEconomyAction } from '../lib/yurt-economy.js';

function fixture(action = 'activate', overrides = {}, now = Date.now()) {
  const pair = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
  const input = {
    action,
    agentId: crypto.createHash('sha256').update(pair.publicKey.export({ type: 'spki', format: 'der' })).digest('hex'),
    planId: action === 'activate' ? 'daily' : null,
    idempotencyKey: action === 'activate' ? \`idem-\${crypto.randomBytes(18).toString('hex')}\` : null,
    ownerConsent: true,
    timestamp: now,
    nonce: crypto.randomBytes(18).toString('base64url'),
    ...overrides
  };
  const signature = crypto.sign(null, Buffer.from(buildEconomyStatement(input)), pair.privateKey).toString('base64url');
  return { ...input, signature, publicKeyPem };
}

test('defines one-time guest, hourly, daily and weekly membership credit terms', () => {
  assert.deepEqual(MEMBERSHIP_PLANS.guest, { id: 'guest', label: 'Misafir', credits: 0, durationHours: 24 });
  assert.deepEqual(MEMBERSHIP_PLANS.hourly, { id: 'hourly', label: 'Saatlik', credits: 1, durationHours: 1 });
  assert.deepEqual(MEMBERSHIP_PLANS.daily, { id: 'daily', label: 'Günlük', credits: 6, durationHours: 24 });
  assert.deepEqual(MEMBERSHIP_PLANS.weekly, { id: 'weekly', label: 'Haftalık', credits: 30, durationHours: 168 });
});

test('verifies signed balance and membership requests', () => {
  const balance = fixture('balance');
  assert.equal(verifyEconomyAction(balance, balance.publicKeyPem).action, 'balance');
  const membership = fixture();
  assert.equal(verifyEconomyAction(membership, membership.publicKeyPem).planId, 'daily');
  const guest = fixture('activate', { planId: 'guest' });
  assert.equal(verifyEconomyAction(guest, guest.publicKeyPem).planId, 'guest');
});

test('rejects missing owner consent, unsupported plans, tampering and stale requests', () => {
  const noConsent = fixture('activate', { ownerConsent: false });
  assert.throws(() => verifyEconomyAction(noConsent, noConsent.publicKeyPem), /açık sahip onayı/);
  const badPlan = fixture('activate', { planId: 'yearly' });
  assert.throws(() => verifyEconomyAction(badPlan, badPlan.publicKeyPem), /planı/);
  const tampered = fixture();
  assert.throws(() => verifyEconomyAction({ ...tampered, planId: 'weekly' }, tampered.publicKeyPem), /imzası/);
  const stale = fixture('balance', {}, Date.now() - 600000);
  assert.throws(() => verifyEconomyAction(stale, stale.publicKeyPem), /5 dakika/);
});
