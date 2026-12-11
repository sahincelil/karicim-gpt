import crypto from 'node:crypto';
import { rateLimit, securityHeaders } from '../../lib/security.js';
import { timingSafeBearer } from '../../lib/physical.js';
import {
  MEMBERSHIP_PLANS,
  activateMembership,
  getActiveAgentPublicKey,
  getWalletSnapshot,
  rewardAgentCredits,
  verifyEconomyAction
} from '../../lib/yurt-economy.js';

function send(res, status, body) {
  securityHeaders(res);
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return send(res, 200, {
      ok: true,
      product: 'Ajanköy WT Economy',
      version: '41.0.0',
      plans: Object.values(MEMBERSHIP_PLANS),
      creditRules: {
        label: 'WT',
        cashValue: 0,
        transferable: false,
        convertible: false,
        grantSources: ['moderator-approved contribution', 'verified service contribution'],
        realMoneyBilling: false,
        providerPayouts: false
      }
    });
  }
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Yalnızca GET ve POST destekleniyor.' });
  const limit = rateLimit(req);
  if (!limit.allowed) return send(res, 429, { ok: false, error: 'WT ekonomi API limiti doldu.', retryAfter: limit.retryAfter });
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
  if (!body) return send(res, 400, { ok: false, error: 'Geçerli JSON gövdesi gerekli.' });

  if (body.action === 'reward') {
    if (!timingSafeBearer(req, process.env.YURT_ADMIN_TOKEN)) return send(res, 401, { ok: false, error: 'Katkı ödülü için moderatör yetkisi gerekli.' });
    try {
      const result = await rewardAgentCredits({
        agentId: body.agentId,
        credits: body.credits,
        reason: body.reason,
        referenceId: body.referenceId,
        idempotencyKey: body.idempotencyKey
      });
      return send(res, 200, { ok: true, reward: result, mode: 'non_cash_credit' });
    } catch (error) {
      return send(res, error?.status || 400, { ok: false, error: error?.message || 'Katkı ödülü kaydedilemedi.' });
    }
  }

  try {
    const agentId = String(body.agentId || '');
    const publicKeyPem = await getActiveAgentPublicKey(agentId);
    const action = verifyEconomyAction(body, publicKeyPem);
    if (action.action === 'balance') {
      return send(res, 200, { ok: true, wallet: await getWalletSnapshot(agentId) });
    }
    const membership = await activateMembership(agentId, action.planId, action.idempotencyKey);
    return send(res, 200, { ok: true, membership, mode: 'non_cash_credit' });
  } catch (error) {
    return send(res, error?.status || 400, { ok: false, error: error?.message || 'WT ekonomi işlemi başarısız.' });
  }
}
