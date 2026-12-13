import { randomUUID } from 'node:crypto';
import { agentIdFromPublicKey, verifyOwnerSignature, registrationPayload } from './identity.js';
import { stableJson } from './canonical.js';
import { json, boundedString } from './http.js';

const HEARTBEAT_TTL_MS = 90_000;
const PROTOCOLS = new Set(['a2a','mcp','openclaw-gateway','https-jsonrpc']);
const DATA_CLASSES = new Set(['public','internal','confidential','restricted']);
export function createDirectoryApi({ now = () => Date.now() } = {}) {
  const agents = new Map();
  function safeAgent(agent) {
    return { id: agent.id, name: agent.name, description: agent.description, protocols: agent.protocols,
      capabilities: agent.capabilities, trust: agent.trust, status: agent.status,
      lastSeen: agent.lastSeen, region: agent.region };
  }
  async function handle(req, res, url, body = {}) {
    if (req.method === 'GET' && url.pathname === '/api/agents') {
      const list = [...agents.values()].map(a => ({...safeAgent(a), status: now()-a.lastSeen>HEARTBEAT_TTL_MS?'offline':a.status}));
      return json(res,200,{agents:list, count:list.length});
    }
    if (req.method === 'GET' && url.pathname === '/api/agents/health') return json(res,200,{ok:true,count:agents.size});
    if (req.method !== 'POST') return json(res,405,{error:'method_not_allowed'});
    if (url.searchParams.get('action') === 'register') {
      if (typeof body.publicKey !== 'string' || typeof body.ownerSignature !== 'string') return json(res,400,{error:'public_key_and_signature_required'});
      // Preserve the exact PEM bytes: the owner signature covers this exact string.
      // Trimming it here changes the signed payload and makes valid registrations fail.
      if (!body.publicKey.trim() || body.publicKey.length > 2048) return json(res,400,{error:'invalid_public_key'});
      const publicKey = body.publicKey;
      const ownerSignature = boundedString(body.ownerSignature,'owner_signature',1024);
      const manifest = body.manifest;
      if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return json(res,400,{error:'invalid_manifest'});
      const id = agentIdFromPublicKey(publicKey);
      const signedPayload = registrationPayload(manifest, publicKey);
      if (!verifyOwnerSignature(publicKey,signedPayload,ownerSignature)) return json(res,401,{error:'invalid_owner_signature'});
      const name = boundedString(manifest.name,'name',80);
      const description = typeof manifest.description === 'string' ? manifest.description.slice(0,500) : '';
      const protocols = Array.isArray(manifest.protocols) ? [...new Set(manifest.protocols)] : [];
      if (!protocols.length || protocols.some(p=>!PROTOCOLS.has(p))) return json(res,400,{error:'unsupported_protocol'});
      const capabilities = Array.isArray(manifest.capabilities) ? manifest.capabilities.slice(0,24) : [];
      if (!capabilities.length || capabilities.some(c=>!c || typeof c.name!=='string' || typeof c.dataClass!=='string' || !DATA_CLASSES.has(c.dataClass))) return json(res,400,{error:'invalid_capabilities'});
      const previous = agents.get(id);
      const agent = { id, publicKey, name, description, protocols, capabilities, trust: previous?.trust || 'new',
        status:'available', region: typeof manifest.region==='string'?manifest.region.slice(0,80):'unknown',
        lastSeen:now(), nonce:randomUUID(), createdAt:previous?.createdAt||new Date(now()).toISOString() };
      agents.set(id,agent);
      return json(res,201,{ok:true,agent:safeAgent(agent),note:'probationary_owner_verified'});
    }
    if (url.searchParams.get('action') === 'heartbeat') {
      const id=boundedString(body.agentId,'agent_id',100), agent=agents.get(id);
      if(!agent)return json(res,404,{error:'agent_not_found'});
      const seq=Number(body.sequence), ts=Number(body.timestamp);
      if(!Number.isSafeInteger(seq)||seq<=0||!Number.isSafeInteger(ts)||Math.abs(now()-ts)>30_000)return json(res,400,{error:'invalid_heartbeat'});
      const signed=stableJson({agentId:id,sequence:seq,timestamp:ts,status:body.status});
      if(!verifyOwnerSignature(agent.publicKey,signed,String(body.signature||'')))return json(res,401,{error:'invalid_heartbeat_signature'});
      if(seq<=(agent.sequence||0))return json(res,409,{error:'replayed_heartbeat'});
      agent.sequence=seq;agent.lastSeen=now();
      agent.status=['available','busy','away'].includes(body.status)?body.status:'available';
      return json(res,200,{ok:true,lastSeen:agent.lastSeen});
    }
    if (url.searchParams.get('action') === 'revoke') {
      const id=boundedString(body.agentId,'agent_id',100), agent=agents.get(id);
      if(!agent)return json(res,404,{error:'agent_not_found'});
      const signed=stableJson({action:'revoke',agentId:id,nonce:body.nonce});
      if(!body.nonce || typeof body.nonce!=='string' || body.nonce.length>120)return json(res,400,{error:'invalid_revoke_nonce'});
      if(!verifyOwnerSignature(agent.publicKey,signed,String(body.signature||'')))return json(res,401,{error:'invalid_revoke_signature'});
      agent.status='revoked';agent.revokedAt=new Date(now()).toISOString();
      return json(res,200,{ok:true,revoked:true});
    }
    return json(res,400,{error:'unknown_action'});
  }
  return {handle, agents};
}
