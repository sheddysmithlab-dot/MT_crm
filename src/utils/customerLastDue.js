import { dbOperations } from '@/lib/db';

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

const entryDateOf = (entry) => entry?.entry_date || entry?.date || entry?.created_at || '';

export const formatDueDateDdMmYyyy = (value) => {
  if (!value) return '';
  const text = String(value);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const dt = new Date(text.includes('T') || text.includes('Z') ? text : `${text}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return '';
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${dt.getFullYear()}`;
};

const namesMatch = (a, b) => {
  const x = String(a || '').trim().toLowerCase();
  const y = String(b || '').trim().toLowerCase();
  return x && y && x === y;
};

/** Closing debit balance from customer ledger, plus the date it has been pending since. */
export const lookupCustomerLastDue = async (partyName) => {
  const name = String(partyName || '').trim();
  if (!name) return { amount: 0, since: null };

  const customers = await dbOperations.getAll('customers');
  const customer = (customers || []).find((c) => namesMatch(c.name, name));
  if (!customer) return { amount: 0, since: null };

  const entries = ((await dbOperations.getAll('customer_ledger_entries')) || [])
    .filter((e) => String(e.customer_id) === String(customer.id))
    .sort((a, b) => {
      const da = String(entryDateOf(a));
      const db = String(entryDateOf(b));
      if (da !== db) return da.localeCompare(db);
      return new Date(a.created_at || 0) - new Date(b.created_at || 0);
    });

  let running = num(customer.opening_balance);
  let pendingSince = running > 0.009 ? (customer.created_at || null) : null;

  for (const entry of entries) {
    running += num(entry.debit) - num(entry.credit);
    const d = entryDateOf(entry);
    if (running <= 0.009) pendingSince = null;
    else if (!pendingSince) pendingSince = d;
  }

  return {
    amount: running,
    since: pendingSince,
    customerId: customer.id,
  };
};
