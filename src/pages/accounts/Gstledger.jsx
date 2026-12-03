import { useState, useEffect } from 'react';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { Download, Edit2, FileText, Printer } from 'lucide-react';
import SendForApprovalButton from '@/components/approvals/SendForApprovalButton';
import { toast } from 'sonner';
import { dbOperations } from '@/lib/db';
import { exportToCSV, exportToPDF, formatCurrency, formatDate } from '@/utils/exportHelpers';
import { openPrintPreview, PRINT_PRESETS } from '@/utils/printHelpers';
import { isInvoiceGstStopped, resolveInvoiceGstBreakdown } from '@/utils/invoiceTotals';

// Convert a "YYYY-MM" month string into the first and last calendar day of
// that month. Uses local date parts (no toISOString) so the last day is never
// shifted back by a timezone offset.
// Detect an IGST entry no matter how the source module stored it: sell invoices
// save "IGST" / "CGST+SGST" while purchases save "igst" / "cgst_sgst".
const isIgstType = (value) =>
  String(value || '').toLowerCase().replace(/[^a-z]/g, '') === 'igst';

const getMonthDateRange = (monthStr) => {
  const [year, month] = String(monthStr).split('-').map(Number);
  const pad = (n) => String(n).padStart(2, '0');
  const lastDay = new Date(year, month, 0).getDate();
  return {
    from: `${year}-${pad(month)}-01`,
    to: `${year}-${pad(month)}-${pad(lastDay)}`,
  };
};

// The API decodes JSON-looking strings, so the stored value may arrive as an
// object (MySQL) or a JSON string (local cache / legacy rows).
const parseOpeningBalanceValue = (raw) => {
  const empty = { month: '', igst: 0, cgst: 0, sgst: 0, locked: false };
  if (raw === undefined || raw === null || raw === '') return empty;
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      // Legacy single numeric value — keep it as the CGST component.
      return { ...empty, cgst: parseFloat(raw) || 0 };
    }
  }
  if (obj && typeof obj === 'object') {
    return {
      month: obj.month || '',
      igst: parseFloat(obj.igst) || 0,
      cgst: parseFloat(obj.cgst) || 0,
      sgst: parseFloat(obj.sgst) || 0,
      locked: !!(obj.locked === true || obj.locked === 1 || obj.locked === '1' || obj.locked === 'true'),
    };
  }
  return { ...empty, cgst: parseFloat(obj) || 0 };
};

const openingBaseTotal = (cfg) =>
  (parseFloat(cfg?.igst) || 0) + (parseFloat(cfg?.cgst) || 0) + (parseFloat(cfg?.sgst) || 0);

/** Output GST for one sell invoice — never trust wiped `tax` alone. */
const invoiceOutputGst = (inv) => resolveInvoiceGstBreakdown(inv).tax || 0;

/** Input GST for one purchase invoice. */
const purchaseInputGst = (p) => parseFloat(p?.gst_amount) || 0;

/** List every YYYY-MM from `fromMonth` inclusive to `toMonth` exclusive. */
const monthsBetween = (fromMonth, toMonth) => {
  if (!fromMonth || !toMonth || toMonth <= fromMonth) return [];
  const out = [];
  let [y, m] = fromMonth.split('-').map(Number);
  const [ty, tm] = toMonth.split('-').map(Number);
  while (y < ty || (y === ty && m < tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
};

const Gstledger = () => {
  const [entries, setEntries] = useState([]);
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const dateRange = getMonthDateRange(selectedMonth);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState({
    inputGST: 0,
    outputGST: 0,
    netGST: 0
  });
  const [openingBalances, setOpeningBalances] = useState({
    month: '',
    igst: 0,
    cgst: 0,
    sgst: 0,
    locked: false,
  });
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);
  const [tempOpeningBalances, setTempOpeningBalances] = useState({
    month: '',
    igst: 0,
    cgst: 0,
    sgst: 0,
    locked: false,
  });

  // Carry-forward opening for selected month:
  //   August locked base + Σ (Output − Input) for each prior month after the anchor.
  const [openingBalance, setOpeningBalance] = useState(0);

  useEffect(() => {
    loadGSTEntries();
    loadOpeningBalance();
  }, [selectedMonth]);

  const loadOpeningBalance = async () => {
    try {
      const settings = await dbOperations.getAll('settings') || [];
      const gstSetting = settings.find(s => s.key === 'gst_opening_balance');
      setOpeningBalances(parseOpeningBalanceValue(gstSetting?.value));
    } catch (error) {
      console.error('Error loading opening balance:', error);
      setOpeningBalances({ month: '', igst: 0, cgst: 0, sgst: 0, locked: false });
    }
  };

  const saveOpeningBalance = async () => {
    try {
      if (openingBalances.locked && !window.confirm('August opening balance LOCKED hai. Phir bhi overwrite karna hai?')) {
        return;
      }
      const settings = await dbOperations.getAll('settings') || [];
      const gstSetting = settings.find(s => s.key === 'gst_opening_balance');
      const normalized = {
        month: tempOpeningBalances.month || '',
        igst: parseFloat(tempOpeningBalances.igst) || 0,
        cgst: parseFloat(tempOpeningBalances.cgst) || 0,
        sgst: parseFloat(tempOpeningBalances.sgst) || 0,
        // Once saved from this screen with a month set, treat as locked carry-forward base.
        locked: tempOpeningBalances.locked !== false,
      };
      if (!normalized.month) {
        toast.error('Opening Balance Month select karo');
        return;
      }
      const value = JSON.stringify(normalized);

      if (gstSetting) {
        await dbOperations.update('settings', gstSetting.id, {
          ...gstSetting,
          value,
          description: 'Locked GST opening balance (carry-forward anchor)',
        });
      } else {
        await dbOperations.insert('settings', {
          key: 'gst_opening_balance',
          value,
          description: 'Locked GST opening balance (carry-forward anchor)',
        });
      }

      setOpeningBalances(normalized);
      setIsBalanceModalOpen(false);
      toast.success(
        `Opening GST locked for ${normalized.month} · ₹${openingBaseTotal(normalized).toLocaleString('en-IN')}`
      );
      await loadGSTEntries();
    } catch (error) {
      console.error('Error saving opening balance:', error);
      toast.error(`Failed to save opening balance: ${error?.message || 'unknown error'}`);
    }
  };

  const loadGSTEntries = async () => {
    try {
      setLoading(true);
      
      // Load Data
      const [purchases, invoices, customers, suppliers] = await Promise.all([
        dbOperations.getAll('purchases', { forceRefresh: true }),
        dbOperations.getAll('invoices', { forceRefresh: true }),
        dbOperations.getAll('customers'),
        dbOperations.getAll('suppliers')
      ]);

      // Settings is loaded separately/defensively: a failure here (e.g. missing
      // store) must NOT block the GST entries from rendering.
      let settingsRows = [];
      try {
        settingsRows = (await dbOperations.getAll('settings')) || [];
      } catch (settingsError) {
        console.warn('GST Ledger: failed to load settings, using empty opening balance', settingsError);
      }

      // Create Maps
      const customerMap = {};
      (customers || []).forEach(c => customerMap[c.id] = c);
      
      const supplierMap = {};
      (suppliers || []).forEach(s => supplierMap[s.id] = s);
      
      // Load Purchase Invoices (Input GST)
      const purchaseEntries = (purchases || [])
        .filter(p => {
          if (!p.invoice_date) return false;
          return p.invoice_date >= dateRange.from && p.invoice_date <= dateRange.to;
        })
        .map(p => {
          const taxableAmount = parseFloat(p.subtotal) || 0;
          const totalGST = parseFloat(p.gst_amount) || 0;
          const isIgst = isIgstType(p.gst_type);

          let cgst = 0;
          let sgst = 0;
          let igst = 0;

          if (isIgst) {
            igst = totalGST;
          } else {
            // CGST+SGST split
            cgst = totalGST / 2;
            sgst = totalGST / 2;
          }
          
          return {
            date: p.invoice_date,
            type: 'Purchase',
            partyName: p.supplier_name || 'N/A',
            invoiceNo: p.invoice_no || '-',
            taxableAmount,
            cgst,
            sgst,
            igst,
            totalGST,
            gstType: isIgst ? 'IGST' : 'CGST+SGST',
            gstNumber: supplierMap[p.supplier_id]?.gstin || '-',
            isInput: true
          };
        });

      // Load Sell Invoices (Output GST). Stopped invoices stay out until released.
      const gstInvoices = (invoices || []).filter((inv) => !isInvoiceGstStopped(inv));
      const sellEntries = gstInvoices
        .filter(inv => {
          if (!inv.invoice_date && !inv.date) return false;
          const invDate = inv.invoice_date || inv.date;
          return invDate >= dateRange.from && invDate <= dateRange.to;
        })
        .map(inv => {
          // Recover taxable/tax from items or bill total when MySQL tax columns are 0.
          const breakdown = resolveInvoiceGstBreakdown(inv);
          const isIgst = isIgstType(breakdown.gstType || inv.gst_type);

          return {
            date: inv.invoice_date || inv.date,
            type: 'Sale',
            partyName: inv.party_name || inv.customer_name || 'N/A',
            invoiceNo: inv.invoice_no || inv.invoice_number || inv.vehicle_no || '-',
            taxableAmount: breakdown.taxable,
            cgst: breakdown.cgst,
            sgst: breakdown.sgst,
            igst: breakdown.igst,
            totalGST: breakdown.tax,
            gstType: isIgst ? 'IGST' : 'CGST+SGST',
            gstNumber: customerMap[inv.customer_id]?.gstin || customerMap[inv.customerId]?.gstin || '-',
            isInput: false
          };
        });

      // Combine and sort by date
      const allEntries = [...purchaseEntries, ...sellEntries].sort((a, b) => 
        new Date(b.date) - new Date(a.date)
      );

      setEntries(allEntries);

      // Calculate summary for SELECTED month
      // Net = Output − Input  (payable positive / credit negative)
      const inputGST = purchaseEntries.reduce((sum, e) => sum + (e.totalGST || 0), 0);
      const outputGST = sellEntries.reduce((sum, e) => sum + (e.totalGST || 0), 0);
      const netGST = outputGST - inputGST;

      setSummary({ inputGST, outputGST, netGST });

      // ----- Carry-forward opening balance -----
      // Locked August base + continuous Σ(Output−Input) for each prior month.
      const cfgRow = (settingsRows || []).find(s => s.key === 'gst_opening_balance');
      const cfg = parseOpeningBalanceValue(cfgRow?.value);
      setOpeningBalances(cfg);

      const anchorBase = openingBaseTotal(cfg);
      let effectiveOpening = 0;
      if (cfg.month) {
        if (selectedMonth < cfg.month) {
          effectiveOpening = 0;
        } else if (selectedMonth === cfg.month) {
          // Anchor month itself starts at the locked opening.
          effectiveOpening = anchorBase;
        } else {
          // Closing of previous month = opening + net of every month from anchor..prev
          const priorMonths = monthsBetween(cfg.month, selectedMonth);
          let carried = anchorBase;
          for (const mk of priorMonths) {
            const range = getMonthDateRange(mk);
            const monthOutput = (gstInvoices || []).reduce((sum, inv) => {
              const d = inv.invoice_date || inv.date;
              return d && d >= range.from && d <= range.to ? sum + invoiceOutputGst(inv) : sum;
            }, 0);
            const monthInput = (purchases || []).reduce((sum, p) => {
              return p.invoice_date && p.invoice_date >= range.from && p.invoice_date <= range.to
                ? sum + purchaseInputGst(p)
                : sum;
            }, 0);
            carried += monthOutput - monthInput;
          }
          effectiveOpening = carried;
        }
      } else {
        effectiveOpening = anchorBase;
      }
      setOpeningBalance(effectiveOpening);
    } catch (error) {
      console.error('Error loading GST entries:', error);
      toast.error('Failed to load GST entries');
      setEntries([]);
      setSummary({ inputGST: 0, outputGST: 0, netGST: 0 });
      setOpeningBalance(0);
    } finally {
      setLoading(false);
    }
  };

  const handleExportCSV = () => {
    try {
      if (entries.length === 0) {
        toast.warning('No data to export');
        return;
      }

      const headers = ['Date', 'Type', 'Party Name', 'Invoice No', 'Taxable Amount', 'CGST', 'SGST', 'IGST', 'Total GST', 'GST Number'];
      const rows = entries.map(e => [
        formatDate(e.date),
        e.type || '',
        e.partyName || '',
        e.invoiceNo || '',
        formatCurrency(e.taxableAmount || 0),
        formatCurrency(e.cgst || 0),
        formatCurrency(e.sgst || 0),
        formatCurrency(e.igst || 0),
        formatCurrency(e.totalGST || 0),
        e.gstNumber || '-'
      ]);

      const success = exportToCSV(
        headers,
        rows,
        `GST_Ledger_${dateRange.from}_to_${dateRange.to}.csv`
      );

      if (success) {
        toast.success('GST Ledger exported to CSV');
      } else {
        toast.error('Failed to export CSV');
      }
    } catch (error) {
      console.error('Export error:', error);
      toast.error('Failed to export CSV');
    }
  };

  const handlePrint = () => {
    if (entries.length === 0) {
      toast.warning('No data to print');
      return;
    }
    
    toast.info('Print will open in browser print dialog');
    window.print();
  };

  const handleSavePDF = () => {
    try {
      if (entries.length === 0) {
        toast.warning('No data to save');
        return;
      }

      const closingBalance = openingBalance + summary.netGST;
      
      const tableData = entries.map(e => [
        formatDate(e.date),
        e.type,
        e.partyName,
        e.invoiceNo,
        formatCurrency(e.taxableAmount || 0),
        formatCurrency(e.cgst || 0),
        formatCurrency(e.sgst || 0),
        formatCurrency(e.igst || 0),
        formatCurrency(e.totalGST || 0),
        e.gstNumber || '-'
      ]);

      // Calculate totals for footer
      const totalTaxable = entries.reduce((sum, e) => sum + (e.taxableAmount || 0), 0);
      const totalCGST = entries.reduce((sum, e) => sum + (e.cgst || 0), 0);
      const totalSGST = entries.reduce((sum, e) => sum + (e.sgst || 0), 0);
      const totalIGST = entries.reduce((sum, e) => sum + (e.igst || 0), 0);
      const totalGST = entries.reduce((sum, e) => sum + (e.totalGST || 0), 0);

      const success = exportToPDF({
        title: 'GST Ledger Report',
        subtitle: `Period: ${formatDate(dateRange.from)} to ${formatDate(dateRange.to)}`,
        headerInfo: [], // Removed header info as it's now in summary cards
        summaryCards: [
          { 
            label: 'Opening Balance', 
            value: formatCurrency(openingBalance),
            bgColor: [255, 253, 231], // Yellow-50
            textColor: [234, 179, 8] // Yellow-600
          },
          { 
            label: 'Input GST', 
            value: formatCurrency(summary.inputGST),
            bgColor: [239, 246, 255], // Blue-50
            textColor: [37, 99, 235] // Blue-600
          },
          { 
            label: 'Output GST', 
            value: formatCurrency(summary.outputGST),
            bgColor: [240, 253, 244], // Green-50
            textColor: [22, 163, 74] // Green-600
          },
          { 
            label: 'Net GST', 
            value: formatCurrency(summary.netGST),
            bgColor: [255, 241, 242], // Rose-50
            textColor: [225, 29, 72] // Rose-600
          },
          { 
            label: 'Closing Balance', 
            value: formatCurrency(closingBalance),
            bgColor: [238, 242, 255], // Indigo-50
            textColor: [220, 38, 38] // Red-600 (as per screenshot)
          },
        ],
        tableHeaders: ['Date', 'Type', 'Party Name', 'Invoice No', 'Taxable Amount', 'CGST', 'SGST', 'IGST', 'Total GST', 'GST Number'],
        tableData,
        foot: [
          '', '', '', 'Total:', 
          formatCurrency(totalTaxable), 
          formatCurrency(totalCGST), 
          formatCurrency(totalSGST), 
          formatCurrency(totalIGST), 
          formatCurrency(totalGST), 
          ''
        ],
        filename: `GST_Ledger_${dateRange.from}_to_${dateRange.to}.pdf`,
        orientation: 'l',
        columnStyles: {
          0: { cellWidth: 25 }, // Date
          1: { cellWidth: 20 }, // Type
          2: { cellWidth: 40 }, // Party
          3: { cellWidth: 30 }, // Invoice No
          4: { halign: 'right', cellWidth: 25 }, // Taxable
          5: { halign: 'right', cellWidth: 20 }, // CGST
          6: { halign: 'right', cellWidth: 20 }, // SGST
          7: { halign: 'right', cellWidth: 20 }, // IGST
          8: { halign: 'right', cellWidth: 25 }, // Total GST
          9: { cellWidth: 52 }  // GST Number
        }
      });

      if (success) {
        toast.success('GST Ledger saved as PDF');
      } else {
        toast.error('Failed to generate PDF');
      }
    } catch (error) {
      console.error('PDF error:', error);
      toast.error('Failed to generate PDF');
    }
  };



  const closingBalance = openingBalance + summary.netGST;

  return (
    <div className="p-6">
      <Card>
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-dark-text">
            GST Ledger
          </h2>
          <div className="flex gap-2">
            <Button
              onClick={() => {
                setTempOpeningBalances({
                  ...openingBalances,
                  month: openingBalances.month || selectedMonth,
                  locked: openingBalances.locked !== false,
                });
                setIsBalanceModalOpen(true);
              }}
              variant="outline"
            >
              <Edit2 className="w-4 h-4 mr-2" />
              {openingBalances.locked ? 'Opening (Locked)' : 'Opening Balance'}
            </Button>
            <Button
              onClick={handlePrint}
              variant="outline"
              disabled={entries.length === 0}
            >
              <Printer className="w-4 h-4 mr-2" />
              Print
            </Button>
            <Button
              onClick={handleSavePDF}
              variant="outline"
              disabled={entries.length === 0}
            >
              <FileText className="w-4 h-4 mr-2" />
              Save PDF
            </Button>
            <Button
              onClick={handleExportCSV}
              variant="outline"
              disabled={entries.length === 0}
            >
              <Download className="w-4 h-4 mr-2" />
              Export CSV
            </Button>
            <SendForApprovalButton
              buildPayload={() => ({
                request_type: 'gst_report',
                subject: `GST Report · ${selectedMonth || 'month'}`,
                message: `GST ledger report approval for month ${selectedMonth || '—'}.\nEntries: ${entries.length}`,
                data_json: { month: selectedMonth, entryCount: entries.length },
              })}
            />

          </div>
        </div>

        {/* Month Filter */}
        <div className="grid grid-cols-2 gap-4 mb-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-dark-text-secondary mb-1">
              Select Month
            </label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full p-2 border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text"
            />
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-5 gap-4 mb-6">
          <div className="bg-yellow-50 dark:bg-yellow-900/20 p-4 rounded-lg border border-yellow-200 dark:border-yellow-800">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Opening Balance
              {openingBalances.month ? (
                <span className="ml-1 text-[10px] font-semibold uppercase text-yellow-700 dark:text-yellow-300">
                  {selectedMonth === openingBalances.month
                    ? `(base ${openingBalances.month})`
                    : `(cf from ${openingBalances.month})`}
                </span>
              ) : null}
            </p>
            <p className="text-2xl font-bold text-yellow-600 dark:text-yellow-400">
              ₹{openingBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="text-[11px] text-gray-500 mt-1">
              Closing = Opening + Output − Input
            </p>
          </div>
          <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg border border-blue-200 dark:border-blue-800">
            <p className="text-sm text-gray-600 dark:text-gray-400">Input GST</p>
            <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">
              ₹{summary.inputGST.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
          <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-lg border border-green-200 dark:border-green-800">
            <p className="text-sm text-gray-600 dark:text-gray-400">Output GST</p>
            <p className="text-2xl font-bold text-green-600 dark:text-green-400">
              ₹{summary.outputGST.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
          <div className="bg-purple-50 dark:bg-purple-900/20 p-4 rounded-lg border border-purple-200 dark:border-purple-800">
            <p className="text-sm text-gray-600 dark:text-gray-400">Net GST</p>
            <p className={`text-2xl font-bold ${summary.netGST >= 0 ? 'text-purple-600 dark:text-purple-400' : 'text-red-600 dark:text-red-400'}`}>
              ₹{summary.netGST.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
          <div className="bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-lg border border-indigo-200 dark:border-indigo-800">
            <p className="text-sm text-gray-600 dark:text-gray-400">Closing Balance</p>
            <p className={`text-2xl font-bold ${closingBalance >= 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-red-600 dark:text-red-400'}`}>
              ₹{closingBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
        </div>

        {loading && !entries.length ? (
          <div className="text-center py-4">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-red mx-auto"></div>
            <p className="text-gray-500 dark:text-gray-400 mt-4">Loading GST entries...</p>
          </div>
        ) : entries.length === 0 ? (
          <div className="text-center py-4">
            <p className="text-gray-500 dark:text-gray-400">
              No GST entries found
            </p>
            <p className="text-sm text-gray-400 dark:text-gray-500 mt-2">
              GST entries will appear here from your transactions
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800">
                <tr>
                  <th className="py-1 px-2 text-left font-semibold" style={{ width: '10%' }}>Date</th>
                  <th className="py-1 px-2 text-left font-semibold" style={{ width: '8%' }}>Type</th>
                  <th className="py-1 px-2 text-left font-semibold" style={{ width: '18%' }}>Party Name</th>
                  <th className="py-1 px-2 text-left font-semibold" style={{ width: '10%' }}>Invoice No</th>
                  <th className="py-1 px-2 text-right font-semibold" style={{ width: '10%' }}>Taxable Amount</th>
                  <th className="py-1 px-2 text-right font-semibold" style={{ width: '8%' }}>CGST</th>
                  <th className="py-1 px-2 text-right font-semibold" style={{ width: '8%' }}>SGST</th>
                  <th className="py-1 px-2 text-right font-semibold" style={{ width: '8%' }}>IGST</th>
                  <th className="py-1 px-2 text-right font-semibold" style={{ width: '10%' }}>Total GST</th>
                  <th className="py-1 px-2 text-center font-semibold" style={{ width: '15%' }}>GST Number</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, index) => (
                  <tr key={index} className="border-b dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800">
                    <td className="py-1 px-2">{new Date(entry.date).toLocaleDateString('en-GB')}</td>
                    <td className="py-1 px-2">
                      <span className={`px-2 py-1 rounded text-xs font-medium ${
                        entry.type === 'Purchase' 
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300' 
                          : 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
                      }`}>
                        {entry.type}
                      </span>
                    </td>
                    <td className="py-1 px-2">{entry.partyName}</td>
                    <td className="py-1 px-2">{entry.invoiceNo}</td>
                    <td className="py-1 px-2 text-right">₹{(entry.taxableAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-1 px-2 text-right">₹{(entry.cgst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-1 px-2 text-right">₹{(entry.sgst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-1 px-2 text-right">₹{(entry.igst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-1 px-2 text-right font-semibold">₹{(entry.totalGST || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-1 px-2 text-center">
                      <span className="px-2 py-1 rounded text-xs bg-gray-100 dark:bg-gray-700">
                        {entry.gstNumber || '-'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-gray-100 dark:bg-gray-800 font-bold">
                <tr>
                  <td colSpan="4" className="py-1 px-2 text-right">Total:</td>
                  <td className="py-1 px-2 text-right">
                    ₹{entries.reduce((sum, e) => sum + (e.taxableAmount || 0), 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-1 px-2 text-right">
                    ₹{entries.reduce((sum, e) => sum + (e.cgst || 0), 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-1 px-2 text-right">
                    ₹{entries.reduce((sum, e) => sum + (e.sgst || 0), 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-1 px-2 text-right">
                    ₹{entries.reduce((sum, e) => sum + (e.igst || 0), 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-1 px-2 text-right">
                    ₹{entries.reduce((sum, e) => sum + (e.totalGST || 0), 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>


      {/* Opening Balance Modal */}
      <Modal
        isOpen={isBalanceModalOpen}
        onClose={() => setIsBalanceModalOpen(false)}
        title="Edit Opening GST Balance"
      >
        <div className="space-y-4">
          {openingBalances.locked ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
              Locked base: <strong>{openingBalances.month || '—'}</strong> · ₹
              {openingBaseTotal(openingBalances).toLocaleString('en-IN')} — har next month
              Opening = previous Closing (Output − Input continuous carry-forward).
            </div>
          ) : null}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-dark-text-secondary mb-2">
              Opening Balance Month
            </label>
            <input
              type="month"
              value={tempOpeningBalances.month || ''}
              onChange={(e) => setTempOpeningBalances({ ...tempOpeningBalances, month: e.target.value })}
              disabled={!!openingBalances.locked}
              className="w-full p-2 border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text disabled:opacity-60"
            />
            <p className="text-xs text-gray-500 mt-1">
              Ye opening balance is month se shuru hoga aur har agle month mein carry-forward hoga
              (Opening → +Output −Input → Closing → next Opening).
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-dark-text-secondary mb-2">
                IGST (₹)
              </label>
              <input
                type="number"
                value={tempOpeningBalances.igst}
                onChange={(e) => setTempOpeningBalances({ ...tempOpeningBalances, igst: parseFloat(e.target.value) || 0 })}
                step="0.01"
                disabled={!!openingBalances.locked}
                className="w-full p-2 border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text disabled:opacity-60"
                placeholder="0"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-dark-text-secondary mb-2">
                CGST (₹)
              </label>
              <input
                type="number"
                value={tempOpeningBalances.cgst}
                onChange={(e) => setTempOpeningBalances({ ...tempOpeningBalances, cgst: parseFloat(e.target.value) || 0 })}
                step="0.01"
                disabled={!!openingBalances.locked}
                className="w-full p-2 border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text disabled:opacity-60"
                placeholder="0"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-dark-text-secondary mb-2">
                SGST (₹)
              </label>
              <input
                type="number"
                value={tempOpeningBalances.sgst}
                onChange={(e) => setTempOpeningBalances({ ...tempOpeningBalances, sgst: parseFloat(e.target.value) || 0 })}
                step="0.01"
                disabled={!!openingBalances.locked}
                className="w-full p-2 border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text disabled:opacity-60"
                placeholder="0"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-dark-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={tempOpeningBalances.locked !== false}
              onChange={(e) => setTempOpeningBalances({ ...tempOpeningBalances, locked: e.target.checked })}
              disabled={!!openingBalances.locked}
              className="h-4 w-4 accent-brand-red"
            />
            Lock this opening as permanent carry-forward base
          </label>
          <div className="flex justify-between items-center px-1">
            <span className="text-sm font-medium text-gray-700 dark:text-dark-text-secondary">Total Opening Balance</span>
            <span className="text-base font-bold text-gray-900 dark:text-dark-text">
              ₹{openingBaseTotal(tempOpeningBalances).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            This represents the GST balance at the start of the anchor month.
          </p>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="secondary" onClick={() => setIsBalanceModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={saveOpeningBalance} disabled={!!openingBalances.locked}>
              {openingBalances.locked ? 'Locked' : 'Save & Lock'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Gstledger;
