/**
 * Material Planning — isolated from Job Sheet lines.
 * Seed/merge helpers + Dexie/API upsert. Never mutates estimateItems / extraWork.
 */
import { dbOperations } from '@/lib/db';
import { broadcastDataChange } from '@/utils/dataSync';
import { newId } from '@/utils/omPeriod';

function lineText(item) {
  return String(item?.item || item?.description || item?.work || '').trim();
}

export function createPlanExtraLine(sortOrder = 0) {
  return {
    source_key: `plan-extra-${newId()}`,
    source_type: 'extra',
    original_text: '',
    display_text: '',
    selected: true,
    sort_order: sortOrder,
  };
}

export function isPlanOnlyExtra(line) {
  return String(line?.source_key || '').startsWith('plan-extra-');
}

/**
 * Build fresh planning lines from Job Sheet Work + Extra Work (one-way copy).
 */
export function seedLinesFromJobSheet(estimateItems = [], extraWork = []) {
  const lines = [];
  (estimateItems || []).forEach((item, index) => {
    const text = lineText(item);
    lines.push({
      source_key: `work-${index}`,
      source_type: 'work',
      original_text: text,
      display_text: text,
      selected: true,
      sort_order: lines.length,
    });
  });
  (extraWork || []).forEach((item, index) => {
    const text = lineText(item);
    lines.push({
      source_key: `extra-${index}`,
      source_type: 'extra',
      original_text: text,
      display_text: text,
      selected: true,
      sort_order: lines.length,
    });
  });
  return lines;
}

/**
 * Merge saved plan lines onto a fresh seed by source_key.
 * Keeps edits / ticks; appends planning-only Extra rows; drops deleted job lines.
 */
export function mergePlanLines(seedLines = [], savedLines = []) {
  const byKey = new Map();
  (savedLines || []).forEach((row) => {
    if (row?.source_key) byKey.set(row.source_key, row);
  });

  const merged = (seedLines || []).map((seed, idx) => {
    const prev = byKey.get(seed.source_key);
    if (!prev) {
      return { ...seed, sort_order: idx };
    }
    return {
      ...seed,
      display_text:
        prev.display_text != null && String(prev.display_text).length
          ? String(prev.display_text)
          : seed.display_text,
      selected: typeof prev.selected === 'boolean' ? prev.selected : seed.selected,
      sort_order: idx,
    };
  });

  const seedKeys = new Set(merged.map((l) => l.source_key));
  (savedLines || []).forEach((row) => {
    if (!row?.source_key || seedKeys.has(row.source_key)) return;
    if (!isPlanOnlyExtra(row)) return;
    merged.push({
      source_key: row.source_key,
      source_type: 'extra',
      original_text: row.original_text || '',
      display_text: row.display_text || '',
      selected: typeof row.selected === 'boolean' ? row.selected : true,
      sort_order: merged.length,
    });
  });

  return merged.map((l, idx) => ({ ...l, sort_order: idx }));
}

export function makePlanNo(vehicleNo = '') {
  const v = String(vehicleNo || 'NA').replace(/\s+/g, '').slice(-6).toUpperCase() || 'NA';
  return `MP-${v}-${Date.now().toString(36).toUpperCase()}`;
}

export async function findMaterialPlan({ jobsheetId = null, vehicleNo = '', date = '' } = {}) {
  const all = await dbOperations.getAll('material_plans').catch(() => []);
  const rows = (all || []).filter((r) => !r?.deleted_at);
  if (jobsheetId) {
    const hit = rows.find((r) => r.jobsheet_id === jobsheetId);
    if (hit) return hit;
  }
  const v = String(vehicleNo || '').trim();
  const d = String(date || '').trim().slice(0, 10);
  if (v && d) {
    return (
      rows.find(
        (r) =>
          String(r.vehicle_no || '').trim() === v &&
          String(r.date || '').trim().slice(0, 10) === d
      ) || null
    );
  }
  return null;
}

/**
 * Upsert material plan. Does not touch jobsheets / estimateItems / extraWork.
 */
export async function upsertMaterialPlan({
  existingId = null,
  jobsheetId = null,
  jobCtx = {},
  lines = [],
  notes = '',
  planNo = null,
  includeDrawing = false,
  drawingHeight = 280,
} = {}) {
  const now = new Date().toISOString();
  const vehicle_no = jobCtx?.vehicleNo || '';
  const party_name = jobCtx?.partyName || '';
  const date = (jobCtx?.jobSheetDate || jobCtx?.date || now.slice(0, 10)).toString().slice(0, 10);

  const payload = {
    plan_no: planNo || makePlanNo(vehicle_no),
    jobsheet_id: jobsheetId || null,
    vehicle_no,
    party_name,
    date,
    plan_lines: (lines || []).map((l, idx) => ({
      source_key: l.source_key,
      source_type: l.source_type || 'work',
      original_text: l.original_text || '',
      display_text: l.display_text || '',
      selected: Boolean(l.selected),
      sort_order: typeof l.sort_order === 'number' ? l.sort_order : idx,
    })),
    notes: notes || '',
    data_json: {
      include_drawing: Boolean(includeDrawing),
      drawing_height: Math.max(120, Math.round(Number(drawingHeight) || 280)),
    },
    updated_at: now,
  };

  if (existingId) {
    const updated = await dbOperations.update('material_plans', existingId, payload);
    broadcastDataChange('material_plans', 'updated', { id: existingId });
    return updated || { id: existingId, ...payload };
  }

  const id = newId();
  const created = await dbOperations.insert('material_plans', {
    id,
    ...payload,
    created_at: now,
    synced_from: 'local',
  });
  broadcastDataChange('material_plans', 'created', { id: created?.id || id });
  return created || { id, ...payload };
}
