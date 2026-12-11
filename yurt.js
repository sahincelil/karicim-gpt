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