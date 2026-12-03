(function (root) {
  const LC = (root.MalwaLC = root.MalwaLC || {});

  /** Normalize to +<country><number>. Indian 10-digit mobiles get +91. */
  function normalize(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91${digits}`;
    if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
    if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
    if (digits.length >= 8 && digits.length <= 15) return `+${digits}`;
    return '';
  }

  function last10(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    return digits.length >= 10 ? digits.slice(-10) : digits;
  }

  function samePhone(a, b) {
    const x = last10(a);
    return !!x && x.length >= 8 && x === last10(b);
  }

  LC.phone = { normalize, last10, samePhone };
})(typeof globalThis !== 'undefined' ? globalThis : self);
