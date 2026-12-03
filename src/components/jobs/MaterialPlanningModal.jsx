import React, { useEffect, useState, useCallback, useRef } from 'react';
import { ClipboardList, Save, FileOutput, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import Modal from '@/components/ui/Modal';
import MaterialPlanningExportModal from '@/components/jobs/MaterialPlanningExportModal';
import {
  seedLinesFromJobSheet,
  mergePlanLines,
  findMaterialPlan,
  upsertMaterialPlan,
  createPlanExtraLine,
  isPlanOnlyExtra,
} from '@/utils/materialPlanPersist';

const DEFAULT_DRAWING_HEIGHT = 280;

/**
 * Material Planning editor — isolated from Job Sheet estimateItems / extraWork.
 */
export default function MaterialPlanningModal({
  isOpen,
  onClose,
  estimateItems = [],
  extraWork = [],
  jobCtx = {},
  jobsheetId = null,
}) {
  const [lines, setLines] = useState([]);
  const [planId, setPlanId] = useState(null);
  const [planNo, setPlanNo] = useState('');
  const [notes, setNotes] = useState('');
  const [includeDrawing, setIncludeDrawing] = useState(false);
  const [drawingHeight, setDrawingHeight] = useState(DEFAULT_DRAWING_HEIGHT);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const drawingBoxRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const seed = seedLinesFromJobSheet(estimateItems, extraWork);
      const existing = await findMaterialPlan({
        jobsheetId,
        vehicleNo: jobCtx?.vehicleNo || '',
        date: jobCtx?.jobSheetDate || jobCtx?.date || '',
      });
      if (existing) {
        setPlanId(existing.id);
        setPlanNo(existing.plan_no || '');
        setNotes(existing.notes || '');
        setLines(mergePlanLines(seed, existing.plan_lines || existing.lines || []));
        const dj = existing.data_json || {};
        setIncludeDrawing(Boolean(dj.include_drawing));
        setDrawingHeight(
          Math.max(120, Math.round(Number(dj.drawing_height) || DEFAULT_DRAWING_HEIGHT))
        );
      } else {
        setPlanId(null);
        setPlanNo('');
        setNotes('');
        setLines(seed);
        setIncludeDrawing(false);
        setDrawingHeight(DEFAULT_DRAWING_HEIGHT);
      }
    } catch (err) {
      console.error(err);
      toast.error('Material plan load failed');
      setLines(seedLinesFromJobSheet(estimateItems, extraWork));
    } finally {
      setLoading(false);
    }
  }, [estimateItems, extraWork, jobsheetId, jobCtx?.vehicleNo, jobCtx?.jobSheetDate, jobCtx?.date]);

  useEffect(() => {
    if (!isOpen) {
      setExportOpen(false);
      return;
    }
    load();
  }, [isOpen, load]);

  const syncDrawingHeightFromDom = () => {
    const el = drawingBoxRef.current;
    if (!el) return;
    const h = Math.round(el.offsetHeight || drawingHeight);
    if (h >= 120) setDrawingHeight(h);
  };

  const allSelected = lines.length > 0 && lines.every((l) => l.selected);
  const selectedCount = lines.filter((l) => l.selected).length;

  const toggleAll = (checked) => {
    setLines((prev) => prev.map((l) => ({ ...l, selected: checked })));
  };

  const updateLine = (sourceKey, patch) => {
    setLines((prev) =>
      prev.map((l) => (l.source_key === sourceKey ? { ...l, ...patch } : l))
    );
  };

  const addExtraLine = () => {
    setLines((prev) => [...prev, createPlanExtraLine(prev.length)]);
  };

  const removeLine = (sourceKey) => {
    setLines((prev) =>
      prev
        .filter((l) => l.source_key !== sourceKey)
        .map((l, idx) => ({ ...l, sort_order: idx }))
    );
  };

  const handleSave = async () => {
    syncDrawingHeightFromDom();
    const heightNow = drawingBoxRef.current?.offsetHeight
      ? Math.round(drawingBoxRef.current.offsetHeight)
      : drawingHeight;

    if (!lines.length) {
      toast.error('No work lines to save');
      return null;
    }
    setSaving(true);
    try {
      const saved = await upsertMaterialPlan({
        existingId: planId,
        jobsheetId,
        jobCtx,
        lines,
        notes,
        planNo: planNo || null,
        includeDrawing,
        drawingHeight: heightNow,
      });
      setPlanId(saved.id);
      setPlanNo(saved.plan_no || planNo);
      setDrawingHeight(Math.max(120, Math.round(Number(heightNow) || DEFAULT_DRAWING_HEIGHT)));
      toast.success('Material plan saved');
      return saved;
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Failed to save material plan');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleGenerate = async () => {
    if (selectedCount < 1) {
      toast.error('Kam se kam ek line tick karein');
      return;
    }
    const saved = await handleSave();
    if (!saved) return;
    setExportOpen(true);
  };

  const selectedLines = lines.filter((l) => l.selected);
  const exportDrawingHeight =
    (includeDrawing && drawingBoxRef.current?.offsetHeight
      ? Math.round(drawingBoxRef.current.offsetHeight)
      : drawingHeight) || DEFAULT_DRAWING_HEIGHT;

  return (
    <>
      <Modal
        isOpen={isOpen && !exportOpen}
        onClose={onClose}
        title="Material Planning"
        size="xxl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm bg-gray-50 dark:bg-gray-800 rounded-lg p-3 border dark:border-gray-700">
            <div>
              <span className="text-gray-500">Party:</span>{' '}
              <strong>{jobCtx?.partyName || '—'}</strong>
            </div>
            <div>
              <span className="text-gray-500">Vehicle:</span>{' '}
              <strong>{jobCtx?.vehicleNo || '—'}</strong>
            </div>
            <div>
              <span className="text-gray-500">Date:</span>{' '}
              <strong>{jobCtx?.jobSheetDate || jobCtx?.date || '—'}</strong>
            </div>
          </div>

          <p className="text-xs text-gray-500">
            Tick + edit yahan sirf Material Planning ke liye hain — Job Sheet / Work Order update nahi hote.
          </p>

          {loading ? (
            <div className="py-10 text-center text-gray-500">Loading…</div>
          ) : (
            <>
              <div className="flex justify-between items-center mb-1">
                <span className="text-sm font-medium text-gray-600 dark:text-gray-300">
                  Work checklist
                </span>
                <button
                  type="button"
                  onClick={addExtraLine}
                  className="text-sm text-blue-600 hover:text-blue-800 font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" />
                  Add Extra
                </button>
              </div>

              {lines.length === 0 ? (
                <div className="py-8 text-center text-gray-500 border rounded-lg dark:border-gray-700">
                  No lines. Add Extra se naya row add karein, ya Job Sheet mein kaam rakhein.
                </div>
              ) : (
                <div className="overflow-x-auto border rounded-lg dark:border-gray-700">
                  <table className="w-full text-sm border dark:border-gray-700">
                    <thead className="bg-gray-50 dark:bg-gray-800 text-left">
                      <tr>
                        <th className="p-1 border dark:border-gray-700 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={(e) => toggleAll(e.target.checked)}
                            title="Select all"
                            aria-label="Select all"
                          />
                        </th>
                        <th className="p-1 border dark:border-gray-700 w-16">Type</th>
                        <th className="p-1 border dark:border-gray-700">Work</th>
                        <th className="p-1 border dark:border-gray-700 w-16">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((line) => (
                        <tr key={line.source_key} className="border-b dark:border-gray-700">
                          <td className="p-1 border dark:border-gray-700 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(line.selected)}
                              onChange={(e) =>
                                updateLine(line.source_key, { selected: e.target.checked })
                              }
                              aria-label={`Select ${line.display_text || line.source_key}`}
                            />
                          </td>
                          <td className="p-1 border dark:border-gray-700 text-xs uppercase text-gray-500">
                            {line.source_type === 'extra' ? 'Extra' : 'Work'}
                          </td>
                          <td className="p-1 border dark:border-gray-700">
                            <input
                              type="text"
                              value={line.display_text || ''}
                              onChange={(e) =>
                                updateLine(line.source_key, { display_text: e.target.value })
                              }
                              className="w-full bg-transparent border-none outline-none focus:outline-none dark:text-white"
                              placeholder="Work description"
                            />
                          </td>
                          <td className="p-1 border dark:border-gray-700 text-center">
                            {isPlanOnlyExtra(line) ? (
                              <button
                                type="button"
                                onClick={() => removeLine(line.source_key)}
                                className="text-red-500 hover:text-red-700 inline-flex"
                                title="Delete extra row"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          <div className="border rounded-lg p-3 dark:border-gray-700 space-y-2">
            <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeDrawing}
                onChange={(e) => setIncludeDrawing(e.target.checked)}
              />
              Drawing Panel
            </label>
            {includeDrawing ? (
              <div>
                <div
                  ref={drawingBoxRef}
                  className="border-2 border-dashed border-gray-400 dark:border-gray-500 bg-white dark:bg-gray-900 rounded-sm relative"
                  style={{
                    height: drawingHeight,
                    minHeight: 120,
                    minWidth: '100%',
                    resize: 'vertical',
                    overflow: 'auto',
                  }}
                  onMouseUp={syncDrawingHeightFromDom}
                  onTouchEnd={syncDrawingHeightFromDom}
                  aria-label="Resizable drawing area"
                >
                  <span className="absolute inset-0 flex items-center justify-center text-xs text-gray-400 pointer-events-none">
                    Drawing / Sketch area — corner se drag karke size badhao / chhota karo
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Box ke neeche-right corner se mouse se height adjust karein. Print/PDF mein yahi size jayega.
                </p>
              </div>
            ) : null}
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Plan notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-1 border rounded dark:bg-gray-900 dark:border-gray-600 text-sm"
              placeholder="Optional notes for this material plan"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t dark:border-gray-700">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              Close
            </button>
            <button
              type="button"
              disabled={saving || !lines.length}
              onClick={() => handleSave()}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              Save
            </button>
            <button
              type="button"
              disabled={saving || selectedCount < 1}
              onClick={handleGenerate}
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <FileOutput className="w-4 h-4" />
              Generate ({selectedCount})
            </button>
          </div>
        </div>
      </Modal>

      <MaterialPlanningExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        onBack={() => setExportOpen(false)}
        jobCtx={jobCtx}
        planNo={planNo}
        notes={notes}
        selectedLines={selectedLines}
        includeDrawing={includeDrawing}
        drawingHeight={exportDrawingHeight}
      />
    </>
  );
}

export function MaterialPlanningButtonIcon(props) {
  return <ClipboardList {...props} />;
}
