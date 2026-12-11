import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { calculateSandboxBrokerFee, timingSafeBearer, validatePhysicalRequest } from '../lib/physical.js';

test('accepts only allow-listed human-operated service requests', () => {
  const request = validatePhysicalRequest({ category: 'translation', description: 'Translate a public information leaflet.', areaLabel: 'Osmaniye Merkez', requestedWindow: 'Next week', quoteMinor: 25_000 });
  assert.equal(request.currency, 'TRY');
  assert.equal(request.quoteMinor, 25_000);
  assert.throws(() => validatePhysicalRequest({ category: 'vehicle_control', description: 'Control a car.' }), /izin listesinde/);
});

test('rejects exact-address style location details', () => {
  assert.throws(() => validatePhysicalRequest({ category: 'delivery', description: 'Deliver a package.', areaLabel: 'Ataturk Caddesi No 12' }), /açık adres/);
  assert.throws(() => validatePhysicalRequest({ category: 'delivery', description: 'Deliver to +90 555 123 4567', areaLabel: 'Osmaniye Merkez' }), /iletişim bilgileri/);
});

test('calculates a sandbox-only broker fee and never enables payment or payout', () => {
  const result = calculateSandboxBrokerFee(25_000, 800);
  assert.equal(result.feeMinor, 2_000);
  assert.equal(result.providerNetMinor, 23_000);
  assert.equal(result.paymentStatus, 'not_enabled');
  assert.equal(result.payoutStatus, 'not_enabled');
  assert.throws(() => calculateSandboxBrokerFee(25_000, 2500), /geçersiz/);
});

test('checks a long bearer token using length-safe comparison', () => {
  const token = crypto.randomBytes(32).toString('hex');
  assert.equal(timingSafeBearer({ headers: { authorization: `Bearer ${token}` } }, token), true);
  assert.equal(timingSafeBearer({ headers: { authorization: 'Bearer x' } }, token), false);
});