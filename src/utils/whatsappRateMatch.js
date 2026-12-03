import { dbOperations } from '@/lib/db';

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function score(a, b) {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.9;
  const ta = new Set(na.split(' ').filter(Boolean));
  const tb = new Set(nb.split(' ').filter(Boolean));
  let hit = 0;
  ta.forEach((t) => {
    if (tb.has(t)) hit += 1;
  });
  return hit / Math.max(ta.size, tb.size, 1);
}

/** Load Dexie rate_list_memory (Settings → Memory). */
export async function loadLocalRateMemory() {
  try {
    const all = (await dbOperations.getAll('rate_list_memory')) || [];
    return all.filter((r) => r.material_name && r.list_name !== 'tyre_work_memory');
  } catch {
    return [];
  }
}

/**
 * Enrich line items with selling/rate from local rate memory when backend match missing.
 */
export async function enrichItemsWithRateMemory(items = []) {
  const rates = await loadLocalRateMemory();
  return (items || []).map((it) => {
    if (it.rate && Number(it.rate) > 0 && it.rate_memory_id) return it;
    const work = it.work || it.work_name || '';
    let best = null;
    let bestScore = 0;
    for (const r of rates) {
      const s = score(work, r.material_name);
      if (s > bestScore) {
        bestScore = s;
        best = r;
      }
    }
    if (!best || bestScore < 0.55) return it;
    const rate = parseFloat(best.selling_price || best.rate || best.actual_price || 0) || 0;
    return {
      ...it,
      work: bestScore >= 0.8 ? best.material_name : work,
      work_name: bestScore >= 0.8 ? best.material_name : work,
      rate: String(rate || it.rate || ''),
      rate_memory_id: best.id,
      notes: [it.notes, `rate memory ${Math.round(bestScore * 100)}%`].filter(Boolean).join(' · '),
    };
  });
}
