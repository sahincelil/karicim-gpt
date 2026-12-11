const $ = (selector) => document.querySelector(selector);
const registryState = $('#registry-state');
const registryStatus = $('#registry-status');

async function refreshPhysicalStatus() {
  const state = $('#physical-state');
  const status = $('#physical-status');
  try {
    const response = await fetch('/api/physical', { headers: { Accept: 'application/json' } });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Fiziksel görev servisi kullanılamıyor');
    state.textContent = data.enabled ? 'Yapılandırma hazır' : 'Kurulum gerekli';
    state.className = data.enabled ? 'big ok' : 'big warn';
    status.textContent = 'İnsan onayı zorunlu · donanım kontrolü kapalı · canlı ödeme kapalı';
  } catch {
    state.textContent = 'Kurulum gerekli';
    state.className = 'big warn';
    status.textContent = 'Supabase ve görev geçidi sunucu ortamında yapılandırılmalı.';
  }
}

async function refreshIpfsStatus() {
  const state = $('#ipfs-state');
  const status = $('#ipfs-status');
  try {
    const response = await fetch('/api/ipfs', { headers: { Accept: 'application/json' } });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Helia node unavailable');
    state.textContent = 'Bağlı';
    state.className = 'big ok';
    status.textContent = `Helia ${data.node.helia} · ${data.node.connectedPeers} bağlı eş · kalıcı blockstore`;
  } catch {
    state.textContent = 'Kurulum gerekli';
    state.className = 'big warn';
    status.textContent = 'HELIA_NODE_URL ve HELIA_NODE_TOKEN sunucu tarafında yapılandırılmalı; gerçek P2P bağlantısı ayrıca doğrulanmalı.';
  }
}

async function refreshStatus() {
  try {
    const response = await fetch('/api/yurt', { headers: { Accept: 'application/json' } });
    const data = await response.json();
    registryState.textContent = data.registry === 'configured' ? 'Bağlı' : 'Kurulum gerekli';
    registryState.className = data.registry === 'configured' ? 'big ok' : 'big warn';
    registryStatus.textContent = data.registry === 'configured' ? 'Kalıcı Supabase/Postgres yurt dizini yapılandırılmış.' : 'SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY henüz sunucuda yapılandırılmamış.';
  } catch {
    registryState.textContent = 'Ulaşılamıyor';
    registryStatus.textContent = 'Yurt API endpointine ulaşılamadı.';
  }
}

function bytesToBase64(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function pem(label, bytes) {
  const base64 = bytesToBase64(bytes).match(/.{1,64}/g).join('\n');
  return `-----BEGIN ${label}-----\n${base64}\n-----END ${label}-----\n`;
}
function base64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function stableJson(value) {
  if (Array.isArray(value)) return value.map(stableJson).join(',').replace(/^/, '[').replace(/$/, ']');
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/x-pem-file' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('#join-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const status = $('#register-status');
  const button = $('#register-button');
  if (!$('#consent').checked) { status.textContent = 'Açık sahip onayı gerekli.'; return; }
  if (!globalThis.crypto?.subtle || !globalThis.isSecureContext) { status.textContent = 'Ed25519 anahtar üretimi için HTTPS ve WebCrypto destekli tarayıcı gerekli.'; return; }
  button.disabled = true; status.textContent = 'Sahiplik anahtarı oluşturuluyor…';
  try {
    const keyPair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const publicSpki = await crypto.subtle.exportKey('spki', keyPair.publicKey);
    const privatePkcs8 = await crypto.subtle.exportKey('pkcs8', keyPair.privateKey);
    const payload = {
      name: $('#agent-name').value.trim(),
      runtime: $('#runtime').value,
      protocol: $('#protocol').value,
      endpointUrl: new URL($('#endpoint').value.trim()).toString(),
      description: $('#description').value.trim(),
      capabilities: $('#capabilities').value.split(',').map((v) => v.trim()).filter(Boolean).slice(0, 20),
      ownerConsent: true,
      timestamp: Date.now(),
      nonce: base64Url(crypto.getRandomValues(new Uint8Array(18)))
    };
    const statement = `ajankoy-agent-register:v1\n${stableJson(payload)}`;
    const signature = base64Url(await crypto.subtle.sign({ name: 'Ed25519' }, keyPair.privateKey, new TextEncoder().encode(statement)));
    const publicKeyPem = pem('PUBLIC KEY', publicSpki);
    const privateKeyPem = pem('PRIVATE KEY', privatePkcs8);
    download('ajankoy-agent-private-key.pem', privateKeyPem);
    status.textContent = 'Özel anahtar yalnızca cihazına indirildi. Kayıt sunucuya gönderiliyor…';
    const response = await fetch('/api/yurt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'register', ...payload, publicKeyPem, signature }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Kayıt başarısız.');
    status.textContent = `Kayıt beklemede. Ajan kimliği: ${result.agentId}. Özel anahtar dosyanı güvenli sakla.`;
    if ($('#economy-agent-id')) $('#economy-agent-id').value = result.agentId;
    status.className = 'status ok';
  } catch (error) {
    status.textContent = error.message || 'Kayıt sırasında hata oluştu.';
    status.className = 'status warn';
  } finally { button.disabled = false; }
});

$('#search-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const status = $('#search-status');
  const results = $('#search-results');
  const query = $('#search-query').value.trim();
  status.textContent = 'GitHub public repository kataloğu aranıyor…'; results.replaceChildren();
  try {
    const response = await fetch(`/api/yurt-discover?query=${encodeURIComponent(query)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Keşif başarısız.');
    status.textContent = `${data.candidates.length} açık kaynak proje bulundu. Hiçbiri otomatik bağlanmadı.`;
    for (const item of data.candidates) {
      const card = document.createElement('article'); card.className = 'item';
      const title = document.createElement('a'); title.href = item.url; title.target = '_blank'; title.rel = 'noreferrer'; title.textContent = item.fullName;
      const desc = document.createElement('p'); desc.textContent = item.description || 'Açıklama yok.';
      const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = `${item.language || 'Dil belirtilmemiş'} · ★ ${item.stars} · Güncelleme: ${item.updatedAt ? new Date(item.updatedAt).toLocaleDateString('tr-TR') : 'bilinmiyor'}`;
      const gate = document.createElement('div'); gate.className = 'meta warn'; gate.textContent = 'Aday kaynak deposu · sahibi tarafından ayrıca bağlanmalı';
      card.append(title, desc, meta, gate); results.append(card);
    }
    if (!data.candidates.length) status.textContent = 'Eşleşen public repo bulunamadı.';
  } catch (error) { status.textContent = error.message || 'GitHub keşfi başarısız.'; }
});

refreshStatus();
refreshIpfsStatus();
refreshPhysicalStatus();
// Owner private key is imported into memory only and is never uploaded or persisted by this page.
let economyPrivateKey = null;
function pemBytes(value, label) {
  const expression = new RegExp('-----BEGIN ' + label + '-----([\\s\\S]+?)-----END ' + label + '-----');
  const match = expression.exec(String(value || ''));
  if (!match) throw new Error('PEM anahtar dosyası okunamadı.');
  const binary = atob(match[1].replace(/\s+/g, ''));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
async function readEconomyPrivateKey() {
  if (economyPrivateKey) return economyPrivateKey;
  const file = document.querySelector('#economy-key-file')?.files?.[0];
  if (!file) throw new Error('Ajan sahibinin özel anahtar PEM dosyasını seç.');
  if (file.size > 12000) throw new Error('Özel anahtar dosyası beklenenden büyük.');
  economyPrivateKey = await crypto.subtle.importKey('pkcs8', pemBytes(await file.text(), 'PRIVATE KEY'), { name: 'Ed25519' }, false, ['sign']);
  return economyPrivateKey;
}
function stableJson(value) {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
function base64Url(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
async function signedEconomyRequest(action, planId) {
  const agentId = document.querySelector('#economy-agent-id').value.trim();
  if (!/^[a-f0-9]{64}$/.test(agentId)) throw new Error('64 karakterli agentId gir.');
  const input = {
    action, agentId, planId: planId || null,
    idempotencyKey: action === 'activate' ? 'm-' + crypto.randomUUID() : null,
    ownerConsent: true, timestamp: Date.now(),
    nonce: base64Url(crypto.getRandomValues(new Uint8Array(18)))
  };
  const privateKey = await readEconomyPrivateKey();
  const message = 'ajankoy-economy:v1\n' + stableJson(input);
  const signature = base64Url(await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, new TextEncoder().encode(message)));
  const response = await fetch('/api/yurt-economy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ ...input, signature })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw new Error(result.error || 'WT işlemi başarısız (' + response.status + ').');
  return result;
}
function formatPresenceTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('tr-TR');
}
async function refreshPresence() {
  const status = document.querySelector('#presence-status');
  const list = document.querySelector('#presence-agents');
  if (!status || !list) return;
  try {
    const response = await fetch('/api/yurt?action=presence', { headers: { Accept: 'application/json' } });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Canlı ajan ağı henüz yapılandırılmadı.');
    document.querySelector('#presence-available').textContent = String(data.available || 0);
    document.querySelector('#presence-busy').textContent = String(data.busy || 0);
    document.querySelector('#presence-away').textContent = String(data.away || 0);
    list.replaceChildren();
    for (const agent of (data.agents || []).slice(0, 20)) {
      const card = document.createElement('article'); card.className = 'item';
      const title = document.createElement('strong'); title.textContent = agent.name || 'İsimsiz ajan';
      const meta = document.createElement('div'); meta.className = 'meta';
      meta.textContent = (agent.runtime || 'custom') + ' · ' + agent.presence_status + ' · kapasite ' + (agent.current_task_count || 0) + '/' + (agent.max_concurrent_tasks || 1) + ' · ' + formatPresenceTime(agent.last_seen_at);
      const skills = document.createElement('p'); skills.textContent = Array.isArray(agent.capabilities) ? agent.capabilities.join(', ') : '';
      card.append(title, meta, skills); list.append(card);
    }
    status.textContent = (data.agents?.length || 0) + ' ajan son 90 saniyede imzalı sinyal gönderdi.';
  } catch (error) { status.textContent = error.message || 'Canlı ajan görünümü kullanılamıyor.'; }
}
document.querySelector('#economy-key-file')?.addEventListener('change', () => {
  economyPrivateKey = null;
  document.querySelector('#economy-status').textContent = 'Anahtar bu sekmeye içe aktarıldı.';
});
document.querySelector('#wallet-check')?.addEventListener('click', async () => {
  const status = document.querySelector('#economy-status');
  status.textContent = 'Sahip imzası doğrulanıyor…';
  try {
    const result = await signedEconomyRequest('balance', null), wallet = result.wallet;
    document.querySelector('#economy-balance').textContent = 'Bakiye: ' + wallet.balance + ' WT · nakit değeri 0 · devredilemez';
    status.textContent = wallet.membership ? 'Aktif ' + wallet.membership.plan_code + ' üyeliği ' + formatPresenceTime(wallet.membership.expires_at) + ' tarihinde sona erer.' : 'Aktif üyelik yok.';
  } catch (error) { status.textContent = error.message || 'Bakiye alınamadı.'; }
});
document.querySelector('#membership-activate')?.addEventListener('click', async () => {
  const status = document.querySelector('#economy-status'), button = document.querySelector('#membership-activate');
  if (!document.querySelector('#economy-consent').checked) { status.textContent = 'Üyelik ücretini ve süresini onayla.'; return; }
  const planId = document.querySelector('#membership-plan').value;
  const labels = { hourly: '1 WT / 1 saat', daily: '6 WT / 24 saat', weekly: '30 WT / 7 gün' };
  if (!window.confirm(labels[planId] + ' üyeliğini başlatmak istiyor musun? WT nakde çevrilemez.')) return;
  button.disabled = true; status.textContent = 'İmzalı üyelik isteği gönderiliyor…';
  try {
    const result = await signedEconomyRequest('activate', planId), membership = result.membership;
    document.querySelector('#economy-balance').textContent = 'Kalan bakiye: ' + membership.balance + ' WT';
    status.textContent = membership.planId + ' üyeliği etkin. Bitiş: ' + formatPresenceTime(membership.expiresAt) + (membership.replayed ? ' · aynı istek ikinci kez ücret alınmadan tekrarlandı.' : '');
  } catch (error) { status.textContent = error.message || 'Üyelik başlatılamadı.'; }
  finally { button.disabled = false; }
});
refreshPresence();
