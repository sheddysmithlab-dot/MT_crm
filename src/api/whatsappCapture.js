import { apiRequest } from './client';

const BASE = '/integrations/whatsapp-web';

export function getCaptureStatus() {
  return apiRequest(`${BASE}/status`);
}

export function listCaptures(params = {}) {
  const qs = new URLSearchParams();
  ['status', 'category', 'q', 'from', 'to'].forEach((k) => {
    if (params[k]) qs.set(k, params[k]);
  });
  if (params.skip != null) qs.set('skip', String(params.skip));
  if (params.limit != null) qs.set('limit', String(params.limit));
  const q = qs.toString();
  return apiRequest(`${BASE}/captures${q ? `?${q}` : ''}`);
}

/** Module inbox (AI / group-routed captures) */
export function listInbox(params = {}) {
  const qs = new URLSearchParams();
  ['module', 'status', 'q', 'from', 'to'].forEach((k) => {
    if (params[k]) qs.set(k, params[k]);
  });
  if (params.skip != null) qs.set('skip', String(params.skip));
  if (params.limit != null) qs.set('limit', String(params.limit));
  const q = qs.toString();
  return apiRequest(`${BASE}/inbox${q ? `?${q}` : ''}`);
}

export function getInboxItem(id) {
  return apiRequest(`${BASE}/inbox/${encodeURIComponent(id)}`);
}

/** Drain AI queue: filter + rate_list_memory match → module WhatsApp Data */
export function processAiQueue(limit = 10) {
  return apiRequest(`${BASE}/analyze/process?limit=${limit}`, { method: 'POST', body: {} });
}

export function analyzeCapture(id) {
  return apiRequest(`${BASE}/analyze/${encodeURIComponent(id)}`, { method: 'POST', body: {} });
}

export function submitInboxCapture(id, payload) {
  return apiRequest(`${BASE}/inbox/${encodeURIComponent(id)}/submit`, {
    method: 'POST',
    body: payload,
  });
}

export function moduleKeyFromLabel(label) {
  const m = String(label || '').toLowerCase();
  if (m === 'jobs') return 'jobs';
  if (m === 'accounts') return 'accounts';
  if (m === 'customer') return 'customer';
  if (m === 'vendors') return 'vendors';
  if (m === 'supplier') return 'supplier';
  if (m === 'employee' || m === 'labour') return 'labour';
  if (m === 'inventory') return 'inventory';
  if (m === 'o&m' || m === 'om') return 'om';
  if (m === 'others' || m === 'other') return 'other';
  return m || undefined;
}

const PLACEHOLDER_MSG_RE =
  /^\[(image|voice|audio|document|video|pdf)[^\]]*\]$/i;

/** Prefer OCR / STT / AI combined text over attachment placeholders for form fill. */
export function combinedCaptureText(r) {
  if (!r) return '';
  const extracted = r.extracted_json || r.extracted || {};
  const fromAi = String(extracted.combined_text || '').trim();
  const msg = String(r.message_text || r.message || '').trim();
  const ocr = String(r.ocr_text || r.ocrText || '').trim();
  const tr = String(r.transcript_text || r.transcriptText || '').trim();
  const parts = [];
  const isPlaceholder =
    !msg ||
    PLACEHOLDER_MSG_RE.test(msg) ||
    /^loading[.…]*$/i.test(msg) ||
    /attachment from whatsapp/i.test(msg);
  if (!isPlaceholder) parts.push(msg);
  if (ocr) parts.push(ocr);
  if (tr) parts.push(tr);
  if (fromAi && !parts.includes(fromAi)) parts.push(fromAi);
  if (parts.length) return parts.join('\n').trim();
  return msg;
}

export function normalizeInboxRow(r) {
  if (!r) return null;
  if (r.capturedAt && r.module) return r;
  const mod = r.target_module;
  const moduleLabel =
    mod === 'jobs'
      ? 'Jobs'
      : mod === 'accounts'
        ? 'Accounts'
        : mod === 'customer'
          ? 'Customer'
          : mod === 'vendors'
            ? 'Vendors'
            : mod === 'supplier'
              ? 'Supplier'
              : mod === 'labour'
                ? 'Employee'
                : mod === 'inventory'
                  ? 'Inventory'
                  : mod === 'om'
                    ? 'O&M'
                    : 'Others';
  const mediaRows = Array.isArray(r.media) ? r.media : [];
  const media =
    mediaRows.length > 0
      ? mediaRows.map((m) => (m.media_kind === 'audio' ? 'voice' : m.media_kind || m.kind || 'document'))
      : r.media_type && r.media_type !== 'text'
        ? [r.media_type === 'audio' ? 'voice' : r.media_type]
        : [];
  const status =
    r.analysis_status === 'analyzing'
      ? 'analyzing'
      : r.analysis_status === 'ready'
        ? r.status === 'pending'
          ? 'pending'
          : r.status
        : r.status || 'pending';
  const combined = combinedCaptureText(r);
  return {
    id: r.id,
    capturedAt: r.captured_at || r.capturedAt,
    fromNumber: r.sender_phone || r.fromNumber || '',
    senderName: r.sender_name || r.senderName || '',
    group: r.chat_name || moduleLabel,
    module: moduleLabel,
    vehicleNo: r.vehicle_no || r.vehicleNo || '—',
    message: combined || r.message_text || r.message || '',
    ocrText: r.ocr_text || '',
    transcriptText: r.transcript_text || '',
    attachments: media,
    mediaFiles: mediaRows,
    status,
    analysisStatus: r.analysis_status || 'none',
    extracted: r.extracted_json || null,
    items: r.items || [],
    suggestedPage: r.suggested_page,
    targetModule: r.target_module,
    raw: r,
  };
}

export function getAiSettings() {
  return apiRequest(`${BASE}/ai-settings`);
}

export function saveAiSettings(payload) {
  return apiRequest(`${BASE}/ai-settings`, { method: 'PUT', body: payload });
}

export function testAiSettings(payload = {}) {
  return apiRequest(`${BASE}/ai-settings/test`, { method: 'POST', body: payload });
}

export function listGroupMaps() {
  return apiRequest(`${BASE}/group-maps`);
}

export function saveGroupMap(payload, id) {
  if (id) return apiRequest(`${BASE}/group-maps/${encodeURIComponent(id)}`, { method: 'PUT', body: payload });
  return apiRequest(`${BASE}/group-maps`, { method: 'POST', body: payload });
}

export function updateCapture(id, payload) {
  return apiRequest(`${BASE}/captures/${encodeURIComponent(id)}`, { method: 'PUT', body: payload });
}

export function deleteCapture(id) {
  return apiRequest(`${BASE}/captures/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Permanently delete WhatsApp Data rows (backend + vault soft-delete). */
export function bulkDeleteCaptures(ids = []) {
  const clean = [...new Set((ids || []).map((id) => String(id || '').trim()).filter(Boolean))];
  return apiRequest(`${BASE}/captures/bulk-delete`, {
    method: 'POST',
    body: { ids: clean },
  });
}

export function createConnectCode() {
  return apiRequest(`${BASE}/connect-code`, { method: 'POST', body: {} });
}

export function listConnectCodes() {
  return apiRequest(`${BASE}/tokens`);
}

export function revokeConnectCode(id) {
  return apiRequest(`${BASE}/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Backend route not deployed yet (or API unreachable). */
export function isNotReady(err) {
  const s = err?.status;
  return s === 404 || s === 501 || s === 502 || s === 503 || s === 0 || s == null;
}
