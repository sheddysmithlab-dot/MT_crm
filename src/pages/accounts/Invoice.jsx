import { useState, useEffect } from 'react';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Modal from '@/components/ui/Modal';
import { toast } from 'sonner';
import { PlusCircle, Edit, Trash2, Eye, Download, Printer, PauseCircle, PlayCircle } from 'lucide-react';
import SendForApprovalButton from '@/components/approvals/SendForApprovalButton';
import { dbOperations } from '@/lib/db';
import { jsPDF } from 'jspdf';
import { html2canvasExport } from '@/utils/printHelpers';
import useCompanyStore from '@/store/companyStore';
import useMultiplierStore from '@/store/multiplierStore';
import { openPrintPreview, PRINT_PRESETS } from '@/utils/printHelpers';
import NewSellInvoiceModal from '@/components/accounts/NewSellInvoiceModal';
import { invoiceTaxableAmount, isInvoiceGstStopped } from '@/utils/invoiceTotals';
import { isInvoiceNumberTaken } from '@/utils/invoiceNumber';
import { broadcastDataChange } from '@/utils/dataSync';

const toDateInput = (value) => {
  if (!value) return '';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
};

const searchText = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const invoicePartyText = (invoice, customersMap) => {
  const customer = customersMap?.[invoice?.customer_id] || customersMap?.[invoice?.customerId];
  return searchText(
    [
      invoice?.party_name,
      invoice?.partyName,
      invoice?.customer_name,
      invoice?.customerName,
      customer?.name,
      customer?.company_name,
      customer?.company,
    ]
      .filter((part) => part != null && String(part).trim())
      .join(' ')
  );
};

const invoiceNumberText = (invoice) =>
  searchText(invoice?.invoice_no || invoice?.invoice_number || invoice?.invoiceNo);

const matchesSearchText = (query, ...parts) => {
  const needle = searchText(query);
  if (!needle) return true;
  return parts.some((part) => part && part.includes(needle));
};

const Invoice = () => {
  const companyDetails = useCompanyStore(state => state.companyDetails);
  const { getCategoryMultiplier, getMultiplierByWorkType } = useMultiplierStore();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [viewingInvoice, setViewingInvoice] = useState(null);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [customerDetails, setCustomerDetails] = useState(null);
  const [customersMap, setCustomersMap] = useState({});
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState(null);
  const [searchFilters, setSearchFilters] = useState({
    invoice_no: '',
    party_name: '',
    date_from: '',
    date_to: '',
  });
  const [stopTarget, setStopTarget] = useState(null);
  const [stopForm, setStopForm] = useState({ reason: '', date: '', invoice_no: '' });
  const [stopSaving, setStopSaving] = useState(false);

  useEffect(() => {
    loadInvoices();
  }, []);

  const loadInvoices = async () => {
    setLoading(true);
    try {
        const [invoicesData, customersData] = await Promise.all([
        dbOperations.getAll('invoices', { forceRefresh: true }),
        dbOperations.getAll('customers', { forceRefresh: true }),
      ]);

      const custMap = {};
      if (customersData) {
        customersData.forEach(c => {
          custMap[c.id] = c;
        });
      }
      setCustomersMap(custMap);

      const sorted = (invoicesData || []).sort((a, b) => new Date(b.created_at || b.date) - new Date(a.created_at || a.date));
      setInvoices(sorted);
    } catch (error) {
      console.error('Error loading invoices:', error);
      toast.error('Failed to load invoices');
    } finally {
      setLoading(false);
    }
  };

  const handleView = async (invoice) => {
    setViewingInvoice(invoice);
    setIsViewModalOpen(true);
    
    // Load customer details if customer_id exists
    if (invoice.customer_id) {
      try {
        const customer = await dbOperations.getById('customers', invoice.customer_id);
        setCustomerDetails(customer);
      } catch (error) {
        console.error('Failed to load customer details:', error);
        setCustomerDetails(null);
      }
    } else {
      setCustomerDetails(null);
    }
  };



  const handlePrint = () => {
    if (!viewingInvoice) {
      toast.error('No invoice selected for printing');
      return;
    }
    
    const success = openPrintPreview({
      elementId: 'invoice-print-view',
      title: `Invoice - ${viewingInvoice.invoice_no || 'N/A'}`,
      ...PRINT_PRESETS.invoice
    });
    
    if (!success) {
      toast.error('Print failed. Please try again.');
    }
  };

  const handleSavePDF = () => {
    if (!viewingInvoice) return;
    
    const input = document.getElementById('invoice-print-view');
    if (!input) {
      toast.error('Invoice view not found');
      return;
    }
    
    html2canvasExport(input, { scale: 2 }).then((canvas) => {
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      
      // Generate filename with party name and vehicle number
      const partyName = (viewingInvoice.party_name || viewingInvoice.customer_name || 'unknown').replace(/[^a-zA-Z0-9]/g, '-');
      const vehicleNo = (viewingInvoice.vehicle_no || 'no-vehicle').replace(/[^a-zA-Z0-9]/g, '-');
      const filename = `invoice-${partyName}-${vehicleNo}.pdf`;
      
      pdf.save(filename);
      toast.success('PDF saved successfully');
    });
  };

  const handleDelete = async (id) => {
    if (!confirm('Are you sure you want to delete this invoice?')) return;

    try {
      // Get invoice details before deleting
      const invoice = await dbOperations.getById('invoices', id);
      
      // Delete the invoice
      await dbOperations.delete('invoices', id);
      
      // Delete related customer ledger entries
      if (invoice && invoice.customer_id) {
        try {
          const allLedgerEntries = await dbOperations.getAll('customer_ledger_entries');
          
          // Find and delete ledger entries for this invoice
          const ledgerEntriesToDelete = allLedgerEntries.filter(entry => 
            entry.customer_id === invoice.customer_id &&
            (entry.reference_id === id || 
             (invoice.invoice_no && entry.invoice_no === invoice.invoice_no) ||
             (invoice.vehicle_no && entry.vehicle_no === invoice.vehicle_no && invoice.challan_no && entry.challan_no === invoice.challan_no))
          );
          
          console.log('Deleting customer ledger entries for invoice:', ledgerEntriesToDelete.length);
          
          for (const entry of ledgerEntriesToDelete) {
            await dbOperations.delete('customer_ledger_entries', entry.id);
            broadcastDataChange('customer_ledger_entries', 'delete', { id: entry.id, customer_id: entry.customer_id });
          }
          
          // Save ledger to backend
          if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
            const updatedLedger = await dbOperations.getAll('customer_ledger_entries');
            await window.electron.fs.writeFile(
              'C:/malwa-crm/Data_base/customer/Ledger.json',
              JSON.stringify(updatedLedger, null, 2)
            );
            console.log('✅ Customer ledger entries deleted and saved to backend');
          }
        } catch (ledgerError) {
          console.error('Failed to delete customer ledger entries:', ledgerError);
        }
      }
      
      toast.success('Invoice deleted successfully');
      loadInvoices();
    } catch (error) {
      console.error('Error deleting invoice:', error);
      toast.error('Failed to delete invoice');
    }
  };

  const handleEdit = (invoice) => {
    if (!invoice?.id) return;
    setIsViewModalOpen(false);
    setEditingInvoice(invoice);
  };

  const openStopDialog = (invoice) => {
    if (!invoice?.id) return;
    setStopTarget(invoice);
    setStopForm({
      reason: '',
      date: toDateInput(invoice.invoice_date || invoice.date),
      invoice_no: invoice.invoice_no || invoice.invoice_number || '',
    });
  };

  const syncInvoiceIdentity = async (invoice, invoiceNo, date) => {
    const oldNo = String(invoice.invoice_no || invoice.invoice_number || '').trim();
    const oldDate = toDateInput(invoice.invoice_date || invoice.date);
    if (oldNo === invoiceNo && oldDate === date) return;
    try {
      const entries = await dbOperations.getAll('customer_ledger_entries');
      for (const entry of entries || []) {
        const linked =
          entry.reference_id === invoice.id ||
          (oldNo &&
            entry.invoice_no === oldNo &&
            entry.reference_type === 'invoice' &&
            (!invoice.customer_id || entry.customer_id === invoice.customer_id));
        if (!linked) continue;
        await dbOperations.update('customer_ledger_entries', entry.id, {
          invoice_no: invoiceNo,
          entry_date: date,
        });
      }
      if (invoice.customer_id) {
        broadcastDataChange('customer_ledger_entries', 'update', { customer_id: invoice.customer_id });
      }
    } catch (error) {
      console.error('Ledger date/number update failed:', error);
    }
    try {
      const challans = await dbOperations.getAll('sell_challans');
      for (const challan of (challans || []).filter((row) => row.invoice_id === invoice.id)) {
        await dbOperations.update('sell_challans', challan.id, { invoice_no: invoiceNo, date });
        broadcastDataChange('sell_challans', 'update', { id: challan.id });
      }
    } catch (error) {
      console.error('Sell challan date/number update failed:', error);
    }
  };

  const handleStopConfirm = async () => {
    const invoice = stopTarget;
    if (!invoice?.id) return;
    const reason = stopForm.reason.trim();
    const invoiceNo = stopForm.invoice_no.trim();
    const date = stopForm.date;
    if (!reason) {
      toast.error('Reason likho');
      return;
    }
    if (!invoiceNo) {
      toast.error('Invoice number likho');
      return;
    }
    if (!date) {
      toast.error('Invoice date choose karo');
      return;
    }
    const stopping = !isInvoiceGstStopped(invoice);
    const oldNo = String(invoice.invoice_no || invoice.invoice_number || '').trim();
    if (invoiceNo.toLowerCase() !== oldNo.toLowerCase()) {
      const latest = await dbOperations.getAll('invoices').catch(() => invoices);
      if (isInvoiceNumberTaken((latest || []).filter((row) => row.id !== invoice.id), invoiceNo)) {
        toast.error(`Invoice No ${invoiceNo} pehle se maujood hai`);
        return;
      }
    }
    setStopSaving(true);
    try {
      const now = new Date().toISOString();
      await dbOperations.update('invoices', invoice.id, {
        invoice_no: invoiceNo,
        invoice_number: invoiceNo,
        date,
        invoice_date: date,
        gst_stopped: stopping,
        ...(stopping
          ? { gst_stop_reason: reason, gst_stopped_at: now }
          : { gst_release_reason: reason, gst_released_at: now }),
      });
      await syncInvoiceIdentity(invoice, invoiceNo, date);
      broadcastDataChange('invoices', 'update', { id: invoice.id });
      toast.success(stopping ? 'Invoice stop ho gayi. GST Ledger se hide hai.' : 'Invoice release ho gayi. GST Ledger me wapas aa gayi.');
      setStopTarget(null);
      loadInvoices();
    } catch (error) {
      console.error('Invoice stop/release failed:', error);
      toast.error(error?.message || 'Save nahi hua');
    } finally {
      setStopSaving(false);
    }
  };

  const handleSearchChange = (e) => {
    const { name, value } = e.target;
    setSearchFilters({ ...searchFilters, [name]: value });
  };

  const handleSearch = () => {
    // Filtering is done in filteredInvoices
  };

  const handleReset = () => {
    setSearchFilters({
      invoice_no: '',
      party_name: '',
      date_from: '',
      date_to: '',
    });
  };

  const filteredInvoices = invoices.filter((invoice) => {
    const party = invoicePartyText(invoice, customersMap);
    const number = invoiceNumberText(invoice);
    if (!matchesSearchText(searchFilters.invoice_no, number, party)) return false;
    if (!matchesSearchText(searchFilters.party_name, party, number)) return false;
    const day = toDateInput(invoice.invoice_date || invoice.date);
    if (searchFilters.date_from && (!day || day < searchFilters.date_from)) return false;
    if (searchFilters.date_to && (!day || day > searchFilters.date_to)) return false;
    return true;
  });

  const hasSearch = Boolean(
    searchFilters.invoice_no || searchFilters.party_name || searchFilters.date_from || searchFilters.date_to
  );

  return (
    <div className="p-6">
      <Card>
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-dark-text">
            Sell Invoices
          </h2>
          <Button onClick={() => setIsCreateOpen(true)} size="sm">
            <PlusCircle className="h-4 w-4 mr-2" />
            New Invoice
          </Button>
        </div>

        {/* Search Filters */}
        <div className="mb-6 p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
          <div className="grid grid-cols-4 gap-4">
            <div>
              <input
                type="text"
                name="invoice_no"
                value={searchFilters.invoice_no}
                onChange={handleSearchChange}
                placeholder="Search by invoice no"
                autoComplete="off"
                className="w-full p-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text focus:ring-2 focus:ring-brand-red"
              />
            </div>
            <div>
              <input
                type="text"
                name="party_name"
                value={searchFilters.party_name}
                onChange={handleSearchChange}
                placeholder="Search by party name"
                autoComplete="off"
                className="w-full p-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text focus:ring-2 focus:ring-brand-red"
              />
            </div>
            <div>
              <input
                type="date"
                name="date_from"
                value={searchFilters.date_from}
                onChange={handleSearchChange}
                placeholder="dd-mm-yyyy"
                className="w-full p-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text focus:ring-2 focus:ring-brand-red"
              />
            </div>
            <div>
              <input
                type="date"
                name="date_to"
                value={searchFilters.date_to}
                onChange={handleSearchChange}
                placeholder="dd-mm-yyyy"
                className="w-full p-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text focus:ring-2 focus:ring-brand-red"
              />
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <Button onClick={handleSearch} variant="primary" size="sm">
              Search
            </Button>
            <Button onClick={handleReset} variant="outline" size="sm">
              Reset
            </Button>
          </div>
        </div>

        {/* Invoice Reports Table */}
        {loading && !invoices.length ? (
          <div className="text-center py-4">
            <p className="text-gray-500 dark:text-gray-400">Loading...</p>
          </div>
        ) : filteredInvoices.length === 0 ? (
          <div className="text-center py-4">
            <p className="text-gray-500 dark:text-gray-400">
              {invoices.length === 0 ? 'No sell invoices found' : 'No matching sell invoices'}
            </p>
            <p className="text-sm text-gray-400 dark:text-gray-500 mt-2">
              {hasSearch && invoices.length > 0
                ? 'No invoice matches this invoice number, party name, or date'
                : 'Create invoices with "New Invoice" or from Jobs > Invoice section'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-gray-200 dark:border-gray-700">
              <thead className="bg-gray-100 dark:bg-gray-800 text-left">
                <tr>
                  <th className="py-1 px-2 border-b dark:border-gray-700">Status</th>
                  <th className="py-1 px-2 border-b dark:border-gray-700">Invoice No</th>
                  <th className="py-1 px-2 border-b dark:border-gray-700">Party Name</th>
                  <th className="py-1 px-2 border-b dark:border-gray-700">GST Number</th>
                  <th className="py-1 px-2 border-b dark:border-gray-700">Date</th>
                  <th className="py-1 px-2 border-b dark:border-gray-700">Branch</th>
                  <th className="py-1 px-2 border-b dark:border-gray-700">Stop Reason</th>
                  <th className="py-1 px-2 border-b dark:border-gray-700 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((invoice) => {
                  const stopped = isInvoiceGstStopped(invoice);
                  const statusLabel = stopped ? 'Stopped' : invoice.status === 'paid' ? 'Paid' : 'Pending';
                  return (
                  <tr
                    key={invoice.id}
                    className={`border-b dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors ${
                      stopped ? 'bg-red-50/70 dark:bg-red-950/20' : ''
                    }`}
                  >
                    <td className="py-1 px-2">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-3 h-3 rounded-full ${
                            stopped ? 'bg-red-500' : invoice.status === 'paid' ? 'bg-green-500' : 'bg-yellow-400'
                          }`}
                          title={statusLabel}
                        />
                        <span className="text-xs text-gray-600 dark:text-gray-400">
                          {statusLabel}
                        </span>
                      </div>
                    </td>
                    <td className="py-1 px-2 font-medium text-gray-900 dark:text-white">
                      {invoice.invoice_no || invoice.invoice_number || '-'}
                    </td>
                    <td className="py-1 px-2 text-gray-700 dark:text-gray-300">
                      {invoice.party_name || invoice.customer_name || 'N/A'}
                    </td>
                    <td className="py-1 px-2 text-gray-700 dark:text-gray-300">
                      {customersMap[invoice.customer_id]?.gstin || invoice.gst_number || '-'}
                    </td>
                    <td className="py-1 px-2 text-gray-700 dark:text-gray-300">
                      {invoice.date ? new Date(invoice.date).toLocaleDateString('en-GB') : '-'}
                    </td>
                    <td className="py-1 px-2 text-gray-700 dark:text-gray-300">
                      {invoice.branch || '-'}
                    </td>
                    <td className="py-1 px-2 text-gray-700 dark:text-gray-300 max-w-[180px] truncate" title={stopped ? invoice.gst_stop_reason || '' : ''}>
                      {stopped ? (invoice.gst_stop_reason || '—') : '—'}
                    </td>
                    <td className="py-1 px-2">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openStopDialog(invoice)}
                          className={stopped ? 'text-green-600 hover:text-green-700' : 'text-orange-600 hover:text-orange-700'}
                          title={stopped ? 'Release invoice' : 'Stop invoice'}
                        >
                          {stopped ? <PlayCircle className="h-4 w-4" /> : <PauseCircle className="h-4 w-4" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleView(invoice)}
                          title="View"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleEdit(invoice)}
                          className="text-blue-600 hover:text-blue-700 dark:text-blue-400"
                          title="Edit"
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(invoice.id)}
                          className="text-red-600 hover:text-red-700 dark:text-red-400"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* View Modal */}
      <Modal
        isOpen={isViewModalOpen}
        onClose={() => setIsViewModalOpen(false)}
        title="View Invoice"
        size="xl"
      >
        {viewingInvoice && (
          <div className="space-y-4">
            {/* Header with Actions */}
            <div className="flex justify-end gap-2 pb-4 border-b dark:border-gray-700">
              <Button variant="outline" size="sm" onClick={() => handleEdit(viewingInvoice)}>
                <Edit className="h-4 w-4 mr-1" />
                Edit
              </Button>

              <Button variant="outline" size="sm" onClick={handlePrint}>
                <Printer className="h-4 w-4 mr-1" />
                Print
              </Button>

              <Button variant="outline" size="sm" onClick={handleSavePDF}>
                <Download className="h-4 w-4 mr-1" />
                Save PDF
              </Button>
              <SendForApprovalButton
                size="sm"
                buildPayload={() => ({
                  request_type: 'invoice_making',
                  vehicle_no: viewingInvoice?.vehicle_no || viewingInvoice?.vehicleNo,
                  party_name: viewingInvoice?.party_name || viewingInvoice?.customer_name,
                  amount: viewingInvoice?.grand_total || viewingInvoice?.total || viewingInvoice?.amount,
                  reference_type: 'invoices',
                  reference_id: viewingInvoice?.id || null,
                  message: `Accounts invoice approval.\nInvoice: ${viewingInvoice?.invoice_no || '—'}\nParty: ${viewingInvoice?.party_name || viewingInvoice?.customer_name || '—'}`,
                })}
              />
            </div>

            {/* Invoice Print View */}
            <div id="invoice-print-view" className="bg-white text-black p-6">
              {/* Header Section */}
              <div className="mb-6">
                <div className="bg-red-600 text-white text-center py-1 -mx-6 mb-4">
                  <h1 className="text-2xl font-bold tracking-wider">Tax Invoice</h1>
                </div>
                
                <div className="flex items-center justify-between mb-4">
                  <div className="flex-1">
                    <h2 className="text-3xl font-bold text-red-600 mb-2">{companyDetails.name || "Malwa Trolley"}</h2>
                    <p className="text-gray-600 italic mb-1">{`${companyDetails.address || ''}, ${companyDetails.city || ''}`.replace(/^, /, '').replace(/, $/, '') || "09, Nemawar Road, Udyog nagar, Palda, Indore"}</p>
                    <a href={`http://${companyDetails.website || "www.malwatrolley.com"}`} className="text-blue-600 underline">{companyDetails.website || "www.malwatrolley.com"}</a>
                    <p className="text-gray-700 mt-1">Contact :- {companyDetails.phone || "+91 822 4000 822"}</p>
                    <p className="text-gray-700">GSTIN : {companyDetails.gstin || "23CLKPM9473J1ZI"}</p>
                  </div>
                  
                  <div className="flex-shrink-0 ml-4">
                    <img 
                      src={companyDetails.logo || "/malwa_logo.png"} 
                      alt="Company Logo" 
                      className="h-32 w-32 object-contain"
                      onError={(e) => {
                        e.target.style.display = 'none';
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Customer Details */}
              <div className="grid grid-cols-2 gap-4 mb-4 text-base">
                <div className="border border-black p-3">
                  <h5 className="font-bold mb-2">BILL TO:</h5>
                  <div><strong>Name:</strong> {customerDetails?.name || viewingInvoice.customer_name || viewingInvoice.party_name || 'N/A'}</div>
                  <div><strong>Contact:</strong> {customerDetails?.phone || viewingInvoice.contact || viewingInvoice.contact_no || 'N/A'}</div>
                  <div><strong>Address:</strong> {customerDetails?.address || viewingInvoice.address || 'N/A'}</div>
                  <div><strong>GST No:</strong> {customerDetails?.gstin || viewingInvoice.gst_number || 'N/A'}</div>
                </div>
                <div className="border border-black p-3">
                  <div><strong>Invoice No:</strong> {viewingInvoice.invoice_no || 'N/A'}</div>
                  <div><strong>Invoice Date:</strong> {viewingInvoice.date ? new Date(viewingInvoice.date).toLocaleDateString('en-GB') : 'N/A'}</div>
                  <div><strong>Vehicle No:</strong> {viewingInvoice.vehicle_no || 'N/A'}</div>
                  <div><strong>Payment Type:</strong> {viewingInvoice.payment_type || 'N/A'}</div>
                </div>
              </div>

              {/* Items Section */}
              <h4 className="font-semibold mb-2">ITEMS</h4>
              <table className="w-full text-base border border-black border-collapse">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="p-2 border border-black" style={{width: '5%'}}>S.No</th>
                    <th className="p-2 border border-black" style={{width: '55%'}}>Work</th>
                    <th className="p-2 border border-black" style={{width: '15%'}}>Cost (₹)</th>
                    <th className="p-2 border border-black" style={{width: '10%'}}>Qty.</th>
                    <th className="p-2 border border-black" style={{width: '15%'}}>Total (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {viewingInvoice.items && viewingInvoice.items.length > 0 ? (
                    viewingInvoice.items.map((item, idx) => {
                      const itemName = item.item || item.item_name || item.name || item.productName || 'N/A';
                      const cost = item.cost || item.rate || 0;
                      const quantity = item.quantity || item.qty || 1;
                      const total = item.total || (cost * quantity) || 0;
                      
                      return (
                        <tr key={idx}>
                          <td className="p-2 border border-black text-center">{idx + 1}</td>
                          <td className="p-2 border border-black">
                            {item.category && <span className="font-semibold">{item.category}: </span>}
                            {itemName}
                            {item.condition && <span className="text-sm italic"> ({item.condition})</span>}
                          </td>
                          <td className="p-2 border border-black text-right">{cost.toFixed(2)}</td>
                          <td className="p-2 border border-black text-center">{quantity}</td>
                          <td className="p-2 border border-black text-right">{total.toFixed(2)}</td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="5" className="py-1 px-2 text-center border border-black">No items available</td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Totals Section */}
              <div className="mt-4 grid grid-cols-2 gap-4">
                {/* Left side - Amount in Words and Account Details */}
                <div className="text-base">
                  <div className="font-semibold mb-2">Amount in Words:</div>
                  <div className="italic mb-4">{numberToWords(Math.round(viewingInvoice.total || 0))}</div>
                  
                  {/* Account Details */}
                  <div className="mt-4 pt-4 border-t">
                    <div className="font-semibold mb-2">Account Details:</div>
                    <div><strong>{companyDetails.name || "MALWA TROLLEY"}</strong></div>
                    <div>ACC. NO.: 917020005504917</div>
                    <div>IFSC: UTIB0002512</div>
                    <div>AXIS BANK PALDA INDORE</div>
                  </div>
                </div>
                
                {/* Right side - Totals and Signature */}
                <div>
                  <div className="text-sm">
                    <div className="flex justify-between border-b border-black py-1">
                      <span>Subtotal:</span>
                      <span>₹{(viewingInvoice.subtotal || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between border-b border-black py-1">
                      <span>Discount:</span>
                      <span>₹{(viewingInvoice.discount || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between border-b border-black py-1 font-semibold">
                      <span>Taxable Amount:</span>
                      <span>₹{invoiceTaxableAmount(viewingInvoice).toFixed(2)}</span>
                    </div>
                    {viewingInvoice.gst_type === "IGST" ? (
                      <div className="flex justify-between border-b border-black py-1">
                        <span>IGST (18%):</span>
                        <span>₹{(viewingInvoice.igst || viewingInvoice.tax || 0).toFixed(2)}</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between border-b border-black py-1">
                          <span>CGST (9%):</span>
                          <span>₹{(viewingInvoice.cgst || (viewingInvoice.tax || 0) / 2).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between border-b border-black py-1">
                          <span>SGST (9%):</span>
                          <span>₹{(viewingInvoice.sgst || (viewingInvoice.tax || 0) / 2).toFixed(2)}</span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between border-b border-black py-1">
                      <span>Round Off:</span>
                      <span>₹{(viewingInvoice.round_off || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-lg py-2 border-t-2 border-black">
                      <span>Grand Total:</span>
                      <span>₹{(viewingInvoice.total || 0).toFixed(2)}</span>
                    </div>
                  </div>
                  
                  {/* Authorized Signature */}
                  <div className="mt-8 text-right">
                    <div className="inline-block border-t border-black pt-2 px-8">
                      <div className="font-semibold">Authorized Signature</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer Image */}
              <div className="mt-6">
                <img 
                  src="/Invoice_footer.png" 
                  alt="Invoice Footer" 
                  className="w-full"
                  style={{ objectFit: 'cover', width: '100%' }}
                  onError={(e) => {
                    e.target.style.display = 'none';
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(stopTarget)}
        onClose={() => { if (!stopSaving) setStopTarget(null); }}
        title={stopTarget && isInvoiceGstStopped(stopTarget) ? 'Release Invoice' : 'Stop Invoice'}
        size="md"
      >
        {stopTarget && (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              handleStopConfirm();
            }}
          >
            <p className="text-sm text-gray-600 dark:text-gray-300">
              {isInvoiceGstStopped(stopTarget)
                ? 'Release ke baad ye invoice GST Ledger me wapas dikhegi.'
                : 'Stop ke baad ye invoice GST Ledger se hide ho jayegi. Payment half aaye ya na aaye, tab yahan stop karo.'}
            </p>
            <div>
              <label className="block text-sm font-medium mb-1">Reason</label>
              <textarea
                value={stopForm.reason}
                onChange={(event) => setStopForm({ ...stopForm, reason: event.target.value })}
                rows={3}
                required
                placeholder="Payment half aayegi / payment nahi aayegi"
                className="w-full p-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text focus:ring-2 focus:ring-brand-red"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Invoice Date</label>
              <input
                type="date"
                value={stopForm.date}
                onChange={(event) => setStopForm({ ...stopForm, date: event.target.value })}
                required
                className="w-full p-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text focus:ring-2 focus:ring-brand-red"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Invoice Number</label>
              <input
                type="text"
                value={stopForm.invoice_no}
                onChange={(event) => setStopForm({ ...stopForm, invoice_no: event.target.value })}
                required
                className="w-full p-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text focus:ring-2 focus:ring-brand-red"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setStopTarget(null)} disabled={stopSaving}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={stopSaving}>
                {stopSaving ? 'Saving...' : isInvoiceGstStopped(stopTarget) ? 'Release' : 'Stop'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <NewSellInvoiceModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSaved={() => loadInvoices()}
      />
      <NewSellInvoiceModal
        isOpen={Boolean(editingInvoice)}
        invoice={editingInvoice}
        onClose={() => setEditingInvoice(null)}
        onSaved={() => loadInvoices()}
      />
    </div>
  );
};

// Convert number to words for Indian currency
const numberToWords = (num) => {
  if (num === 0) return 'Zero Rupees Only';
  
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  
  const convertLessThanThousand = (n) => {
    if (n === 0) return '';
    if (n < 10) return ones[n];
    if (n < 20) return teens[n - 10];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + ones[n % 10] : '');
    return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' ' + convertLessThanThousand(n % 100) : '');
  };
  
  if (num < 1000) return convertLessThanThousand(num) + ' Rupees Only';
  if (num < 100000) {
    const thousands = Math.floor(num / 1000);
    const remainder = num % 1000;
    return convertLessThanThousand(thousands) + ' Thousand' + 
           (remainder !== 0 ? ' ' + convertLessThanThousand(remainder) : '') + ' Rupees Only';
  }
  if (num < 10000000) {
    const lakhs = Math.floor(num / 100000);
    const remainder = num % 100000;
    const thousands = Math.floor(remainder / 1000);
    const hundreds = remainder % 1000;
    let result = convertLessThanThousand(lakhs) + ' Lakh';
    if (thousands !== 0) result += ' ' + convertLessThanThousand(thousands) + ' Thousand';
    if (hundreds !== 0) result += ' ' + convertLessThanThousand(hundreds);
    return result + ' Rupees Only';
  }
  
  const crores = Math.floor(num / 10000000);
  let remainder = num % 10000000;
  let result = convertLessThanThousand(crores) + ' Crore';
  if (remainder >= 100000) {
    const lakhs = Math.floor(remainder / 100000);
    result += ' ' + convertLessThanThousand(lakhs) + ' Lakh';
    remainder = remainder % 100000;
  }
  if (remainder >= 1000) {
    const thousands = Math.floor(remainder / 1000);
    result += ' ' + convertLessThanThousand(thousands) + ' Thousand';
    remainder = remainder % 1000;
  }
  if (remainder > 0) result += ' ' + convertLessThanThousand(remainder);
  return result + ' Rupees Only';
};

export default Invoice;
