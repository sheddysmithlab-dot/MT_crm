import React, { useState } from 'react';
import { Printer, FileDown, ArrowLeft } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { toast } from 'sonner';
import Modal from '@/components/ui/Modal';
import { openPrintPreview, PRINT_PRESETS, html2canvasExport } from '@/utils/printHelpers';

const PRINT_ID = 'material-planning-print';

export default function MaterialPlanningExportModal({
  isOpen,
  onClose,
  onBack,
  jobCtx = {},
  planNo = '',
  notes = '',
  selectedLines = [],
  includeDrawing = false,
  drawingHeight = 280,
}) {
  const [busy, setBusy] = useState(false);

  const handlePrint = () => {
    const el = document.getElementById(PRINT_ID);
    if (!el) {
      toast.error('Preview not found');
      return;
    }
    const success = openPrintPreview({
      elementId: PRINT_ID,
      title: `Material Planning - ${jobCtx?.vehicleNo || 'N/A'}`,
      ...PRINT_PRESETS.jobSheet,
    });
    if (!success) toast.error('Failed to open print preview');
  };

  const buildPdf = async () => {
    const input = document.getElementById(PRINT_ID);
    if (!input) {
      toast.error('Preview not found');
      return null;
    }
    const clone = input.cloneNode(true);
    clone.style.position = 'fixed';
    clone.style.top = '-9999px';
    clone.style.left = '-9999px';
    clone.style.width = '794px';
    clone.style.background = '#fff';
    clone.style.padding = '28px 32px';
    clone.style.fontFamily = "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";
    clone.style.fontSize = '13px';
    clone.style.color = '#000';
    clone.querySelectorAll('.no-print').forEach((el) => {
      el.style.display = 'none';
    });
    document.body.appendChild(clone);
    await new Promise((r) => setTimeout(r, 200));

    const cloneHeight = clone.scrollHeight + 40;
    const canvas = await html2canvasExport(clone, {
      scale: 2,
      useCORS: true,
      logging: false,
      width: 794,
      height: cloneHeight,
      windowWidth: 794,
      windowHeight: cloneHeight,
      scrollY: 0,
      scrollX: 0,
    });
    document.body.removeChild(clone);

    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();
    const imgHeight = (canvas.height * pdfWidth) / canvas.width;

    if (imgHeight <= pdfHeight) {
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, imgHeight);
    } else {
      let yOffset = 0;
      let remainingHeight = imgHeight;
      while (remainingHeight > 0) {
        pdf.addImage(imgData, 'PNG', 0, -yOffset, pdfWidth, imgHeight);
        remainingHeight -= pdfHeight;
        yOffset += pdfHeight;
        if (remainingHeight > 0) pdf.addPage();
      }
    }

    const vehicleSuffix = jobCtx?.vehicleNo
      ? String(jobCtx.vehicleNo).replace(/\s+/g, '').slice(-4)
      : '0000';
    const filename = `MP_${vehicleSuffix}_${(planNo || 'plan').slice(-8)}.pdf`;
    return { pdf, filename };
  };

  const handleSavePdf = async () => {
    setBusy(true);
    try {
      const built = await buildPdf();
      if (!built) return;
      built.pdf.save(built.filename);
      toast.success('Material Planning PDF saved');
    } catch (err) {
      console.error(err);
      toast.error('PDF generate failed — Print try karein');
    } finally {
      setBusy(false);
    }
  };

  const boxH = Math.max(120, Math.round(Number(drawingHeight) || 280));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Material Planning — Print / Save PDF" size="xxl">
      <div className="space-y-4">
        <div
          id={PRINT_ID}
          className="bg-white text-black border rounded-lg p-6"
          style={{ fontSize: '14px' }}
        >
          <div className="border-b-2 border-black pb-3 mb-4">
            <h2 className="font-bold uppercase tracking-wide" style={{ fontSize: '22px' }}>
              Material Planning
            </h2>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div>
                <strong>Party:</strong> {jobCtx?.partyName || '—'}
              </div>
              <div>
                <strong>Vehicle:</strong> {jobCtx?.vehicleNo || '—'}
              </div>
              <div>
                <strong>Date:</strong> {jobCtx?.jobSheetDate || jobCtx?.date || '—'}
              </div>
              <div>
                <strong>Plan No:</strong> {planNo || '—'}
              </div>
            </div>
            {notes ? (
              <p className="mt-2 text-sm">
                <strong>Notes:</strong> {notes}
              </p>
            ) : null}
          </div>

          <table className="w-full border-collapse text-sm mb-6">
            <thead>
              <tr>
                <th className="border border-black p-1 w-12 text-left">#</th>
                <th className="border border-black p-1 text-left">Work</th>
              </tr>
            </thead>
            <tbody>
              {selectedLines.length === 0 ? (
                <tr>
                  <td colSpan={2} className="border border-black p-4 text-center text-gray-500">
                    No lines selected
                  </td>
                </tr>
              ) : (
                selectedLines.map((line, idx) => (
                  <tr key={line.source_key || idx}>
                    <td className="border border-black p-1 align-top">{idx + 1}</td>
                    <td className="border border-black p-1 align-top">
                      {line.display_text || line.original_text || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {includeDrawing ? (
            <div className="mt-4">
              <div className="font-semibold mb-2 text-sm uppercase tracking-wide">
                Drawing / Sketch
              </div>
              <div
                className="border-2 border-black rounded-sm bg-white"
                style={{ height: boxH, minHeight: 120 }}
                aria-label="Blank area for shop-floor sketch"
              />
              <p className="text-xs text-gray-500 mt-1 no-print">
                Print ke baad shop floor pe haath se drawing / sketch yahan likhein.
              </p>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap justify-between gap-2 pt-2 border-t dark:border-gray-700">
          <button
            type="button"
            onClick={onBack || onClose}
            className="px-4 py-2 rounded-lg border dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handlePrint}
              className="px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-900 text-white font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              Print
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSavePdf}
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <FileDown className="w-4 h-4" />
              Save PDF
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
