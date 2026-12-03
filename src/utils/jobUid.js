/** Short immutable visit id shared across inspection → estimate → jobsheet → bill → invoice. */

export const JOB_UID_KEY = 'job_uid';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function randomBase32(length = 8) {
  const out = [];
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i += 1) {
      out.push(CROCKFORD[bytes[i] % 32]);
    }
    return out.join('');
  }
  for (let i = 0; i < length; i += 1) {
    out.push(CROCKFORD[Math.floor(Math.random() * 32)]);
  }
  return out.join('');
}

/** @returns {string} e.g. J3K7M9P2 */
export function generateJobUid() {
  return `J${randomBase32(8)}`;
}

/** Read job_uid from record or context (snake or camel). */
export function getJobUid(source) {
  if (!source || typeof source !== 'object') return '';
  const raw = source.job_uid ?? source.jobUid ?? '';
  return String(raw).trim();
}

/** Return existing uid or generate a new one. */
export function ensureJobUid(source) {
  const existing = getJobUid(source);
  return existing || generateJobUid();
}

/** Filter rows that share the same job_uid. */
export function matchByJobUid(rows, uid) {
  const key = String(uid || '').trim();
  if (!key || !Array.isArray(rows)) return [];
  return rows.filter((row) => getJobUid(row) === key);
}

/** Stamp job_uid onto a payload object (immutable). */
export function withJobUid(payload, uid) {
  const value = String(uid || getJobUid(payload) || '').trim();
  if (!value) return { ...payload };
  return { ...payload, job_uid: value, jobUid: value };
}
