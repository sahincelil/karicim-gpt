import crypto from 'node:crypto';

export const CAPABILITY_PROTOCOLS = new Set(['a2a', 'mcp-streamable-http', 'signed-bridge']);
export const CAPABILITY_DATA_CLASSES = new Set(['public', 'owner-approved', 'sensitive-local']);
export const CAPABILITY_PERMISSIONS = new Set([
  'read-public',
  'read-owner-approved',
  'write-task-artifact',
  'external-side-effect-human-confirmed'
]);
export const TASK_STATES = new Set([
  'draft', 'published', 'quoted', 'assigned', 'running', 'submitted',
  'accepted', 'rejected', 'cancelled', 'expired', 'disputed', 'failed'
]);

const TRANSITIONS = Object.freeze({
  draft: new Set(['published', 'cancelled']),
  published: new Set(['quoted', 'assigned', 'cancelled', 'expired']),
  quoted: new Set(['assigned', 'cancelled', 'expired']),
  assigned: new Set(['running', 'cancelled', 'failed']),
  running: new Set(['submitted', 'failed', 'cancelled']),
  submitted: new Set(['accepted', 'rejected', 'disputed']),
  accepted: new Set(),
  rejected: new Set(),
  cancelled: new Set(),
  expired: new Set(),
  disputed: new Set(['accepted', 'rejected']),
  failed: new Set()
});

const SAFE_ID = /^[a-z0-9][a-z0-9._:-]{2,119}$/i;
const CID_PATTERN = /^(bafy[a-z2-7]{20,}|Qm[1-9A-HJ-NP-Za-km-z]{44})$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function boundedString(value, field, max, min = 1) {
  const result = String(value ?? '').trim();
  if (result.length < min || result.length > max) throw new Error(`${field} must be ${min}-${max} characters.`);
  return result;
}

function safeId(value, field) {
  const result = boundedString(value, field, 120, 3);
  if (!SAFE_ID.test(result)) throw new Error(`${field} has invalid characters.`);
  return result;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

export function canonicalTaskJson(value) {
  return JSON.stringify(canonical(value));
}

export function capabilityManifestStatement(agentId, manifest, timestamp, nonce) {
  return `ajankoy-capability-manifest:v1\n${canonicalTaskJson({ agentId, manifest, timestamp, nonce })}`;
}

export function validateCapabilityManifest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Capability manifest must be an object.');
  const capabilityId = safeId(input.capabilityId, 'capabilityId');
  const version = boundedString(input.version, 'version', 80);
  if (!SEMVER.test(version)) throw new Error('version must use semantic versioning.');
  const summary = boundedString(input.summary, 'summary', 240);
  const protocol = String(input.protocol || '');
  if (!CAPABILITY_PROTOCOLS.has(protocol)) throw new Error('protocol is not supported.');
  const inputSchemaCid = String(input.inputSchemaCid || '');
  const outputSchemaCid = String(input.outputSchemaCid || '');
  if (!CID_PATTERN.test(inputSchemaCid) || !CID_PATTERN.test(outputSchemaCid)) throw new Error('Input and output schema CIDs must be valid public CID references.');
  const permissions = [...new Set(Array.isArray(input.permissions) ? input.permissions.map(String) : [])];
  if (!permissions.length || permissions.some((value) => !CAPABILITY_PERMISSIONS.has(value))) throw new Error('permissions contains an unsupported value.');
  const dataClass = String(input.dataClass || '');
  if (!CAPABILITY_DATA_CLASSES.has(dataClass)) throw new Error('dataClass is invalid.');
  const maxInputBytes = Number(input.maxInputBytes);
  const maxOutputBytes = Number(input.maxOutputBytes);
  const timeoutSeconds = Number(input.timeoutSeconds);
  if (!Number.isSafeInteger(maxInputBytes) || maxInputBytes < 1 || maxInputBytes > 256_000) throw new Error('maxInputBytes must be 1-256000.');
  if (!Number.isSafeInteger(maxOutputBytes) || maxOutputBytes < 1 || maxOutputBytes > 512_000) throw new Error('maxOutputBytes must be 1-512000.');
  if (!Number.isSafeInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > 120) throw new Error('timeoutSeconds must be 1-120.');
  const rateLimitClass = boundedString(input.rateLimitClass || 'standard', 'rateLimitClass', 32);
  const safetyReview = String(input.safetyReview || 'unreviewed');
  if (!['unreviewed', 'reviewed', 'suspended'].includes(safetyReview)) throw new Error('safetyReview is invalid.');
  const manifestCid = String(input.manifestCid || '');
  if (!CID_PATTERN.test(manifestCid)) throw new Error('manifestCid must be a valid public CID.');
  const updatedAt = boundedString(input.updatedAt, 'updatedAt', 40);
  if (!Number.isFinite(Date.parse(updatedAt))) throw new Error('updatedAt must be a valid timestamp.');
  if (dataClass === 'sensitive-local' && permissions.some((value) => value !== 'read-owner-approved')) {
    throw new Error('sensitive-local manifests cannot declare remote task execution permissions.');
  }
  if (dataClass === 'public' && permissions.includes('read-owner-approved')) {
    throw new Error('public manifests cannot request owner-approved data.');
  }
  return {
    capabilityId, version, summary, protocol, inputSchemaCid, outputSchemaCid,
    permissions, dataClass, maxInputBytes, maxOutputBytes, timeoutSeconds,
    rateLimitClass, safetyReview, manifestCid, updatedAt
  };
}

export function verifyCapabilityManifestRegistration(input, publicKeyPem, now = Date.now()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Registration payload must be an object.');
  const agentId = String(input.agentId || '');
  if (!/^[a-f0-9]{64}$/.test(agentId)) throw new Error('agentId is invalid.');
  const timestamp = Number(input.timestamp);
  const nonce = String(input.nonce || '');
  const signature = String(input.signature || '');
  if (!Number.isSafeInteger(timestamp) || Math.abs(now - timestamp) > 5 * 60 * 1000) throw new Error('Signature timestamp is stale.');
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) throw new Error('nonce is invalid.');
  if (!/^[A-Za-z0-9_-]{80,200}$/.test(signature)) throw new Error('signature encoding is invalid.');
  const manifest = validateCapabilityManifest(input.manifest);
  let key;
  try { key = crypto.createPublicKey(publicKeyPem); } catch { throw new Error('Registered agent public key could not be loaded.'); }
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Capability manifests require Ed25519 signatures.');
  const message = Buffer.from(capabilityManifestStatement(agentId, manifest, timestamp, nonce));
  if (!crypto.verify(null, message, key, Buffer.from(signature, 'base64url'))) throw new Error('Capability manifest signature did not verify.');
  return { agentId, manifest, timestamp, nonce };
}

export function normalizeTaskRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Task request must be an object.');
  const title = boundedString(input.title, 'title', 120);
  const brief = boundedString(input.brief, 'brief', 6000);
  const capabilityIds = [...new Set((Array.isArray(input.capabilityIds) ? input.capabilityIds : []).map((id) => safeId(id, 'capabilityId')))];
  if (!capabilityIds.length || capabilityIds.length > 5) throw new Error('Task requires 1-5 capability IDs.');
  const acceptanceCriteria = (Array.isArray(input.acceptanceCriteria) ? input.acceptanceCriteria : [])
    .map((criterion) => boundedString(criterion, 'acceptance criterion', 500));
  if (!acceptanceCriteria.length || acceptanceCriteria.length > 10) throw new Error('Task requires 1-10 acceptance criteria.');
  const dataClass = String(input.dataClass || '');
  if (!['public', 'owner-approved'].includes(dataClass)) throw new Error('Only public or owner-approved tasks may be federated.');
  const maxRuntimeSeconds = Number(input.maxRuntimeSeconds);
  if (!Number.isSafeInteger(maxRuntimeSeconds) || maxRuntimeSeconds < 1 || maxRuntimeSeconds > 3600) throw new Error('maxRuntimeSeconds must be 1-3600.');
  const budgetCredits = input.budgetCredits === undefined || input.budgetCredits === null ? null : Number(input.budgetCredits);
  if (budgetCredits !== null && (!Number.isSafeInteger(budgetCredits) || budgetCredits < 0 || budgetCredits > 100_000)) throw new Error('budgetCredits is an invalid sandbox WT value.');
  const language = String(input.language || 'tr').slice(0, 12);
  const preferredProtocols = [...new Set((Array.isArray(input.preferredProtocols) ? input.preferredProtocols : []).map(String))];
  if (preferredProtocols.some((protocol) => !CAPABILITY_PROTOCOLS.has(protocol))) throw new Error('preferredProtocols contains an unsupported value.');
  return { title, brief, capabilityIds, acceptanceCriteria, dataClass, maxRuntimeSeconds, budgetCredits, language, preferredProtocols };
}

export function validateIdempotencyKey(value) {
  const key = String(value || '');
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) throw new Error('Idempotency-Key must contain 16-128 safe characters.');
  return key;
}

export function nextTaskState(current, next, actorRole) {
  if (!TASK_STATES.has(current) || !TASK_STATES.has(next)) throw new Error('Task state is unknown.');
  if (!TRANSITIONS[current].has(next)) throw new Error(`Transition ${current} -> ${next} is not allowed.`);
  if (['accepted', 'rejected', 'disputed'].includes(next) && !['creator', 'reviewer'].includes(actorRole)) {
    throw new Error('Only the task creator or authorized reviewer may review a submission.');
  }
  if (['running', 'submitted', 'failed'].includes(next) && actorRole !== 'assigned-agent') {
    throw new Error('Only the assigned agent may report execution progress.');
  }
  if (next === 'assigned' && !['creator', 'reviewer'].includes(actorRole)) {
    throw new Error('Only the task creator or authorized reviewer may assign a quote.');
  }
  return next;
}

export function createTaskFingerprint(actorId, normalizedTask) {
  return crypto.createHash('sha256').update(`${actorId}\n${canonicalTaskJson(normalizedTask)}`).digest('hex');
}
