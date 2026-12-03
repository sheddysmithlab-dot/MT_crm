/**
 * Quiet-by-default logging for production web CRM.
 * Enable verbose logs: localStorage.setItem('malwa_debug','1'); location.reload()
 */
export function isMalwaDebug() {
  try {
    return localStorage.getItem('malwa_debug') === '1';
  } catch {
    return false;
  }
}

export function dlog(...args) {
  if (isMalwaDebug()) console.log(...args);
}

export function dwarn(...args) {
  if (isMalwaDebug()) console.warn(...args);
}
