/**
 * Every error popup (toast.error) is stored on Settings → Bug Reports.
 * Success, info, and other notifications are left alone, and this save
 * does not show a toast of its own.
 */
import { toast } from 'sonner';

const DEDUPE_MS = 20000;
const recent = new Map();
let depth = 0;

const asText = (value) => {
  if (value == null || value === false) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join(' ');
  if (typeof value === 'object' && value.props) return asText(value.props.children);
  return '';
};

const currentReporter = () => {
  try {
    const raw = localStorage.getItem('malwa-auth-storage');
    const state = JSON.parse(raw)?.state || {};
    const user = state.user || {};
    const profile = state.profile || {};
    const name =
      profile.name ||
      profile.full_name ||
      profile.fullName ||
      user.name ||
      user.username ||
      user.email ||
      'User';
    return {
      reporter_id: user.id || profile.id || '',
      reporter_name: name,
      reporter_role: profile.role || user.role || '',
      reporter_email: user.email || profile.email || '',
    };
  } catch {
    return { reporter_id: '', reporter_name: 'User', reporter_role: '', reporter_email: '' };
  }
};

const remember = (key) => {
  const now = Date.now();
  for (const [saved, at] of recent) {
    if (now - at > DEDUPE_MS) recent.delete(saved);
  }
  if (recent.has(key)) return false;
  recent.set(key, now);
  return true;
};

const saveErrorPopup = async (message, data) => {
  const titleText = asText(message);
  const extra = asText(data?.description);
  const details = [titleText, extra].filter(Boolean).join('\n');
  if (!details) return;

  const pagePath = `${window.location.pathname}${window.location.search || ''}`;
  if (!remember(`${pagePath}\n${details}`)) return;

  depth += 1;
  try {
    const { dbOperations } = await import('@/lib/db');
    await dbOperations.insert('bug_reports', {
      title: (titleText || details).slice(0, 120),
      details,
      page_path: pagePath,
      page_title: document.title || '',
      status: 'open',
      source: 'error_popup',
      ...currentReporter(),
      image_name: '',
      screenshot: '',
    });
  } catch (err) {
    console.warn('[BugReport] error popup save failed', err);
  } finally {
    depth -= 1;
  }
};

const originalError = toast.error.bind(toast);
toast.error = (message, data) => {
  const shown = originalError(message, data);
  if (depth === 0) {
    saveErrorPopup(message, data);
  }
  return shown;
};
