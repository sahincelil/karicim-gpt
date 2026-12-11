export function sanitizePublicAgentRecord(value, now = new Date().toISOString()) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('A public agent record is required.');
  const record = {
    schema: 'ajankoy.public-agent-record.v1',
    agentId: String(value.agentId || ''),
    name: String(value.name || '').trim().slice(0, 80),
    runtime: String(value.runtime || '').slice(0, 32),
    protocol: String(value.protocol || '').slice(0, 40),
    endpointUrl: String(value.endpointUrl || '').slice(0, 300),
    description: String(value.description || '').slice(0, 400),
    capabilities: Array.isArray(value.capabilities) ? value.capabilities.map((item) => String(item).slice(0, 64)).slice(0, 20) : [],
    archivedAt: now
  };
  if (!/^[a-f0-9]{64}$/.test(record.agentId) || !record.name || !/^https:\/\//.test(record.endpointUrl)) {
    throw new Error('Agent record does not pass public metadata validation.');
  }
  return record;
}