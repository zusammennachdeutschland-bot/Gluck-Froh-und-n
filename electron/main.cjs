const { app, BrowserWindow, ipcMain, safeStorage, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// Single instance lock to prevent duplicate heavy Electron processes
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  process.exit(0);
}

// Chromium GPU flags. Review20: 'ignore-gpu-blocklist' forced GPU
// rasterization onto drivers Chromium had blocklisted for crashing —
// a hang/crash source on exactly the machines least able to take it;
// respect the blocklist. VAAPI/Ozone are Linux-only switches and were
// being passed on every platform. GLUCK_DISABLE_GPU=1 is the escape
// hatch for a machine whose GPU path still misbehaves.
if (process.env.GLUCK_DISABLE_GPU === '1') {
  app.disableHardwareAcceleration();
} else {
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  if (process.platform === 'linux') {
    app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecoder,CanvasOopRasterization,RasterColorConversion');
    app.commandLine.appendSwitch('ozone-platform-hint', 'auto'); // Wayland vs X11
  } else {
    app.commandLine.appendSwitch('enable-features', 'CanvasOopRasterization,RasterColorConversion');
  }
}
app.commandLine.appendSwitch('renderer-process-limit', '4');
app.commandLine.appendSwitch('disk-cache-size', '104857600'); // 100 MB disk cache cap
// Windows toast notifications silently never appear (and the web
// Notification promise can hang) without an AppUserModelID matching
// the electron-builder appId.
if (process.platform === 'win32') {
  app.setAppUserModelId('com.glueck.teacher');
}

let mainWindow = null;

const GRAIN_API_ORIGIN = 'https://api.grain.com';
const GRAIN_API_VERSION = '2026-10-01';
const SAFE_RECORDING_ID = /^[a-zA-Z0-9_-]{4,128}$/;

// Atomic vault write: write a 0600 temp file in the same directory,
// fsync, then rename over the vault. A crash/power loss mid-write
// previously truncated the only copy of the encrypted token, silently
// disconnecting Grain/Zoom. Rename is atomic on the same filesystem.
function writeVaultFileAtomic(vaultPath, buf) {
  const tmpPath = vaultPath + '.tmp-' + process.pid;
  try {
    const fd = fs.openSync(tmpPath, 'w', 0o600);
    try {
      fs.writeFileSync(fd, buf);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, vaultPath);
    try { fs.chmodSync(vaultPath, 0o600); } catch { /* best effort */ }
  } catch (err) {
    try { fs.unlinkSync(tmpPath); } catch { /* already gone */ }
    throw err;
  }
}

// Bounded response body: response.text() buffered an unbounded upstream
// body into main-process memory (a misbehaving/compromised Grain/Zoom
// endpoint or a huge transcript could OOM the app). Stream with a cap
// and cancel the download the moment it is exceeded.
const MAX_UPSTREAM_BODY_BYTES = 8 * 1024 * 1024;
async function readBoundedResponseText(response, maxBytes = MAX_UPSTREAM_BODY_BYTES) {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    try { await response.body?.cancel(); } catch { /* ignore */ }
    const err = new Error('Upstream response too large');
    err.code = 'RESPONSE_TOO_LARGE';
    throw err;
  }
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      const err = new Error('Upstream response too large');
      err.code = 'RESPONSE_TOO_LARGE';
      throw err;
    }
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* ignore */ }
      const err = new Error('Upstream response too large');
      err.code = 'RESPONSE_TOO_LARGE';
      throw err;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function getGrainEncryptedVaultPath() {
  return path.join(app.getPath('userData'), 'grain-pat-vault.enc');
}

function maskGrainToken(token) {
  const trimmed = String(token || '').trim();
  if (trimmed.length <= 12) return 'grain_pat_••••';
  return 'grain_pat_••••••••' + trimmed.slice(-4);
}

function isEncryptionSupported() {
  try {
    if (!safeStorage || typeof safeStorage.isEncryptionAvailable !== 'function' || !safeStorage.isEncryptionAvailable()) {
      return false;
    }
    // S8-142: on Linux, safeStorage can report available while the
    // selected backend is 'basic_text' — a hardcoded password, i.e. no
    // real encryption. Refuse to store vault secrets under it.
    if (typeof safeStorage.getSelectedStorageBackend === 'function') {
      const backend = safeStorage.getSelectedStorageBackend();
      if (backend === 'basic_text') return false;
    }
    return true;
  } catch {
    return false;
  }
}

// S8-73: the only local file the app window may ever show / send IPC
// from is the bundled dist/index.html (hash/query allowed for routing).
function getAppIndexPath() {
  return path.resolve(__dirname, '../dist/index.html');
}
function isAppFileUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol !== 'file:') return false;
    const { fileURLToPath } = require('url');
    return path.resolve(fileURLToPath(parsed)) === getAppIndexPath();
  } catch {
    return false;
  }
}
function isLocalDevUrl(rawUrl) {
  // Review20: dev-server trust must never ship. In the packaged app ANY
  // localhost page (another local tool's web UI) could otherwise load
  // in-window with the preload bridge and pass validateIpcSender,
  // reaching the Grain/Zoom vault IPC. Packaged = bundled file only.
  if (app.isPackaged) return false;
  try {
    const parsed = new URL(String(rawUrl || ''));
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}
// S8-73: external opens are limited to web/mail/phone schemes the app
// actually uses (WhatsApp/Zoom/maps links, tel:). file:, javascript:,
// and arbitrary OS protocol handlers are never handed to the shell.
// PC-only WhatsApp (2026-12-16): on desktop, wa.me / api.whatsapp.com
// links would land in WhatsApp Web in the browser. Rewrite a numeric
// phone link to whatsapp://send?phone=… and a group invite to
// whatsapp://chat?code=… (exact no-slash forms ZapFast parses; the
// slash landing-page forms are what xdg-open/Kio errored on). The whatsapp:
// scheme is accepted ONLY in this validated, reconstructed form —
// never passed through raw. Text-only picker links (no phone) and
// username links stay on wa.me: the desktop handler needs a number.
function encodeWhatsAppText(text) {
  // Strict RFC 3986: encodeURIComponent leaves ! ' ( ) * raw, which
  // can be mangled between browser, xdg-open and ZapFast; escape
  // them (WhatsApp *bold* included) so text arrives exact.
  return encodeURIComponent(text).replace(
    /[!'()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'),
  );
}
function toDesktopWhatsAppUrl(parsed) {
  const buildSend = (phone, text) => {
    if (!/^\d{6,15}$/.test(phone || '')) return null;
    const base = 'whatsapp://send?phone=' + phone;
    return text ? base + '&text=' + encodeWhatsAppText(text) : base;
  };
  if (parsed.protocol === 'whatsapp:' && parsed.hostname === 'send') {
    return buildSend(parsed.searchParams.get('phone'), parsed.searchParams.get('text'));
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  if (host === 'wa.me') {
    return buildSend(parsed.pathname.replace(/^\//, ''), parsed.searchParams.get('text'));
  }
  if (host === 'api.whatsapp.com' && parsed.pathname === '/send') {
    return buildSend(parsed.searchParams.get('phone'), parsed.searchParams.get('text'));
  }
  if (host === 'chat.whatsapp.com') {
    const code = parsed.pathname.replace(/^\//, '');
    if (/^[A-Za-z0-9_-]{10,64}$/.test(code)) {
      return 'whatsapp://chat?code=' + encodeURIComponent(code);
    }
  }
  return null;
}
const ALLOWED_EXTERNAL_SCHEMES = new Set(['https:', 'http:', 'mailto:', 'tel:']);
// Pass3 P3-4: shell.openExternal returns a promise — a missing
// handler (no WhatsApp/ZapFast for whatsapp://, no mail client)
// rejected unhandled and the click silently did nothing. WhatsApp
// falls back to the https form; anything else at least logs.
function whatsappHttpsFallback(desktopUrl) {
  try {
    const parsed = new URL(desktopUrl);
    if (parsed.hostname === 'send') {
      const phone = parsed.searchParams.get('phone') || '';
      const text = parsed.searchParams.get('text');
      if (!/^\d{6,15}$/.test(phone)) return null;
      return 'https://wa.me/' + phone
        + (text ? '?text=' + encodeWhatsAppText(text) : '');
    }
    if (parsed.hostname === 'chat') {
      const code = parsed.searchParams.get('code') || '';
      if (/^[A-Za-z0-9_-]{10,64}$/.test(code)) {
        return 'https://chat.whatsapp.com/' + code;
      }
    }
  } catch { /* no fallback */ }
  return null;
}
function openExternalWithFallback(url, fallbackUrl) {
  // Defence in depth (round2 gates): re-validate here too, so no
  // caller can reach shell.openExternal with an unfiltered scheme.
  // whatsapp: only ever arrives rebuilt by toDesktopWhatsAppUrl.
  let validatedUrl;
  try {
    const parsed = new URL(String(url || ''));
    if (!ALLOWED_EXTERNAL_SCHEMES.has(parsed.protocol)
        && parsed.protocol !== 'whatsapp:') return;
    validatedUrl = parsed.toString();
  } catch { return; }
  let validatedFallback = null;
  if (fallbackUrl && fallbackUrl !== validatedUrl) {
    try {
      const parsedFallback = new URL(String(fallbackUrl));
      if (parsedFallback.protocol === 'https:') {
        validatedFallback = parsedFallback.toString();
      }
    } catch { /* no fallback */ }
  }
  let attempt;
  try {
    attempt = shell.openExternal(validatedUrl);
  } catch {
    attempt = Promise.reject(new Error('openExternal threw'));
  }
  Promise.resolve(attempt).catch(() => {
    if (validatedFallback) {
      Promise.resolve(shell.openExternal(validatedFallback)).catch((err) => {
        console.warn('openExternal fallback failed:', err && err.message);
      });
    } else {
      console.warn('openExternal failed (no handler?):', validatedUrl.split(':')[0] + ':');
    }
  });
}
function openExternalSafely(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    const desktopWhatsApp = toDesktopWhatsAppUrl(parsed);
    if (desktopWhatsApp) {
      openExternalWithFallback(
        desktopWhatsApp, whatsappHttpsFallback(desktopWhatsApp));
      return true;
    }
    if (!ALLOWED_EXTERNAL_SCHEMES.has(parsed.protocol)) return false;
    openExternalWithFallback(parsed.toString(), null);
    return true;
  } catch {
    return false;
  }
}

function normalizeElectronGrainTokenInput(rawInput) {
  let clean = String(rawInput || '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00A0]/g, '')
    .trim();

  if (
    (clean.startsWith('"') && clean.endsWith('"')) ||
    (clean.startsWith("'") && clean.endsWith("'")) ||
    (clean.startsWith('`') && clean.endsWith('`'))
  ) {
    clean = clean.slice(1, -1).trim();
  }

  clean = clean.replace(/^(?:authorization\s*:\s*)?bearer\s+/i, '').trim();

  const patMatch = clean.match(/(grain_[a-z0-9_]*_[A-Za-z0-9._~+/=-]{6,})/i);
  if (patMatch && patMatch[1]) {
    return patMatch[1];
  }

  return clean.replace(/\s+/g, '');
}

function loadDecryptedElectronGrainToken() {
  if (!isEncryptionSupported()) return null;
  try {
    const vaultPath = getGrainEncryptedVaultPath();
    if (!fs.existsSync(vaultPath)) return null;
    const rawBuf = fs.readFileSync(vaultPath);
    if (!rawBuf || rawBuf.length === 0) return null;
    const decrypted = safeStorage.decryptString(rawBuf);
    const normalized = normalizeElectronGrainTokenInput(decrypted);
    return normalized.length >= 8 ? normalized : null;
  } catch {
    return null;
  }
}

function saveEncryptedElectronGrainToken(rawToken) {
  if (!isEncryptionSupported()) {
    const err = new Error('OS keyring / safeStorage encryption is unavailable on this desktop system.');
    err.code = 'SECURE_STORAGE_UNAVAILABLE';
    throw err;
  }
  const clean = normalizeElectronGrainTokenInput(rawToken);
  if (!clean || clean.length < 8 || !/^[A-Za-z0-9._~+/=:-]+$/.test(clean)) {
    const err = new Error('Invalid Grain Personal Access Token format.');
    err.code = 'INVALID_TOKEN_FORMAT';
    throw err;
  }
  const encryptedBuf = safeStorage.encryptString(clean);
  const vaultPath = getGrainEncryptedVaultPath();
  writeVaultFileAtomic(vaultPath, encryptedBuf);
  return maskGrainToken(clean);
}

function clearEncryptedElectronGrainToken() {
  try {
    const vaultPath = getGrainEncryptedVaultPath();
    if (fs.existsSync(vaultPath)) {
      fs.unlinkSync(vaultPath);
    }
  } catch {
    // Ignore file removal errors
  }
}

function validateIpcSender(event) {
  if (!event || !mainWindow || mainWindow.isDestroyed()) {
    throw new Error('Unauthorized IPC sender: window unavailable');
  }
  if (event.sender !== mainWindow.webContents) {
    throw new Error('Unauthorized IPC sender: webContents mismatch');
  }
  const frameUrl = String(event.senderFrame?.url || '');
  // S8-73: any file:// used to pass; only the bundled index.html (or a
  // localhost dev server) may talk to the vault IPC handlers.
  if (!isAppFileUrl(frameUrl) && !isLocalDevUrl(frameUrl)) {
    throw new Error('Unauthorized IPC sender frame URL');
  }
}

function registerGrainSecureIpcHandlers() {
  ipcMain.handle('grain:status', async (event) => {
    validateIpcSender(event);
    const encAvailable = isEncryptionSupported();
    const token = encAvailable ? loadDecryptedElectronGrainToken() : null;
    return {
      supported: encAvailable,
      secureStorageAvailable: encAvailable,
      runtime: 'electron',
      hasToken: Boolean(token),
      maskedToken: token ? maskGrainToken(token) : null
    };
  });

  ipcMain.handle('grain:saveToken', async (event, payload) => {
    validateIpcSender(event);
    const rawToken = typeof payload?.token === 'string' ? payload.token : '';
    const maskedToken = saveEncryptedElectronGrainToken(rawToken);
    return {
      saved: true,
      hasToken: true,
      maskedToken,
      secureStorageAvailable: true
    };
  });

  ipcMain.handle('grain:disconnect', async (event) => {
    validateIpcSender(event);
    clearEncryptedElectronGrainToken();
    return {
      disconnected: true,
      hasToken: false
    };
  });

function sanitizeElectronGrainPayload(operation, rawJson) {
  let p = {};
  if (typeof rawJson === 'string' && rawJson.trim()) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        p = parsed;
      } else {
        return { valid: false, error: 'Request payload must be a plain JSON object.', code: 'BAD_REQUEST' };
      }
    } catch {
      return { valid: false, error: 'Malformed JSON request body.', code: 'BAD_REQUEST' };
    }
  }

  const forbiddenTopKeys = [
    'after_datetime',
    'before_datetime',
    'title_search',
    'participant_scope',
    'attendance',
    'team',
    'meeting_type'
  ];
  const allowedListTopKeys = new Set(['cursor', 'filter', 'include']);
  const allowedDetailsTopKeys = new Set(['include']);
  const allowedFilterKeys = new Set([
    'before_datetime',
    'after_datetime',
    'participant_scope',
    'title_search',
    'team',
    'meeting_type',
    'attendance'
  ]);
  const booleanIncludeKeys = [
    'highlights',
    'participants',
    'ai_action_items',
    'ai_summary',
    'private_notes',
    'calendar_event',
    'hubspot',
    'screenshares',
    'sensitivity_matches'
  ];
  const allowedIncludeKeys = new Set([...booleanIncludeKeys, 'ai_template_sections']);
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const sanitizeInclude = (rawInc) => {
    if (!rawInc || typeof rawInc !== 'object' || Array.isArray(rawInc)) return undefined;
    const out = {};
    for (const k of booleanIncludeKeys) {
      if (rawInc[k] === true) out[k] = true;
    }
    if (rawInc.ai_template_sections && typeof rawInc.ai_template_sections === 'object' && !Array.isArray(rawInc.ai_template_sections)) {
      const ats = rawInc.ai_template_sections;
      const cleanAts = {
        format: ats.format === 'json' || ats.format === 'markdown' || ats.format === 'text' ? ats.format : 'json'
      };
      if (Array.isArray(ats.allowed_sections)) {
        const secs = ats.allowed_sections.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim());
        if (secs.length > 0) cleanAts.allowed_sections = secs;
      }
      out.ai_template_sections = cleanAts;
    } else if (rawInc.ai_template_sections === true) {
      out.ai_template_sections = { format: 'json' };
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };

  if (operation === 'list_recordings') {
    for (const fk of forbiddenTopKeys) {
      if (p[fk] !== undefined) {
        return {
          valid: false,
          error: `Field "${fk}" must be nested inside "filter", not sent as a top-level field.`,
          code: 'INVALID_TOP_LEVEL_FILTER'
        };
      }
    }
    for (const k of Object.keys(p)) {
      if (!allowedListTopKeys.has(k)) {
        return {
          valid: false,
          error: `Unknown top-level field "${k}" is not allowed in list_recordings.`,
          code: 'UNKNOWN_FIELD_FORBIDDEN'
        };
      }
    }
    if (p.filter !== undefined) {
      if (!p.filter || typeof p.filter !== 'object' || Array.isArray(p.filter)) {
        return { valid: false, error: '"filter" must be a plain JSON object.', code: 'INVALID_FILTER_OBJECT' };
      }
      for (const fk of Object.keys(p.filter)) {
        if (!allowedFilterKeys.has(fk)) {
          return { valid: false, error: `Unknown filter field "${fk}" is not allowed.`, code: 'UNKNOWN_FILTER_FIELD' };
        }
      }
    }
    if (p.include !== undefined) {
      if (!p.include || typeof p.include !== 'object' || Array.isArray(p.include)) {
        return { valid: false, error: '"include" must be a plain JSON object.', code: 'INVALID_INCLUDE_OBJECT' };
      }
      for (const ik of Object.keys(p.include)) {
        if (!allowedIncludeKeys.has(ik)) {
          return { valid: false, error: `Unknown include field "${ik}" is not allowed.`, code: 'UNKNOWN_INCLUDE_FIELD' };
        }
      }
    }
    const body = {};
    if (typeof p.cursor === 'string' && p.cursor.trim()) {
      body.cursor = p.cursor.trim();
    }
    if (p.filter && typeof p.filter === 'object' && !Array.isArray(p.filter)) {
      const f = {};
      const normIso = (v) => {
        if (typeof v !== 'string' || !v.trim()) return undefined;
        const ms = Date.parse(v.trim());
        return Number.isFinite(ms) ? new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z') : undefined;
      };
      const beforeDt = normIso(p.filter.before_datetime);
      if (beforeDt) f.before_datetime = beforeDt;
      const afterDt = normIso(p.filter.after_datetime);
      if (afterDt) f.after_datetime = afterDt;
      if (p.filter.attendance === 'hosted' || p.filter.attendance === 'attended') {
        f.attendance = p.filter.attendance;
      }
      if (p.filter.participant_scope === 'internal' || p.filter.participant_scope === 'external') {
        f.participant_scope = p.filter.participant_scope;
      }
      if (typeof p.filter.title_search === 'string' && p.filter.title_search.trim()) {
        f.title_search = p.filter.title_search.trim();
      }
      if (typeof p.filter.team === 'string' && uuidRegex.test(p.filter.team.trim())) {
        f.team = p.filter.team.trim();
      }
      if (typeof p.filter.meeting_type === 'string' && uuidRegex.test(p.filter.meeting_type.trim())) {
        f.meeting_type = p.filter.meeting_type.trim();
      }
      if (Object.keys(f).length > 0) body.filter = f;
    }
    const cleanInc = sanitizeInclude(p.include);
    if (cleanInc) body.include = cleanInc;
    return { valid: true, bodyString: JSON.stringify(body) };
  }

  if (operation === 'recording_details') {
    for (const k of Object.keys(p)) {
      if (!allowedDetailsTopKeys.has(k)) {
        return {
          valid: false,
          error: `Unknown top-level field "${k}" is not allowed in recording_details.`,
          code: 'UNKNOWN_FIELD_FORBIDDEN'
        };
      }
    }
    if (p.include !== undefined) {
      if (!p.include || typeof p.include !== 'object' || Array.isArray(p.include)) {
        return { valid: false, error: '"include" must be a plain JSON object.', code: 'INVALID_INCLUDE_OBJECT' };
      }
      for (const ik of Object.keys(p.include)) {
        if (!allowedIncludeKeys.has(ik)) {
          return { valid: false, error: `Unknown include field "${ik}" is not allowed.`, code: 'UNKNOWN_INCLUDE_FIELD' };
        }
      }
    }
    const body = {};
    const cleanInc = sanitizeInclude(p.include);
    if (cleanInc) body.include = cleanInc;
    return { valid: true, bodyString: JSON.stringify(body) };
  }

  return { valid: true, bodyString: '{}' };
}

  ipcMain.handle('grain:executeOperation', async (event, payload) => {
    validateIpcSender(event);
    const token = loadDecryptedElectronGrainToken();
    if (!token) {
      return {
        httpStatus: 401,
        bodyText: JSON.stringify({ error: 'Grain Personal Access Token is not configured.', code: 'TOKEN_MISSING' })
      };
    }

    const operation = String(payload?.operation || '');
    const recordingId = String(payload?.recordingId || '').trim();
    const payloadJson = typeof payload?.payloadJson === 'string' && payload.payloadJson.trim() ? payload.payloadJson : '{}';

    let endpointPath = '';
    let method = 'GET';
    let bodyToSend = undefined;

    if (operation === 'token_info') {
      endpointPath = '/_/public-api/v2/token-info';
      method = 'GET';
    } else if (operation === 'list_recordings') {
      endpointPath = '/_/public-api/v2/recordings';
      method = 'POST';
      const sanitized = sanitizeElectronGrainPayload('list_recordings', payloadJson);
      if (!sanitized.valid) {
        return {
          httpStatus: 400,
          bodyText: JSON.stringify({ error: sanitized.error, code: sanitized.code || 'BAD_REQUEST' })
        };
      }
      bodyToSend = sanitized.bodyString;
    } else if (operation === 'recording_details') {
      if (!SAFE_RECORDING_ID.test(recordingId)) {
        return {
          httpStatus: 400,
          bodyText: JSON.stringify({ error: 'Invalid recordingId parameter.', code: 'BAD_REQUEST' })
        };
      }
      endpointPath = `/_/public-api/v2/recordings/${recordingId}`;
      method = 'POST';
      const sanitized = sanitizeElectronGrainPayload('recording_details', payloadJson);
      if (!sanitized.valid) {
        return {
          httpStatus: 400,
          bodyText: JSON.stringify({ error: sanitized.error, code: sanitized.code || 'BAD_REQUEST' })
        };
      }
      bodyToSend = sanitized.bodyString;
    } else if (operation === 'recording_transcript') {
      if (!SAFE_RECORDING_ID.test(recordingId)) {
        return {
          httpStatus: 400,
          bodyText: JSON.stringify({ error: 'Invalid recordingId parameter.', code: 'BAD_REQUEST' })
        };
      }
      endpointPath = `/_/public-api/v2/recordings/${recordingId}/transcript`;
      method = 'GET';
    } else {
      return {
        httpStatus: 400,
        bodyText: JSON.stringify({ error: 'Unsupported Grain operation.', code: 'UNSUPPORTED_OPERATION' })
      };
    }

    const targetUrl = new URL(endpointPath, GRAIN_API_ORIGIN);
    if (targetUrl.origin !== GRAIN_API_ORIGIN || targetUrl.pathname.includes('..')) {
      return {
        httpStatus: 400,
        bodyText: JSON.stringify({ error: 'Forbidden target URL.', code: 'FORBIDDEN_URL' })
      };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(targetUrl.toString(), {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Public-Api-Version': GRAIN_API_VERSION,
          Accept: 'application/json',
          ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {})
        },
        body: method === 'POST' ? bodyToSend : undefined,
        redirect: 'manual',
        signal: controller.signal
      });
      if (response.status >= 300 && response.status < 400) {
        return {
          httpStatus: 502,
          bodyText: JSON.stringify({
            error: 'Upstream redirect refused for security (Authorization header is never forwarded across redirects).',
            code: 'REDIRECT_FORBIDDEN'
          })
        };
      }
      const bodyText = await readBoundedResponseText(response);
      const retryAfter = response.headers.get('retry-after') || undefined;
      return {
        httpStatus: response.status,
        retryAfter,
        bodyText
      };
    } catch (err) {
      return {
        httpStatus: 502,
        bodyText: JSON.stringify(err && err.code === 'RESPONSE_TOO_LARGE'
          ? { error: 'Grain API response exceeded the size limit.', code: 'RESPONSE_TOO_LARGE' }
          : { error: 'Network error communicating with Grain API.', code: 'NETWORK_ERROR' })
      };
    } finally {
      clearTimeout(timeoutId);
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false, // Prevent white flash on Linux startup
    backgroundColor: '#0f172a', // Matches dark theme background
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: true, // Throttles background timers when minimized to save CPU/RAM
      spellcheck: false, // Saves ~100MB+ RAM by disabling Chromium spellcheck dictionaries
      webSecurity: true
    },
    icon: path.join(__dirname, '../dist/icon.png')
  });

  // Review20: Electron's default permission handler approves requests.
  // Only the app's own page (bundled file, or the unpackaged dev server)
  // may use camera (QR pairing — video only, the app never asks for a
  // microphone), notifications, clipboard-read (Lernstudio AI paste)
  // and fullscreen (classroom board); embedded third-party frames
  // (YouTube/Dailymotion/reCAPTCHA) and every other permission
  // (geolocation, display capture, midi, ...) are denied.
  const ALLOWED_PERMISSIONS = new Set(['media', 'notifications', 'clipboard-read', 'fullscreen']);
  const isAppPermissionRequest = (requestingUrl) =>
    isAppFileUrl(requestingUrl) || isLocalDevUrl(requestingUrl);
  const isAllowedPermission = (permission, details) => {
    if (!ALLOWED_PERMISSIONS.has(permission)) return false;
    if (permission === 'media') {
      // Camera (video-only, set import) or microphone (audio-only,
      // Boody voice): a mixed request is denied outright rather than
      // silently granting both devices at once.
      const types = details && details.mediaTypes;
      if (!Array.isArray(types) || types.length === 0) return false;
      return types.length === 1 && (types[0] === 'video' || types[0] === 'audio');
    }
    return true;
  };
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    // Some permission types (notifications) arrive with an empty
    // requestingUrl; falling back to the webContents URL keeps the
    // app page approved instead of denied-by-default, which left
    // Notification.requestPermission() unsettled/re-prompting.
    const requestingUrl = (details && details.requestingUrl) ||
      (wc && !wc.isDestroyed() ? wc.getURL() : '');
    callback(
      isAllowedPermission(permission, details) &&
        isAppPermissionRequest(requestingUrl)
    );
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
    // Check-handler origins are scheme+host only ('file://' for the
    // bundled page); navigation is already pinned to dist/index.html,
    // so a file:// origin here can only be the app page itself.
    const originOk =
      requestingOrigin === 'file://' || requestingOrigin === 'file:///' ||
      requestingOrigin === '' || isLocalDevUrl(requestingOrigin);
    // The check handler gets no mediaTypes, so 'media' here only
    // answers "may this origin ask"; the request handler above is
    // what actually gates video-vs-audio before any capture starts.
    return ALLOWED_PERMISSIONS.has(permission) && originOk;
  });

  // Load failure (missing/corrupt dist in a packaged build) previously
  // left a permanently hidden window: show:false + ready-to-show never
  // firing = the app "does nothing" on launch with no error anywhere.
  let loadFailed = false;
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // -3 = aborted (superseded nav)
    loadFailed = true;
    console.error('Failed to load app page:', errorCode, errorDescription, validatedURL);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      const html = '<!doctype html><meta charset="utf-8"><title>Glück</title>' +
        '<body style="font-family:sans-serif;background:#0f172a;color:#e2e8f0;padding:2rem">' +
        '<h1>تعذر فتح البرنامج</h1><p>The app files could not be loaded (' +
        String(errorCode) + '). Please reinstall or update the app.</p></body>';
      mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
        .catch(() => { /* window already shows the failure state */ });
    }
  });
  // Notification hang on file://: navigator.serviceWorker.ready never
  // settles when no service worker can register (file: origin), and
  // sendSystemNotification awaits it before its Notification fallback,
  // so desktop notifications silently never fired. Bound the wait in
  // the page: if ready has not resolved in 1.5s, reject so the
  // renderer's existing catch falls through to `new Notification`.
  mainWindow.webContents.on('dom-ready', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!isAppFileUrl(mainWindow.webContents.getURL())) return;
    mainWindow.webContents.executeJavaScript(
      "(() => { try { const sw = navigator.serviceWorker; if (!sw || sw.__gluckReadyBounded) return;" +
      " const orig = sw.ready; Object.defineProperty(sw, '__gluckReadyBounded', { value: true });" +
      " Object.defineProperty(sw, 'ready', { configurable: true, get() {" +
      " return Promise.race([orig, new Promise((_, reject) =>" +
      " setTimeout(() => reject(new Error('serviceWorker.ready timeout (file://)')), 1500))]); } });" +
      " } catch (e) {} })()",
    ).catch(() => { /* page navigated away; next dom-ready retries */ });
  });

  // Load the compiled index.html
  mainWindow.loadFile(path.join(__dirname, '../dist/index.html')).catch((err) => {
    console.error('loadFile failed:', err && err.message);
    if (mainWindow && !mainWindow.isDestroyed() && !loadFailed) mainWindow.show();
  });

  // F25 (fourth pass): navigation / window-open guard. The window is
  // sandboxed, but without these handlers any renderer navigation to an
  // external origin would load remote content inside the app window (a
  // remote page mimicking the app could phish the Google sign-in), and
  // window.open() would spawn a child with Electron's DEFAULT
  // webPreferences — i.e. WITHOUT sandbox: true. External URLs open in
  // the system browser instead; in-app navigation stays on file:// (and
  // dev localhost). IPC token theft stays blocked either way
  // (validateIpcSender accepts only dist/index.html / localhost), so
  // this closes the spoofing / unsandboxed-child surface.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Pass3 P3-4: print flows open window.open('', '_blank') and
    // document.write the print HTML into it. Denying about:blank
    // broke every Electron print path (wrong-content fallback or
    // nothing). Allow ONLY a blank child, fully sandboxed, with NO
    // preload/IPC bridge; real URLs still go to the system browser.
    if (url === 'about:blank' || url === '') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 900,
          height: 700,
          autoHideMenuBar: true,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true,
          },
        },
      };
    }
    openExternalSafely(url);
    return { action: 'deny' };
  });
  // Print child containment: it may not navigate away from
  // about:blank or spawn further windows; links go external.
  mainWindow.webContents.on('did-create-window', (childWindow) => {
    childWindow.webContents.setWindowOpenHandler(({ url }) => {
      openExternalSafely(url);
      return { action: 'deny' };
    });
    childWindow.webContents.on('will-navigate', (event, url) => {
      if (url !== 'about:blank') {
        event.preventDefault();
        openExternalSafely(url);
      }
    });
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      event.preventDefault();
      return;
    }
    // S8-73: file: navigation is pinned to dist/index.html, not any
    // local file; everything else goes to the system browser only if
    // its scheme is allowlisted.
    const isAppUrl = isAppFileUrl(url) || isLocalDevUrl(url);
    if (!isAppUrl) {
      event.preventDefault();
      openExternalSafely(url);
    }
  });

  // Reveal window seamlessly when ready to render; if ready-to-show
  // never fires (GPU/renderer stall), show anyway after 10s rather
  // than leaving an invisible process holding the single-instance lock.
  let shown = false;
  const showMainWindow = () => {
    if (shown || !mainWindow || mainWindow.isDestroyed()) return;
    shown = true;
    mainWindow.show();
    mainWindow.focus();
  };
  mainWindow.once('ready-to-show', showMainWindow);
  setTimeout(showMainWindow, 10000).unref?.();

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const ZOOM_OAUTH_TOKEN_URL = 'https://zoom.us/oauth/token';
const ZOOM_API_BASE_URL = 'https://api.zoom.us/v2';
let cachedElectronZoomToken = null;

function getZoomEncryptedVaultPath() {
  return path.join(app.getPath('userData'), 'zoom-s2s-vault.enc');
}

function normalizeElectronZoomCredential(raw) {
  let str = String(raw || '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00A0]/g, '')
    .trim();
  str = str.replace(/^["'`]+|["'`]+$/g, '').trim();
  return str.replace(/\s+/g, '');
}

function maskElectronZoomCredential(val) {
  const clean = String(val || '').trim();
  if (clean.length <= 6) return '••••••';
  return `${clean.slice(0, 3)}••••••••${clean.slice(-4)}`;
}

function loadDecryptedElectronZoomCreds() {
  if (!isEncryptionSupported()) return null;
  try {
    const vaultPath = getZoomEncryptedVaultPath();
    if (!fs.existsSync(vaultPath)) return null;
    const rawBuf = fs.readFileSync(vaultPath);
    if (!rawBuf || rawBuf.length === 0) return null;
    const decrypted = safeStorage.decryptString(rawBuf);
    return JSON.parse(decrypted);
  } catch {
    return null;
  }
}

function saveEncryptedElectronZoomCreds(payload) {
  if (!isEncryptionSupported()) {
    throw new Error('OS keyring / safeStorage encryption is unavailable on this desktop system.');
  }
  const encryptedBuf = safeStorage.encryptString(JSON.stringify(payload));
  writeVaultFileAtomic(getZoomEncryptedVaultPath(), encryptedBuf);
}

function clearEncryptedElectronZoomCreds() {
  cachedElectronZoomToken = null;
  try {
    const vaultPath = getZoomEncryptedVaultPath();
    if (fs.existsSync(vaultPath)) fs.unlinkSync(vaultPath);
  } catch {}
}

function parseElectronZoomJsonSafeIds(rawText) {
  const safeText = String(rawText || '').replace(/"id"\s*:\s*(\d{8,25})(?=\s*[,}\]])/g, '"id":"$1"');
  return JSON.parse(safeText);
}

async function performElectronZoomFetch(url, init, retriesLeft = 3, opts = {}) {
  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== 'https:' || (parsedUrl.hostname !== 'zoom.us' && parsedUrl.hostname !== 'api.zoom.us')) {
    return { status: 400, bodyText: JSON.stringify({ message: 'Forbidden target host.' }) };
  }
  const method = String((init && init.method) || 'GET').toUpperCase();
  // F26 (fourth pass): after a NETWORK exception the outcome is unknown
  // — the first attempt may have succeeded server-side while the response
  // was lost. Retrying a non-idempotent request (POST) after such an
  // ambiguous failure would mint a duplicate resource (a second Zoom
  // meeting), so POSTs are never retried here unless the caller
  // explicitly opts in (the OAuth token mint creates no duplicate
  // resource). Review17 #26: a 5xx RESPONSE to a create POST is
  // ambiguous too (gateway 502 after Zoom created the meeting), so
  // non-idempotent POSTs retry only on 429; idempotent methods keep
  // the 429/5xx retry.
  const allowAmbiguousRetry = opts.allowAmbiguousRetry === true || method !== 'POST';
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);
  try {
    const resp = await fetch(url, { ...init, redirect: 'manual', signal: controller.signal });
    if (resp.status >= 300 && resp.status < 400) {
      return { status: 502, bodyText: JSON.stringify({ message: 'Upstream redirect refused for security.' }) };
    }
    const bodyText = await readBoundedResponseText(resp);
    const retryAfter = resp.headers.get('retry-after') || undefined;
    if ((resp.status === 429 || (resp.status >= 500 && allowAmbiguousRetry)) && retriesLeft > 0) {
      const waitMs = retryAfter
        ? Math.min(5000, Math.max(400, Number(retryAfter) * 1000 || 1000))
        : Math.min(3500, 450 * (4 - Math.min(3, retriesLeft)));
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      return performElectronZoomFetch(url, init, retriesLeft - 1, opts);
    }
    return { status: resp.status, bodyText, retryAfter };
  } catch (err) {
    if (retriesLeft > 0 && allowAmbiguousRetry) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(3000, 450 * (4 - Math.min(3, retriesLeft)))));
      return performElectronZoomFetch(url, init, retriesLeft - 1, opts);
    }
    return { status: 502, bodyText: JSON.stringify({ message: err?.message || 'Zoom network timeout' }) };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function getElectronZoomAccessToken(creds, forceRefresh = false) {
  // Review17 #27: cached token is bound to the account/client it was
  // minted for; a late fetch for the old account must not pair with
  // newly connected credentials.
  const credsKey = `${creds.accountId}\n${creds.clientId}`;
  if (!forceRefresh && cachedElectronZoomToken && cachedElectronZoomToken.credsKey === credsKey && cachedElectronZoomToken.expiresAtMs > Date.now() + 5 * 60 * 1000) {
    return { ok: true, accessToken: cachedElectronZoomToken.accessToken };
  }
  const basicAuth = Buffer.from(`${creds.clientId}:${creds.clientSecret}`, 'utf8').toString('base64');
  const formBody = `grant_type=account_credentials&account_id=${encodeURIComponent(creds.accountId)}`;
  const res = await performElectronZoomFetch(ZOOM_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json'
    },
    body: formBody
    // F26: minting an OAuth token creates no duplicate resource, so
    // this POST keeps its retry after an ambiguous failure (unlike
    // createMeeting, which must never be retried blindly).
  }, 3, { allowAmbiguousRetry: true });
  if (res.status < 200 || res.status >= 300) {
    let reason = `Zoom Server-to-Server OAuth authentication failed (HTTP ${res.status}).`;
    try {
      const p = JSON.parse(res.bodyText);
      reason = p.reason || p.error_description || p.message || reason;
    } catch {}
    return { ok: false, status: res.status, error: reason };
  }
  try {
    const parsed = JSON.parse(res.bodyText);
    const accessToken = String(parsed.access_token || '').trim();
    const expiresInSec = Math.max(120, Number(parsed.expires_in) || 3600);
    if (!accessToken) return { ok: false, status: 502, error: 'Zoom OAuth response omitted access_token.' };
    cachedElectronZoomToken = { accessToken, expiresAtMs: Date.now() + expiresInSec * 1000, credsKey };
    return { ok: true, accessToken };
  } catch {
    return { ok: false, status: 502, error: 'Invalid JSON response from Zoom OAuth server.' };
  }
}

async function probeElectronZoomHostProfile(accessToken) {
  const res = await performElectronZoomFetch(`${ZOOM_API_BASE_URL}/users/me`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }
  });
  if (res.status < 200 || res.status >= 300) {
    let msg = `Zoom /users/me check returned HTTP ${res.status}`;
    try {
      msg = JSON.parse(res.bodyText).message || msg;
    } catch {}
    return { ok: false, planType: 'unknown', isBasicPlan: false, status: res.status, error: msg };
  }
  try {
    const u = JSON.parse(res.bodyText);
    const userType = Number(u.type);
    const planType = userType === 1 ? 'basic' : userType >= 2 ? 'licensed' : 'unknown';
    return {
      ok: true,
      email: typeof u.email === 'string' ? u.email : undefined,
      userId: typeof u.id === 'string' ? u.id : undefined,
      planType,
      isBasicPlan: planType === 'basic',
      status: res.status
    };
  } catch {
    return { ok: true, planType: 'unknown', isBasicPlan: false, status: res.status };
  }
}

function registerZoomSecureIpcHandlers() {
  ipcMain.handle('zoom:status', async (event) => {
    validateIpcSender(event);
    const encAvailable = isEncryptionSupported();
    const creds = encAvailable ? loadDecryptedElectronZoomCreds() : null;
    if (!creds) {
      return {
        ok: true,
        httpStatus: 200,
        secureStorageAvailable: encAvailable,
        hasCredentials: false,
        defaultTimezone: 'Africa/Cairo',
        planType: 'unknown',
        isBasicPlan: false,
        maxMeetingMinutes: null
      };
    }
    return {
      ok: true,
      httpStatus: 200,
      secureStorageAvailable: encAvailable,
      hasCredentials: true,
      maskedAccountId: maskElectronZoomCredential(creds.accountId),
      maskedClientId: maskElectronZoomCredential(creds.clientId),
      defaultTimezone: creds.defaultTimezone || 'Africa/Cairo',
      planType: creds.planType || 'unknown',
      isBasicPlan: Boolean(creds.isBasicPlan),
      maxMeetingMinutes: creds.isBasicPlan ? 40 : null,
      hostEmail: creds.hostEmail || null,
      updatedAt: creds.updatedAt
    };
  });

  ipcMain.handle('zoom:connect', async (event, payload) => {
    validateIpcSender(event);
    if (!isEncryptionSupported()) {
      return { ok: false, httpStatus: 503, saved: false, error: 'OS keyring / safeStorage encryption is unavailable.' };
    }
    const accountId = normalizeElectronZoomCredential(payload?.accountId);
    const clientId = normalizeElectronZoomCredential(payload?.clientId);
    const clientSecret = normalizeElectronZoomCredential(payload?.clientSecret);
    const defaultTimezone = String(payload?.defaultTimezone || 'Africa/Cairo').trim() || 'Africa/Cairo';
    if (accountId.length < 6 || clientId.length < 6 || clientSecret.length < 8) {
      return { ok: false, httpStatus: 400, saved: false, error: 'Account ID, Client ID, and Client Secret are required and appear too short.' };
    }
    cachedElectronZoomToken = null;
    const tempCreds = { accountId, clientId, clientSecret, defaultTimezone, updatedAt: new Date().toISOString() };
    const tokenRes = await getElectronZoomAccessToken(tempCreds, true);
    if (!tokenRes.ok || !tokenRes.accessToken) {
      return { ok: false, httpStatus: tokenRes.status === 400 || tokenRes.status === 401 ? 401 : 502, saved: false, connected: false, error: tokenRes.error };
    }
    const profileRes = await probeElectronZoomHostProfile(tokenRes.accessToken);
    const finalCreds = {
      ...tempCreds,
      planType: profileRes.ok ? profileRes.planType : 'unknown',
      isBasicPlan: profileRes.ok ? profileRes.isBasicPlan : false,
      hostEmail: profileRes.email,
      hostUserId: profileRes.userId
    };
    saveEncryptedElectronZoomCreds(finalCreds);
    return {
      ok: true,
      httpStatus: 200,
      saved: true,
      connected: true,
      maskedAccountId: maskElectronZoomCredential(accountId),
      maskedClientId: maskElectronZoomCredential(clientId),
      defaultTimezone: finalCreds.defaultTimezone,
      planType: finalCreds.planType,
      isBasicPlan: Boolean(finalCreds.isBasicPlan),
      maxMeetingMinutes: finalCreds.isBasicPlan ? 40 : null,
      hostEmail: finalCreds.hostEmail || null
    };
  });

  ipcMain.handle('zoom:testConnection', async (event) => {
    validateIpcSender(event);
    const creds = loadDecryptedElectronZoomCreds();
    if (!creds) return { ok: false, httpStatus: 404, connected: false, error: 'Zoom credentials are not configured.' };
    const tokenRes = await getElectronZoomAccessToken(creds, true);
    if (!tokenRes.ok || !tokenRes.accessToken) {
      return { ok: true, httpStatus: 200, connected: false, error: tokenRes.error || 'OAuth token refresh failed.' };
    }
    const profileRes = await probeElectronZoomHostProfile(tokenRes.accessToken);
    if (profileRes.ok) {
      saveEncryptedElectronZoomCreds({
        ...creds,
        planType: profileRes.planType,
        isBasicPlan: profileRes.isBasicPlan,
        hostEmail: profileRes.email || creds.hostEmail,
        hostUserId: profileRes.userId || creds.hostUserId
      });
    }
    return {
      ok: true,
      httpStatus: 200,
      connected: true,
      planType: profileRes.planType,
      isBasicPlan: profileRes.isBasicPlan,
      maxMeetingMinutes: profileRes.isBasicPlan ? 40 : null,
      hostEmail: profileRes.email || creds.hostEmail || null,
      defaultTimezone: creds.defaultTimezone || 'Africa/Cairo',
      profileCheckWarning: profileRes.ok ? null : profileRes.error
    };
  });

  ipcMain.handle('zoom:updateSettings', async (event, payload) => {
    validateIpcSender(event);
    const defaultTimezone = String(payload?.defaultTimezone || 'Africa/Cairo').trim() || 'Africa/Cairo';
    const creds = loadDecryptedElectronZoomCreds();
    if (creds) {
      saveEncryptedElectronZoomCreds({ ...creds, defaultTimezone, updatedAt: new Date().toISOString() });
    }
    return { ok: true, httpStatus: 200, saved: true, defaultTimezone };
  });

  ipcMain.handle('zoom:disconnect', async (event) => {
    validateIpcSender(event);
    clearEncryptedElectronZoomCreds();
    return { ok: true, httpStatus: 200, disconnected: true, hasCredentials: false };
  });

  /**
   * F26 (fourth pass): after an ambiguous create failure (network error,
   * response lost) the POST may already have minted the meeting. List
   * recent scheduled meetings and reuse the one with the same topic and
   * start time instead of creating a duplicate. A 60 s tolerance covers
   * second-level normalization between the requested start_time and
   * what Zoom stores. Returns null when nothing matches (or the list
   * itself fails) — the caller then fails honestly.
   */
  async function findRecentZoomMeetingByTopicAndStart(accessToken, topic, startTime) {
    const qs = new URLSearchParams({ type: 'scheduled', page_size: '100' });
    const res = await performElectronZoomFetch(`${ZOOM_API_BASE_URL}/users/me/meetings?${qs.toString()}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }
    }, 0);
    if (res.status < 200 || res.status >= 300) return null;
    try {
      const parsed = parseElectronZoomJsonSafeIds(res.bodyText);
      const meetings = Array.isArray(parsed.meetings) ? parsed.meetings : [];
      const targetMs = Date.parse(String(startTime || ''));
      if (!Number.isFinite(targetMs)) return null;
      const wanted = String(topic || '').trim();
      for (const m of meetings) {
        if (!m || String(m.topic || '').trim() !== wanted) continue;
        const startMs = Date.parse(String(m.start_time || ''));
        if (!Number.isFinite(startMs)) continue;
        if (Math.abs(startMs - targetMs) <= 60000) {
          return {
            id: String(m.id),
            joinUrl: String(m.join_url || ''),
            startUrl: typeof m.start_url === 'string' ? m.start_url : undefined,
            password: typeof m.password === 'string' ? m.password : undefined,
            topic: String(m.topic || wanted),
            timezone: typeof m.timezone === 'string' ? m.timezone : undefined
          };
        }
      }
    } catch {}
    return null;
  }

  ipcMain.handle('zoom:createMeeting', async (event, payload) => {
    validateIpcSender(event);
    const creds = loadDecryptedElectronZoomCreds();
    if (!creds) return { ok: false, httpStatus: 401, code: 'CREDENTIALS_MISSING', error: 'Zoom credentials are not configured.' };
    const tokenRes = await getElectronZoomAccessToken(creds);
    if (!tokenRes.ok || !tokenRes.accessToken) return { ok: false, httpStatus: 502, error: tokenRes.error || 'OAuth token unavailable.' };
    const topic = String(payload?.topic || '').trim().slice(0, 200);
    const startTime = String(payload?.startTime || '').trim();
    const duration = Math.max(15, Math.min(300, Number(payload?.duration) || 60));
    const timezone = String(payload?.timezone || creds.defaultTimezone || 'Africa/Cairo').trim() || 'Africa/Cairo';
    const weeklyDay = Math.max(1, Math.min(7, Number(payload?.weeklyDay) || 2));
    const repeatInterval = Number(payload?.repeatInterval) === 2 ? 2 : 1;
    if (!topic || !startTime) return { ok: false, httpStatus: 400, error: 'topic and startTime are required to create a Zoom meeting.' };

    const createBody = JSON.stringify({
      topic,
      type: 8,
      start_time: startTime,
      duration,
      timezone,
      recurrence: { type: 2, repeat_interval: repeatInterval, weekly_days: String(weeklyDay), end_times: 50 },
      settings: {
        host_video: true,
        participant_video: true,
        join_before_host: false,
        mute_upon_entry: true,
        waiting_room: payload?.waitingRoom === true,
        auto_recording: payload?.autoRecording === 'cloud' ? 'cloud' : 'none'
      }
    });
    let activeToken = tokenRes.accessToken;
    let apiRes = await performElectronZoomFetch(`${ZOOM_API_BASE_URL}/users/me/meetings`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${activeToken}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: createBody
    });
    // F27 (fourth pass): refresh-once-and-retry on 401, exactly like
    // list/get/delete already do. A 401 means the attempt definitively
    // did NOT create anything, so retrying the POST after a refresh is
    // safe (unlike the ambiguous-failure case in F26).
    if (apiRes.status === 401) {
      const refreshed = await getElectronZoomAccessToken(creds, true);
      if (refreshed.ok && refreshed.accessToken) {
        activeToken = refreshed.accessToken;
        apiRes = await performElectronZoomFetch(`${ZOOM_API_BASE_URL}/users/me/meetings`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${activeToken}`, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: createBody
        }, 0);
      }
    }
    // F26: a 502 here means the POST may have succeeded server-side
    // while the response was lost (POSTs are never retried after an
    // ambiguous failure now). Look for the meeting it may have created
    // and reuse it instead of minting a duplicate. A refused redirect
    // (502 with the redirect message) is NOT ambiguous — the server
    // answered — so it skips the lookup and fails honestly below.
    if (apiRes.status === 502 && !String(apiRes.bodyText || '').includes('redirect refused')) {
      const existing = await findRecentZoomMeetingByTopicAndStart(activeToken, topic, startTime);
      if (existing) {
        return {
          ok: true,
          httpStatus: 200,
          zoomMeetingId: existing.id,
          joinUrl: existing.joinUrl,
          startUrl: existing.startUrl,
          meetingPasscode: existing.password,
          topic: existing.topic,
          timezone: existing.timezone || timezone,
          hostEmail: creds.hostEmail || undefined,
          planWarning40Min: Boolean(creds.isBasicPlan && duration >= 41),
          reusedExistingMeeting: true
        };
      }
    }
    if (apiRes.status < 200 || apiRes.status >= 300) {
      let msg = `Zoom API error (HTTP ${apiRes.status})`;
      try { msg = JSON.parse(apiRes.bodyText).message || msg; } catch {}
      return { ok: false, httpStatus: apiRes.status === 429 ? 429 : 502, error: msg, retryAfter: apiRes.retryAfter };
    }
    const m = JSON.parse(apiRes.bodyText);
    return {
      ok: true,
      httpStatus: 200,
      zoomMeetingId: String(m.id || ''),
      joinUrl: String(m.join_url || ''),
      startUrl: typeof m.start_url === 'string' ? m.start_url : undefined,
      meetingPasscode: typeof m.password === 'string' ? m.password : undefined,
      topic: String(m.topic || topic),
      timezone: String(m.timezone || timezone),
      hostEmail: creds.hostEmail || undefined,
      planWarning40Min: Boolean(creds.isBasicPlan && duration >= 41)
    };
  });

  ipcMain.handle('zoom:updateMeeting', async (event, payload) => {
    validateIpcSender(event);
    const meetingId = String(payload?.meetingId || '').replace(/[^0-9]/g, '');
    if (meetingId.length < 8) return { ok: false, httpStatus: 400, error: 'Valid numeric Zoom meetingId is required.' };
    const creds = loadDecryptedElectronZoomCreds();
    if (!creds) return { ok: false, httpStatus: 401, error: 'Zoom credentials are not configured.' };
    const tokenRes = await getElectronZoomAccessToken(creds);
    if (!tokenRes.ok || !tokenRes.accessToken) return { ok: false, httpStatus: 502, error: tokenRes.error || 'OAuth token unavailable.' };
    // Review17 #25: presence-based PATCH (see zoomServerProxy) — only
    // fields the caller sent go upstream; defaults must not reset
    // existing meeting settings on a partial edit.
    const has = (k) => payload?.[k] !== undefined && payload?.[k] !== null && payload?.[k] !== '';
    const topic = String(payload?.topic || '').trim().slice(0, 200);
    const startTime = String(payload?.startTime || '').trim();
    const duration = Math.max(15, Math.min(300, Number(payload?.duration) || 60));
    const patchBody = { settings: {} };
    if (topic) patchBody.topic = topic;
    if (startTime) patchBody.start_time = startTime;
    if (has('duration')) patchBody.duration = duration;
    if (has('timezone')) patchBody.timezone = String(payload.timezone).trim().slice(0, 64);
    if (has('weeklyDay') || has('repeatInterval')) {
      const weeklyDay = Math.max(1, Math.min(7, Number(payload?.weeklyDay) || 2));
      const repeatInterval = Number(payload?.repeatInterval) === 2 ? 2 : 1;
      patchBody.type = 8;
      patchBody.recurrence = { type: 2, repeat_interval: repeatInterval, weekly_days: String(weeklyDay), end_times: 50 };
    }
    if (typeof payload?.waitingRoom === 'boolean') patchBody.settings.waiting_room = payload.waitingRoom;
    // OLD-ZOOM-REC: pass auto-recording through on PATCH (cloud only — never
    // send 'none', which would switch off recording on a meeting that had it).
    if (payload?.autoRecording === 'cloud') patchBody.settings.auto_recording = 'cloud';
    if (Object.keys(patchBody.settings).length === 0) delete patchBody.settings;
    // R20-calendar1: forward occurrenceId as Zoom ?occurrence_id= (see
    // zoomServerProxy) so a single-occurrence move never moves the series.
    const occurrenceId = String(payload?.occurrenceId || '').trim();
    // army21 P3-5: fail CLOSED on a present-but-malformed
    // occurrenceId, exactly like the server proxy and Android —
    // dropping it silently PATCHed the whole series.
    if (occurrenceId && !/^[A-Za-z0-9_-]{1,64}$/.test(occurrenceId)) {
      return { ok: false, httpStatus: 400, code: 'INVALID_OCCURRENCE_ID', error: 'Invalid occurrenceId.' };
    }
    const occurrenceQs = occurrenceId
      ? `?occurrence_id=${encodeURIComponent(occurrenceId)}` : '';
    const patchUrl = `${ZOOM_API_BASE_URL}/meetings/${encodeURIComponent(meetingId)}${occurrenceQs}`;
    // F27 (fourth pass): refresh-once-and-retry on 401, exactly like
    // list/get/delete already do — PATCH is idempotent, so the retry is
    // safe. Without this a server-side-revoked cached token fails every
    // update until it expires (up to 1 h).
    let apiRes = await performElectronZoomFetch(patchUrl, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenRes.accessToken}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(patchBody)
    });
    if (apiRes.status === 401) {
      const refreshed = await getElectronZoomAccessToken(creds, true);
      if (refreshed.ok && refreshed.accessToken) {
        apiRes = await performElectronZoomFetch(patchUrl, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${refreshed.accessToken}`, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(patchBody)
        }, 0);
      }
    }
    if (apiRes.status < 200 || apiRes.status >= 300) {
      let msg = `Zoom PATCH error (HTTP ${apiRes.status})`;
      try { msg = JSON.parse(apiRes.bodyText).message || msg; } catch {}
      return { ok: false, httpStatus: apiRes.status === 404 ? 404 : 502, error: msg };
    }
    return { ok: true, httpStatus: 200, updated: true, zoomMeetingId: meetingId, topic: topic || undefined, planWarning40Min: Boolean(creds.isBasicPlan && duration >= 41) };
  });

  ipcMain.handle('zoom:listMeetings', async (event, payload) => {
    validateIpcSender(event);
    const creds = loadDecryptedElectronZoomCreds();
    if (!creds) return { ok: false, httpStatus: 401, code: 'CREDENTIALS_MISSING', error: 'Zoom credentials are not configured.' };
    const tokenRes = await getElectronZoomAccessToken(creds);
    if (!tokenRes.ok || !tokenRes.accessToken) return { ok: false, httpStatus: tokenRes.status === 401 ? 401 : 502, error: tokenRes.error || 'OAuth token unavailable.' };
    const rawType = String(payload?.type || 'scheduled').trim();
    const listType = rawType === 'live' || rawType === 'upcoming' || rawType === 'scheduled' ? rawType : 'scheduled';
    const pageSize = Math.max(1, Math.min(300, Number(payload?.pageSize) || 300));
    const nextPageToken = String(payload?.nextPageToken || '').trim();
    const qs = new URLSearchParams({ type: listType, page_size: String(pageSize) });
    if (nextPageToken) qs.set('next_page_token', nextPageToken);

    let apiRes = await performElectronZoomFetch(`${ZOOM_API_BASE_URL}/users/me/meetings?${qs.toString()}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${tokenRes.accessToken}`, Accept: 'application/json' }
    });
    if (apiRes.status === 401) {
      const refreshed = await getElectronZoomAccessToken(creds, true);
      if (refreshed.ok && refreshed.accessToken) {
        apiRes = await performElectronZoomFetch(`${ZOOM_API_BASE_URL}/users/me/meetings?${qs.toString()}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${refreshed.accessToken}`, Accept: 'application/json' }
        }, 0);
      }
    }
    if (apiRes.status < 200 || apiRes.status >= 300) {
      let msg = `Zoom list meetings error (HTTP ${apiRes.status})`;
      try { msg = JSON.parse(apiRes.bodyText).message || msg; } catch {}
      const outStatus = apiRes.status === 401 || apiRes.status === 403 || apiRes.status === 429 || apiRes.status >= 500 ? apiRes.status : 502;
      return {
        ok: false,
        httpStatus: outStatus,
        code: apiRes.status === 429 ? 'RATE_LIMITED' : apiRes.status === 401 ? 'UNAUTHORIZED' : apiRes.status === 403 ? 'FORBIDDEN' : undefined,
        error: msg,
        retryAfter: apiRes.retryAfter
      };
    }
    try {
      const parsed = parseElectronZoomJsonSafeIds(apiRes.bodyText);
      const rawMeetings = Array.isArray(parsed.meetings) ? parsed.meetings : [];
      const meetings = rawMeetings.map((m) => ({
        id: m && m.id !== undefined && m.id !== null ? String(m.id) : '',
        uuid: typeof m?.uuid === 'string' ? m.uuid : undefined,
        hostId: typeof m?.host_id === 'string' ? m.host_id : undefined,
        topic: typeof m?.topic === 'string' ? m.topic : '',
        type: typeof m?.type === 'number' ? m.type : 0,
        startTime: typeof m?.start_time === 'string' ? m.start_time : undefined,
        duration: typeof m?.duration === 'number' ? m.duration : undefined,
        timezone: typeof m?.timezone === 'string' ? m.timezone : undefined,
        createdAt: typeof m?.created_at === 'string' ? m.created_at : undefined,
        joinUrl: typeof m?.join_url === 'string' ? m.join_url : '',
        status: typeof m?.status === 'string' ? m.status : undefined
      }));
      return {
        ok: true,
        httpStatus: 200,
        meetings,
        nextPageToken: typeof parsed.next_page_token === 'string' ? parsed.next_page_token.trim() : '',
        pageCount: typeof parsed.page_count === 'number' ? parsed.page_count : 1,
        pageSize: typeof parsed.page_size === 'number' ? parsed.page_size : pageSize,
        totalRecords: typeof parsed.total_records === 'number' ? parsed.total_records : meetings.length,
        hostEmail: creds.hostEmail || null,
        hostScope: 'single_connected_host'
      };
    } catch {
      return { ok: false, httpStatus: 502, error: 'Invalid JSON returned by Zoom while listing meetings.' };
    }
  });

  ipcMain.handle('zoom:getMeeting', async (event, payload) => {
    validateIpcSender(event);
    const meetingId = String(payload?.meetingId || '').replace(/[^0-9]/g, '');
    if (meetingId.length < 8) return { ok: false, httpStatus: 400, error: 'Valid numeric Zoom meetingId is required.' };
    const creds = loadDecryptedElectronZoomCreds();
    if (!creds) return { ok: false, httpStatus: 401, error: 'Zoom credentials are not configured.' };
    const tokenRes = await getElectronZoomAccessToken(creds);
    if (!tokenRes.ok || !tokenRes.accessToken) return { ok: false, httpStatus: tokenRes.status === 401 ? 401 : 502, error: tokenRes.error || 'OAuth token unavailable.' };
    let apiRes = await performElectronZoomFetch(`${ZOOM_API_BASE_URL}/meetings/${encodeURIComponent(meetingId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${tokenRes.accessToken}`, Accept: 'application/json' }
    });
    if (apiRes.status === 401) {
      const refreshed = await getElectronZoomAccessToken(creds, true);
      if (refreshed.ok && refreshed.accessToken) {
        apiRes = await performElectronZoomFetch(`${ZOOM_API_BASE_URL}/meetings/${encodeURIComponent(meetingId)}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${refreshed.accessToken}`, Accept: 'application/json' }
        }, 0);
      }
    }
    if (apiRes.status < 200 || apiRes.status >= 300) {
      let msg = `Zoom inspect error (HTTP ${apiRes.status})`;
      try { msg = JSON.parse(apiRes.bodyText).message || msg; } catch {}
      const outStatus = apiRes.status === 401 || apiRes.status === 403 || apiRes.status === 404 || apiRes.status === 429 || apiRes.status >= 500 ? apiRes.status : 502;
      return { ok: false, httpStatus: outStatus, exists: apiRes.status !== 404, error: msg, retryAfter: apiRes.retryAfter };
    }
    const m = parseElectronZoomJsonSafeIds(apiRes.bodyText);
    // Review20 pass2 #1: Electron must return type/recurrence/occurrences
    // like the proxy/Android bridges — without them the reschedule path
    // could not tell a recurring series from a single meeting and a
    // one-lesson move PATCHed (moved) the whole series.
    const rawRecurrence = m.recurrence && typeof m.recurrence === 'object' ? m.recurrence : undefined;
    const recurrence = rawRecurrence ? {
      type: typeof rawRecurrence.type === 'number' ? rawRecurrence.type : undefined,
      repeatInterval: typeof rawRecurrence.repeat_interval === 'number' ? rawRecurrence.repeat_interval : undefined,
      weeklyDays: rawRecurrence.weekly_days !== undefined && rawRecurrence.weekly_days !== null
        ? String(rawRecurrence.weekly_days) : undefined
    } : undefined;
    const occurrences = Array.isArray(m.occurrences)
      ? m.occurrences.slice(0, 200).map((occ) => ({
          occurrenceId: occ && occ.occurrence_id !== undefined ? String(occ.occurrence_id) : undefined,
          startTime: occ && typeof occ.start_time === 'string' ? occ.start_time : undefined,
          duration: occ && typeof occ.duration === 'number' ? occ.duration : undefined,
          status: occ && typeof occ.status === 'string' ? occ.status : undefined
        }))
      : undefined;
    return {
      ok: true,
      httpStatus: 200,
      exists: true,
      zoomMeetingId: String(m.id || meetingId),
      type: typeof m.type === 'number' ? m.type : undefined,
      topic: String(m.topic || ''),
      joinUrl: String(m.join_url || ''),
      startUrl: typeof m.start_url === 'string' ? m.start_url : undefined,
      meetingPasscode: typeof m.password === 'string' ? m.password : undefined,
      startTime: typeof m.start_time === 'string' ? m.start_time : undefined,
      duration: typeof m.duration === 'number' ? m.duration : undefined,
      timezone: typeof m.timezone === 'string' ? m.timezone : undefined,
      recurrence,
      occurrences,
      status: typeof m.status === 'string' ? m.status : 'waiting'
    };
  });

  ipcMain.handle('zoom:deleteMeeting', async (event, payload) => {
    validateIpcSender(event);
    const meetingId = String(payload?.meetingId || '').replace(/[^0-9]/g, '');
    if (meetingId.length < 8) return { ok: false, httpStatus: 400, error: 'Valid numeric Zoom meetingId is required.' };
    const creds = loadDecryptedElectronZoomCreds();
    if (!creds) return { ok: false, httpStatus: 401, error: 'Zoom credentials are not configured.' };
    const tokenRes = await getElectronZoomAccessToken(creds);
    if (!tokenRes.ok || !tokenRes.accessToken) return { ok: false, httpStatus: tokenRes.status === 401 ? 401 : 502, error: tokenRes.error || 'OAuth token unavailable.' };
    // Never pass occurrence_id so recurring series are deleted completely
    let apiRes = await performElectronZoomFetch(`${ZOOM_API_BASE_URL}/meetings/${encodeURIComponent(meetingId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenRes.accessToken}`, Accept: 'application/json' }
    });
    if (apiRes.status === 401) {
      const refreshed = await getElectronZoomAccessToken(creds, true);
      if (refreshed.ok && refreshed.accessToken) {
        apiRes = await performElectronZoomFetch(`${ZOOM_API_BASE_URL}/meetings/${encodeURIComponent(meetingId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${refreshed.accessToken}`, Accept: 'application/json' }
        }, 0);
      }
    }
    if (apiRes.status === 404) {
      let msg = `Zoom meeting ${meetingId} not found (404)`;
      try { msg = JSON.parse(apiRes.bodyText).message || msg; } catch {}
      return { ok: false, httpStatus: 404, deleted: false, alreadyDeletedCandidate: true, zoomMeetingId: meetingId, error: msg };
    }
    if (apiRes.status !== 204 && (apiRes.status < 200 || apiRes.status >= 300)) {
      let msg = `Zoom DELETE error (HTTP ${apiRes.status})`;
      try { msg = JSON.parse(apiRes.bodyText).message || msg; } catch {}
      const outStatus = apiRes.status === 401 || apiRes.status === 403 || apiRes.status === 429 || apiRes.status >= 500 ? apiRes.status : 502;
      return {
        ok: false,
        httpStatus: outStatus,
        deleted: false,
        code: apiRes.status === 429 ? 'RATE_LIMITED' : apiRes.status === 401 ? 'UNAUTHORIZED' : apiRes.status === 403 ? 'FORBIDDEN' : undefined,
        error: msg,
        retryAfter: apiRes.retryAfter
      };
    }
    return { ok: true, httpStatus: 200, deleted: true, zoomMeetingId: meetingId };
  });
}

app.whenReady().then(() => {
  registerGrainSecureIpcHandlers();
  registerZoomSecureIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
