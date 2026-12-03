/**
 * Vendor/labour/supplier ledger rows may store amounts as debit/credit
 * OR debit_amount/credit_amount depending on write path. Always coalesce.
 * An explicit 0 in one column must not hide a real amount in the other
 * (`0 ?? 500` stays 0, which used to drop payments from the balance).
 */
function readLedgerAmount(primary, fallback) {
  const a = parseFloat(primary);
  const b = parseFloat(fallback);
  const aOk = Number.isFinite(a);
  const bOk = Number.isFinite(b);
  if (aOk && a !== 0) return a;
  if (bOk && b !== 0) return b;
  if (aOk) return a;
  if (bOk) return b;
  return 0;
}

export function ledgerDebit(entry) {
  return readLedgerAmount(entry?.debit_amount, entry?.debit);
}

export function ledgerCredit(entry) {
  return readLedgerAmount(entry?.credit_amount, entry?.credit);
}

/** Ensure both field pairs exist so UI that reads only *_amount still works. */
export function normalizeLedgerEntry(entry) {
  if (!entry || typeof entry !== 'object') return entry;
  const debit = ledgerDebit(entry);
  const credit = ledgerCredit(entry);
  return {
    ...entry,
    debit_amount: debit,
    credit_amount: credit,
    debit,
    credit,
  };
}

export function normalizeLedgerEntries(entries) {
  return (Array.isArray(entries) ? entries : []).map(normalizeLedgerEntry);
}
