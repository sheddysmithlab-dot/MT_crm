import { useState, useEffect } from "react";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import { Save, Printer, RefreshCw } from "lucide-react";
import SendForApprovalButton from "@/components/approvals/SendForApprovalButton";
import { jsPDF } from "jspdf";
import { html2canvasExport } from "@/utils/printHelpers";
import JobSearchBar from "@/components/jobs/JobSearchBar";
import { openPrintPreview, PRINT_PRESETS } from '@/utils/printHelpers';
import JobReportList from "@/components/jobs/JobReportList";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { dbOperations } from "@/lib/db";
import { createLedgerEntry } from "@/utils/dataFlow";
import { toast } from "sonner";
import useMultiplierStore from "@/store/multiplierStore";
import { broadcastDataChange, DATA_SYNC_EVENT } from "@/utils/dataSync";
import useCompanyStore from "@/store/companyStore";
import { saveRateListMemory } from "@/utils/rateListMemory";
import { generateNextInvoiceNumber, insertInvoiceWithUniqueNumber } from "@/utils/invoiceNumber";
import { computeInvoiceTotals } from "@/utils/invoiceTotals";
import { ledgerCredit, ledgerDebit, textHasInvoiceNo } from "@/utils/invoiceLedgerSync";
import FitZoomPane from "@/components/FitZoomPane";
import { uploadJobPdf } from "@/api/estimatePdfs";
import { toItemsArray } from "@/utils/jsonField";
import { mergePreferNonEmpty } from "@/utils/apiDbBridge";
import {
  blobToBase64,
  invoiceWhatsAppText,
  sendWhatsAppText,
  toWaPhone,
} from "@/utils/whatsapp";
import { ensureJobUid, getJobUid, withJobUid } from "@/utils/jobUid";
import DevJobUidChip from "@/components/DevJobUidChip";

// Cash Receipt Modal Component
const CashReceiptModal = ({ isOpen, onClose, onSubmit, customerName, maxAmount }) => {
  const [formData, setFormData] = useState({
    name: customerName || "",
    purpose: "Payment for Invoice",
    paymentType: "Cash",
    amount: "",
    status: "Received",
    date: new Date().toISOString().split('T')[0],
  });

  useEffect(() => {
    if (customerName) {
      setFormData(prev => ({ ...prev, name: customerName }));
    }
  }, [customerName]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    // Validate customer name
    if (!formData.name || formData.name.trim() === '') {
      toast.error("Customer name is required");
      return;
    }
    
    // Validate amount
    if (!formData.amount || formData.amount.trim() === '') {
      toast.error("Please enter an amount");
      return;
    }
    
    const amount = parseFloat(formData.amount);
    if (isNaN(amount) || amount === 0) {
      toast.error("Please enter a valid amount (cannot be 0)");
      return;
    }
    
    // Validate maximum amount
    if (maxAmount !== undefined && amount > maxAmount) {
      toast.error(`Amount cannot exceed balance due: ₹${maxAmount.toFixed(2)}`);
      return;
    }
    
    // Validate date
    if (!formData.date) {
      toast.error("Please select a date");
      return;
    }
    
    // Call onSubmit and wait for it to complete
    const success = await onSubmit(formData);
    
    // Only reset form if submission was successful
    if (success !== false) {
      setFormData({
        name: customerName || "",
        purpose: "Payment for Invoice",
        paymentType: "Cash",
        amount: "",
        status: "Received",
        date: new Date().toISOString().split('T')[0],
      });
    }
  };

  const resetForm = () => {
    setFormData({
      name: customerName || "",
      purpose: "Payment for Invoice",
      paymentType: "Cash",
      amount: "",
      status: "Received",
      date: new Date().toISOString().split('T')[0],
    });
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Cash Receipt">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1 dark:text-gray-300">Customer Name *</label>
          <input
            type="text"
            value={formData.name}
            readOnly
            className="w-full p-2 border rounded bg-gray-100 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-300"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1 dark:text-gray-300">Purpose</label>
          <input
            type="text"
            value={formData.purpose}
            onChange={(e) => setFormData({ ...formData, purpose: e.target.value })}
            className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Payment Type</label>
            <select
              value={formData.paymentType}
              onChange={(e) => setFormData({ ...formData, paymentType: e.target.value })}
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            >
              <option value="Cash">Cash</option>
              <option value="Online">Online</option>
              <option value="Cheque">Cheque</option>
              <option value="UPI">UPI</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Amount (₹) *</label>
            <input
              type="number"
              value={formData.amount}
              onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              placeholder="Enter amount"
              step="0.01"
              min="0"
              required
            />
            {maxAmount !== undefined && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Max: ₹{maxAmount.toFixed(2)}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1 dark:text-gray-300">Date</label>
          <input
            type="date"
            value={formData.date}
            onChange={(e) => setFormData({ ...formData, date: e.target.value })}
            className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
          />
        </div>

        <div className="flex justify-end gap-2 pt-4 border-t dark:border-gray-600">
          <Button type="button" variant="secondary" onClick={() => { resetForm(); onClose(); }}>
            Cancel
          </Button>
          <Button type="submit">
            Submit Receipt
          </Button>
        </div>
      </form>
    </Modal>
  );
};

const InvoiceStep = ({ job, onUpdate }) => {
  const [invoiceData, setInvoiceData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showCashReceipt, setShowCashReceipt] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const { multipliers } = useMultiplierStore();
  const { companyDetails } = useCompanyStore();

  useEffect(() => {
    if (job) {
      setInvoiceData(job);
    }
  }, [job]);

  const handlePrint = () => {
    if (!invoiceData) {
      toast.error('No invoice data available');
      return;
    }
    
    const success = openPrintPreview({
      elementId: 'invoice-body',
      title: `Invoice - ${jobCtx.vehicleNo || 'N/A'}`,
      ...PRINT_PRESETS.invoice
    });
    
    if (!success) {
      toast.error('Print failed. Please try again.');
    }
  };

  const buildInvoicePdf = async () => {
    const input = document.getElementById("invoice-body");
    if (!input) {
      toast.error('Invoice not found. Please try again.');
      return null;
    }

    const clone = input.cloneNode(true);
    clone.style.position = 'fixed';
    clone.style.top = '-9999px';
    clone.style.left = '-9999px';
    clone.style.width = '794px';
    clone.style.background = '#fff';
    clone.style.padding = '0';
    clone.style.margin = '0';
    clone.style.overflow = 'visible';
    clone.style.fontFamily = "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";
    clone.style.fontSize = '13px';
    clone.style.color = '#000';
    clone.querySelectorAll('*').forEach((el) => {
      const cs = window.getComputedStyle(el);
      const ml = parseFloat(cs.marginLeft) || 0;
      const mr = parseFloat(cs.marginRight) || 0;
      if (ml < 0 || mr < 0) {
        el.style.marginLeft = '0';
        el.style.marginRight = '0';
        el.style.width = '100%';
      }
      if (cs.overflow === 'auto' || cs.overflow === 'hidden') {
        el.style.overflow = 'visible';
      }
    });
    clone.querySelectorAll('input').forEach((el) => {
      el.style.border = 'none';
      el.style.outline = 'none';
      el.style.background = 'transparent';
      el.style.width = 'auto';
    });
    clone.querySelectorAll('button, .no-print').forEach((el) => {
      el.style.display = 'none';
    });
    document.body.appendChild(clone);
    await new Promise((r) => setTimeout(r, 300));

    const cloneHeight = clone.scrollHeight + 80;
    const canvas = await html2canvasExport(clone, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
      width: 794,
      height: cloneHeight,
      windowWidth: 794,
      windowHeight: cloneHeight,
      scrollY: 0,
      scrollX: 0,
    });
    document.body.removeChild(clone);

    const imgData = canvas.toDataURL("image/jpeg", 0.98);
    const pdf = new jsPDF("p", "mm", "a4");
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 10;
    const imgWidth = pageWidth - 2 * margin;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;
    let heightLeft = imgHeight;
    let position = margin;
    pdf.addImage(imgData, "JPEG", margin, position, imgWidth, imgHeight, undefined, 'SLOW');
    heightLeft -= (pageHeight - 2 * margin);
    while (heightLeft > 0) {
      position = -(imgHeight - heightLeft) + margin;
      pdf.addPage();
      pdf.addImage(imgData, "JPEG", margin, position, imgWidth, imgHeight, undefined, 'SLOW');
      heightLeft -= (pageHeight - 2 * margin);
    }

    const filename = jobCtx.vehicleNo ? `${jobCtx.vehicleNo}_invoice.pdf` : "invoice.pdf";
    return { pdf, filename };
  };

  const handleSavePDF = async () => {
    try {
      const built = await buildInvoicePdf();
      if (!built) return;
      built.pdf.save(built.filename);
      toast.success('Invoice PDF saved successfully');
    } catch (error) {
      console.error('PDF generation error:', error);
      toast.error('Failed to save Invoice PDF. Please try again.');
    }
  };

  const getInvoicePhone = () =>
    selectedCustomerDetails?.phone || jobCtx.contactNo || jobCtx.phone || '';

  const handleSendWhatsApp = async () => {
    const phone = getInvoicePhone();
    if (!toWaPhone(phone)) {
      toast.error('Customer mobile number missing');
      return;
    }
    try {
      const built = await buildInvoicePdf();
      if (!built) return;
      const { pdf, filename } = built;
      const blob = pdf.output('blob');
      const base64 = await blobToBase64(blob);
      const workItems = [...(jobSheetEstimate || []), ...(extraWork || [])];

      toast.message('PDF server pe save ho rahi hai...');
      const uploaded = await uploadJobPdf({
        filename,
        base64,
        docType: 'invoice',
        vehicleNo: jobCtx.vehicleNo,
        partyName: jobCtx.partyName || selectedCustomerDetails?.name,
        referenceId: invoiceData?.id || null,
        phone: toWaPhone(phone),
      });
      const downloadUrl = uploaded?.downloadUrl;
      if (!downloadUrl) {
        toast.error('PDF server pe save nahi hui');
        return;
      }
      const text = invoiceWhatsAppText({
        vehicleNo: jobCtx.vehicleNo,
        items: workItems,
        amount: finalTotal,
        downloadUrl,
      });
      const sent = await sendWhatsAppText(phone, text);
      if (sent?.ok) {
        toast.success('WhatsApp me Invoice download link ready hai');
      } else {
        toast.error(sent?.error || 'WhatsApp open nahi hua');
      }
    } catch (error) {
      console.error('WhatsApp send error:', error);
      toast.error(error?.message || 'Failed to send on WhatsApp. Please try again.');
    }
  };

  const handleSaveInvoice = async () => {
    try {
      if (!customer) {
        toast.error('Please select or enter a customer');
        return;
      }

      const allItems = [...jobSheetEstimate, ...extraWork].map(item => ({
        category: item.category,
        item: item.item,
        condition: item.condition,
        cost: parseFloat(item.cost) || 0,
        total: calculateTotal(item),
      }));

      const date = new Date().toISOString().split('T')[0];
      const subtotal = allItems.reduce((s, i) => s + (i.total || 0), 0);
      
      const {
        taxable: taxableAmount,
        tax: gstAmt,
        cgst,
        sgst,
        igst,
        total: final,
      } = computeInvoiceTotals({ subtotal, discount, roundOff, gstType });

      // Get customer details
      let customerId = customer;
      let customerName = customer;
      
      if (!isNewCustomer) {
        const selectedCustomer = customers.find(c => c.id === customer);
        if (selectedCustomer) {
          customerName = selectedCustomer.name;
        }
      }

      const vehicleNo = jobCtx.vehicleNo || '';
      const visitUid = ensureJobUid(jobCtx);

      // Update only when editing a known invoice id — never merge by vehicle+date
      const allRecords = await dbOperations.getAll('invoices');
      const existingRecord = currentInvoiceId
        ? allRecords.find((record) => String(record.id) === String(currentInvoiceId))
        : null;

      let finalInvoiceNo = invoiceNo;
      const invoiceData = withJobUid({
        date,
        invoice_no: finalInvoiceNo,
        challan_no: challanNo || undefined,
        source: invoiceSource,
        vehicle_no: vehicleNo || undefined,
        party_name: jobCtx.partyName || undefined,
        customer_id: !isNewCustomer ? customerId : undefined,
        customer_name: customerName,
        payment_type: paymentType,
        payment_received: paymentAmount,
        balance_due: final - paymentAmount,
        items: allItems,
        subtotal,
        taxable_amount: taxableAmount,
        gst_type: gstType,
        cgst: cgst,
        sgst: sgst,
        igst: igst,
        tax: gstAmt,
        discount: discount || 0,
        round_off: parseFloat(roundOff || 0),
        total: final,
        total_amount: final,
        final_settled_amount: final,
        status: completionStatus,
        remark: completionRemark || undefined,
        payment_status: paymentAmount >= final ? 'paid' : 'pending'
      }, visitUid);

      let invoiceId = null;

      if (existingRecord) {
        // Update existing invoice (edit path only)
        await dbOperations.update('invoices', existingRecord.id, invoiceData);
        invoiceId = existingRecord.id;
        setCurrentInvoiceId(existingRecord.id);

        // Update sell_challan if exists
        const allChallans = await dbOperations.getAll('sell_challans');
        const existingChallan = allChallans.find(c => c.invoice_id === existingRecord.id);
        
        if (existingChallan) {
          await dbOperations.update('sell_challans', existingChallan.id, {
            date,
            vehicle_no: vehicleNo || undefined,
            party_name: jobCtx.partyName || undefined,
            customer_name: customerName,
            items: allItems,
            subtotal,
            gst_type: gstType,
            cgst: cgst,
            sgst: sgst,
            igst: igst,
            tax: gstAmt,
            discount: discount || 0,
            total: final,
            total_amount: final,
            final_settled_amount: final,
            status: 'invoiced',
            invoice_id: existingRecord.id,
            invoice_no: finalInvoiceNo,
          });
        }

        toast.success('Invoice updated successfully');
      } else {
        // Save new invoice to invoices table
        const { invoice, invoiceNo: savedNo } = await insertInvoiceWithUniqueNumber(invoiceData);
        invoiceId = invoice.id;
        setCurrentInvoiceId(invoice.id);
        if (savedNo !== finalInvoiceNo) {
          toast.message(`${finalInvoiceNo} pehle delete hue invoice ka number tha — invoice ${savedNo} se save hua`);
          finalInvoiceNo = savedNo;
          invoiceData.invoice_no = savedNo;
          setInvoiceNo(savedNo);
        }

        // Also save to sell_challans table for consistency
        await dbOperations.insert('sell_challans', withJobUid({
          date,
          vehicle_no: vehicleNo || undefined,
          party_name: jobCtx.partyName || undefined,
          customer_name: customerName,
          items: allItems,
          subtotal,
          gst_type: gstType,
          cgst: cgst,
          sgst: sgst,
          igst: igst,
          tax: gstAmt,
          discount: discount || 0,
          total: final,
          total_amount: final,
          final_settled_amount: final,
          status: 'invoiced',
          invoice_id: invoice.id,
          invoice_no: finalInvoiceNo,
        }, visitUid));
        
        // Save sell rate history for all items
        for (const item of allItems) {
          try {
            await dbOperations.insert('rate_history', {
              id: `rate_invoice_${invoice.id}_${item.id || Date.now()}_${Math.random()}`,
              item_name: item.productName || item.item_name || item.name,
              category_id: item.category || '',
              rate: parseFloat(item.rate) || 0,
              vendor_name: customerName || jobCtx.partyName || 'N/A',
              source: 'sell_invoice',
              reference_no: vehicleNo,
              reference_id: invoice.id,
              date: date,
              created_at: new Date().toISOString(),
            });
          } catch (err) {
            console.error('Error saving rate history:', err);
          }
        }

        // Save to Rate List Memory
        await saveRateListMemory(allItems.map(item => ({
          material_name: item.productName || item.item_name || item.name,
          category_id: item.category || '',
          rate: parseFloat(item.rate) || 0
        })));

        toast.success('Invoice saved successfully');
      }

      // Save to backend JSON file
      await saveInvoicesToBackend();

      // Create/Update ledger entries if customer exists
      if (!isNewCustomer && customerId) {
        try {
          console.log('Creating/Updating ledger entries for customer:', customerId);
          console.log('Invoice total (final):', final);
          console.log('Payment amount:', paymentAmount);
          console.log('Challan No:', challanNo);
          console.log('Vehicle No:', vehicleNo);
          
          const allLedgerEntries = await dbOperations.getAll('customer_ledger_entries');
          // Unique identifier: challan_no + vehicle_no + date
          const uniqueChallan = challanNo || finalInvoiceNo;
          
          console.log('Unique Key: challan/invoice:', uniqueChallan, 'vehicle:', vehicleNo, 'date:', date);
          
          const sameDay = (a, b) => String(a || '').slice(0, 10) === String(b || '').slice(0, 10);
          const norm = (v) => String(v || '').trim().toLowerCase();
          // Match the row the ledger actually shows: invoice id, invoice number
          // (including inside the work text), or challan. Exact date+plate used
          // to miss the row, so the old debit stayed after an edit.
          let existingInvoiceLedger = allLedgerEntries.find(entry =>
            entry.customer_id === customerId &&
            (entry.type === 'sale' || entry.type === 'invoice' || entry.reference_type === 'invoice') &&
            (parseFloat(entry.debit || entry.debit_amount || 0) > 0) &&
            (
              (invoiceId && entry.reference_id === invoiceId) ||
              (finalInvoiceNo && (norm(entry.invoice_no) === norm(finalInvoiceNo) || textHasInvoiceNo(entry.description, finalInvoiceNo))) ||
              (challanNo && norm(entry.challan_no) === norm(challanNo))
            ) &&
            (!entry.vehicle_no || !vehicleNo || norm(entry.vehicle_no) === norm(vehicleNo)) &&
            (!entry.entry_date || !date || sameDay(entry.entry_date, date))
          );
          
          console.log('Existing ledger entry:', existingInvoiceLedger);
          
          if (existingInvoiceLedger) {
            // Update existing ledger entry
            console.log('✅ Updating existing ledger entry:', existingInvoiceLedger.id);
            await dbOperations.update('customer_ledger_entries', existingInvoiceLedger.id, withJobUid({
              type: 'invoice',
              description: `Invoice - ${uniqueChallan} | ${vehicleNo}`,
              ...ledgerDebit(final),
              reference_type: 'invoice',
              reference_id: invoiceId,
              invoice_no: finalInvoiceNo,
              challan_no: challanNo || undefined,
              vehicle_no: vehicleNo || undefined,
              entry_date: date,
            }, visitUid));
            
            console.log('✅ Updated ledger entry with invoice total:', final);
            
            // Broadcast update
            broadcastDataChange('customer_ledger_entries', 'update', { 
              id: existingInvoiceLedger.id,
              customer_id: customerId 
            });
          } else {
            // Create new invoice ledger entry (debit - customer owes us)
            console.log('Creating new invoice ledger entry');
            const invoiceLedgerEntry = await dbOperations.insert('customer_ledger_entries', withJobUid({
              customer_id: customerId,
              entry_date: date,
              type: 'invoice',
              description: `Invoice - ${uniqueChallan} | ${vehicleNo}`,
              ...ledgerDebit(final),
              reference_type: 'invoice',
              reference_id: invoiceId,
              invoice_no: finalInvoiceNo,
              challan_no: challanNo || undefined,
              vehicle_no: vehicleNo || undefined,
            }, visitUid));
            
            console.log('✅ Created new ledger entry with invoice total:', final);
            
            // Broadcast invoice ledger entry
            broadcastDataChange('customer_ledger_entries', 'add', { ...invoiceLedgerEntry, customer_id: customerId });
          }

          // Create payment ledger entry if payment received (credit - reduces what they owe)
          if (paymentAmount > 0) {
            // Check if payment entry already exists with challan + vehicle + date combo
            const existingPaymentEntry = allLedgerEntries.find(entry =>
              entry.customer_id === customerId &&
              entry.type === 'payment' &&
              (entry.challan_no === challanNo || entry.invoice_no === finalInvoiceNo) &&
              entry.vehicle_no === vehicleNo &&
              entry.entry_date === date
            );
            
            if (existingPaymentEntry) {
              // Update existing payment
              await dbOperations.update('customer_ledger_entries', existingPaymentEntry.id, withJobUid({
                entry_date: date,
                description: `Payment - ${uniqueChallan} | ${vehicleNo}`,
                ...ledgerCredit(paymentAmount),
                reference_type: 'invoice',
                reference_id: invoiceId,
                invoice_no: finalInvoiceNo,
                challan_no: challanNo || undefined,
                vehicle_no: vehicleNo || undefined,
              }, visitUid));
              
              console.log('✅ Updated payment ledger entry:', paymentAmount);
              
              broadcastDataChange('customer_ledger_entries', 'update', {
                id: existingPaymentEntry.id,
                customer_id: customerId
              });
            } else {
              // Create new payment entry
              const paymentLedgerEntry = await dbOperations.insert('customer_ledger_entries', withJobUid({
                customer_id: customerId,
                entry_date: date,
                type: 'payment',
                description: `Payment - ${uniqueChallan} | ${vehicleNo}`,
                ...ledgerCredit(paymentAmount),
                reference_type: 'invoice',
                reference_id: invoiceId,
                invoice_no: finalInvoiceNo,
                challan_no: challanNo || undefined,
                vehicle_no: vehicleNo || undefined,
              }, visitUid));
              
              console.log('✅ Created payment ledger entry:', paymentAmount);
              
              // Broadcast payment ledger entry
              broadcastDataChange('customer_ledger_entries', 'add', { ...paymentLedgerEntry, customer_id: customerId });
            }
          }
          
          // Save ledger entries to backend
          if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
            try {
              const allLedgerEntries = await dbOperations.getAll('customer_ledger_entries');
              await window.electron.fs.writeFile(
                'C:/malwa-crm/Data_base/customer/Ledger.json',
                JSON.stringify(allLedgerEntries, null, 2)
              );
              console.log('✅ Customer ledger entries saved to backend');
            } catch (err) {
              console.error('❌ Failed to save ledger to backend:', err);
            }
          }
        } catch (ledgerError) {
          console.error('Failed to create ledger entry:', ledgerError);
        }
      }
      
      // Create new customer if needed
      if (isNewCustomer && customer) {
        try {
          const customerData = {
            name: customer,
            phone: '',
            address: '',
            gstin: '',
            type: 'customer',
            credit_limit: 0,
            credit_days: 30,
            opening_balance: 0
          };
          
          await dbOperations.insert('customers', customerData);
          toast.success('New customer created: ' + customer);
          
          // Save customers to backend
          if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
            try {
              const allCustomers = await dbOperations.getAll('customers');
              await window.electron.fs.writeFile(
                'C:/malwa-crm/Data_base/customer/Details.json',
                JSON.stringify(allCustomers, null, 2)
              );
              console.log('✅ Customers saved to backend');
            } catch (err) {
              console.error('❌ Failed to save customers to backend:', err);
            }
          }
        } catch (err) {
          console.error('Failed to create customer:', err);
        }
      }

      broadcastDataChange('invoices', 'updated', { id: invoiceData?.id || finalInvoiceNo });
      await loadRecords({ forceRefresh: true });
    } catch (e) {
      console.error(e);
      toast.error('Failed to save invoice');
    }
  };

  const [records, setRecords] = useState([]);
  const [filteredRecords, setFilteredRecords] = useState([]);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [jobCtx, setJobCtx] = useState({ vehicleNo: "", partyName: "", contactNo: "" });
  const [currentInvoiceId, setCurrentInvoiceId] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [isCashReceiptModalOpen, setIsCashReceiptModalOpen] = useState(false);
  const [invoicePreviewNonce, setInvoicePreviewNonce] = useState(0);
  const [reloadingList, setReloadingList] = useState(false);

  useEffect(() => {
    loadRecords();
    loadCustomers();
  }, []);

  useEffect(() => {
    const onSync = (e) => {
      const ent = e?.detail?.entity;
      if (ent === 'invoices' || ent === 'invoice') loadRecords({ forceRefresh: false });
    };
    window.addEventListener(DATA_SYNC_EVENT, onSync);
    return () => window.removeEventListener(DATA_SYNC_EVENT, onSync);
  }, []);

  const loadCustomers = async () => {
    try {
      const data = await dbOperations.getAll('customers');
      setCustomers(data || []);
    } catch (e) {
      console.error('Failed to load customers:', e);
    }
  };

  const loadRecords = async ({ forceRefresh = true } = {}) => {
    try {
      const data = await dbOperations.getAll('invoices', { forceRefresh });
      const sorted = (data || []).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      setRecords(sorted);
      setFilteredRecords(sorted);
    } catch (e) {
      console.error('Failed to load invoices:', e);
    }
  };

  // Save invoices to backend JSON file
  const saveInvoicesToBackend = async () => {
    try {
      if (!(window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
        console.log('⚠️ Electron not available - skipping backend save');
        return;
      }

      const allInvoices = await dbOperations.getAll('invoices');
      const filePath = 'C:/malwa-crm/Data_base/jobs/InvoiceStep.json';
      
      await window.electron.fs.writeFile(filePath, JSON.stringify(allInvoices, null, 2));
      console.log('✅ Invoices saved to backend:', filePath);
    } catch (error) {
      console.error('❌ Failed to save invoices to backend:', error);
      // Don't show error to user as this is a background operation
    }
  };

  const handleSearch = (filters) => {
    let filtered = [...records];
    if (filters.vehicleNo) {
      filtered = filtered.filter(r => r.vehicle_no && r.vehicle_no.toLowerCase().includes(filters.vehicleNo.toLowerCase()));
    }
    if (filters.partyName) {
      filtered = filtered.filter(r => r.party_name && r.party_name.toLowerCase().includes(filters.partyName.toLowerCase()));
    }
    if (filters.dateFrom) {
      filtered = filtered.filter(r => r.date && r.date >= filters.dateFrom);
    }
    if (filters.dateTo) {
      filtered = filtered.filter(r => r.date && r.date <= filters.dateTo);
    }
    setFilteredRecords(filtered);
  };

  const handleReset = () => {
    setFilteredRecords(records);
  };

  const handleEditRecord = async (record) => {
    try {
      let source = record;
      try {
        const fresh = record?.id ? await dbOperations.getById('invoices', record.id) : null;
        if (fresh) source = mergePreferNonEmpty(record, fresh);
      } catch {
        /* use list row */
      }

      const loadedItems = toItemsArray(source.items).map((item) => {
        const hasSavedMult = item.multiplier != null && item.multiplier !== '';
        const hasSavedQty =
          (item.qty != null && item.qty !== '') ||
          (item.quantity != null && item.quantity !== '');
        if (hasSavedQty && hasSavedMult) {
          return {
            item: item.productName || item.item || item.name || '',
            cost: item.rate ?? item.cost ?? 0,
            qty: Math.max(1, parseFloat(item.qty ?? item.quantity) || 1),
            multiplier: parseFloat(item.multiplier) || 1,
            category: item.category || '',
          };
        }
        return {
          item: item.productName || item.item || item.name || '',
          cost: item.rate ?? item.cost ?? 0,
          multiplier: item.qty ?? item.multiplier ?? 1,
          category: item.category || '',
        };
      });

      // GST preview reads these from localStorage on each render — must hydrate before setState
      localStorage.setItem('jobSheetEstimate', JSON.stringify(loadedItems));
      localStorage.setItem('extraWork', JSON.stringify([]));

      if (source.customer_id) {
        setCustomer(source.customer_id);
        try {
          const list = await dbOperations.getAll('customers');
          const cust = (list || []).find((c) => c.id === source.customer_id);
          if (cust) setSelectedCustomerDetails(cust);
        } catch {
          /* ignore */
        }
      } else if (source.party_name || source.customer_name) {
        setCustomer(source.party_name || source.customer_name);
      }

      if (source.payment_type) setPaymentType(source.payment_type);
      if (source.gst_type) setGstType(source.gst_type);
      if (source.discount !== undefined) setDiscount(source.discount);
      if (source.advance_payment !== undefined) setAdvancePayment(source.advance_payment);
      const roundVal = source.round_off ?? source.roundoff;
      if (roundVal !== undefined) setRoundOff(roundVal);
      if (source.payment_received !== undefined) setPaymentAmount(source.payment_received);

      if (source.invoice_no || source.invoiceNo) {
        setInvoiceNo(source.invoice_no || source.invoiceNo);
      }
      if (source.challan_no || source.challanNo) {
        setChallanNo(source.challan_no || source.challanNo);
      }

      const uid = ensureJobUid(source);
      setCurrentInvoiceId(source.id || null);
      const ctx = {
        vehicleNo: source.vehicle_no || source.vehicleNo || '',
        partyName: source.party_name || source.customer_name || source.partyName || '',
        contactNo: source.contact || source.phone || source.contact_no || '',
        job_uid: uid,
        jobUid: uid,
      };
      localStorage.setItem('jobsContext', JSON.stringify(ctx));
      setJobCtx(ctx);
      // Force remount of preview that depends on localStorage line items
      setInvoicePreviewNonce((n) => n + 1);

      toast.success('GST invoice reloaded — line items applied');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      console.error('Failed to load record:', error);
      toast.error(error?.message || 'Failed to load record');
    }
  };

  const handleDeleteRecord = async (id) => {
    try {
      // Get invoice details before deleting
      const invoice = await dbOperations.getById('invoices', id);
      
      // Delete the invoice
      await dbOperations.delete('invoices', id);
      
      // Delete related ledger entries
      if (invoice && invoice.customer_id) {
        try {
          const allLedgerEntries = await dbOperations.getAll('customer_ledger_entries');
          
          // Find and delete ledger entries for this invoice
          const ledgerEntriesToDelete = allLedgerEntries.filter(entry => 
            entry.customer_id === invoice.customer_id &&
            entry.reference_type === 'invoice' &&
            (
              (invoice.invoice_no && entry.invoice_no === invoice.invoice_no) ||
              entry.reference_id === id ||
              (invoice.vehicle_no && entry.vehicle_no === invoice.vehicle_no && invoice.challan_no && entry.challan_no === invoice.challan_no)
            )
          );
          
          console.log('Deleting ledger entries for invoice:', ledgerEntriesToDelete.length);
          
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
            console.log('✅ Ledger entries deleted and saved to backend');
          }
        } catch (ledgerError) {
          console.error('Failed to delete ledger entries:', ledgerError);
        }
      }
      
      toast.success('Invoice deleted successfully');
      await loadRecords();
      
      // Save to backend JSON file after deletion
      await saveInvoicesToBackend();
      
      setDeleteConfirmId(null);
    } catch (error) {
      console.error(error);
      toast.error('Failed to delete invoice');
    }
  };

  const handleAddCustomer = async (customerData) => {
    try {
      const newCustomer = await dbOperations.insert('customers', customerData);
      await loadCustomers();
      setCustomer(newCustomer.id);
      setSelectedCustomerDetails(newCustomer);
      setShowCustomerModal(false);
      toast.success('Customer added successfully');
      
      // Save customers to backend
      if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
        try {
          const allCustomers = await dbOperations.getAll('customers');
          await window.electron.fs.writeFile(
            'C:/malwa-crm/Data_base/customer/Details.json',
            JSON.stringify(allCustomers, null, 2)
          );
          console.log('✅ Customers saved to backend');
        } catch (err) {
          console.error('❌ Failed to save customers to backend:', err);
        }
      }
    } catch (error) {
      console.error(error);
      toast.error('Failed to add customer');
    }
  };

  const handleCashReceiptSubmit = async (receiptData) => {
    try {
      // Validate customer
      if (!customer) {
        toast.error('Please select a customer first');
        return false;
      }
      
      // Validate receipt data
      if (!receiptData) {
        toast.error('Invalid receipt data');
        return false;
      }
      
      // Validate amount
      const amount = parseFloat(receiptData.amount);
      if (isNaN(amount) || amount === 0) {
        toast.error('Invalid amount. Please enter a valid number (cannot be 0)');
        return false;
      }
      
      // Validate payment type
      if (!receiptData.paymentType || receiptData.paymentType.trim() === '') {
        toast.error('Please select a payment type');
        return false;
      }
      
      // Validate date
      if (!receiptData.date) {
        toast.error('Please select a receipt date');
        return false;
      }

      const vehicleNo = jobCtx.vehicleNo || '';
      const entryDate = receiptData.date;
      const uniqueChallan = challanNo || invoiceNo;
      
      // Check for existing payment entry using challan_no + vehicle_no + date combo
      const allLedgerEntries = await dbOperations.getAll('customer_ledger_entries');
      const existingPaymentEntry = allLedgerEntries.find(entry =>
        entry.customer_id === customer &&
        entry.type === 'payment' &&
        (entry.challan_no === challanNo || entry.invoice_no === invoiceNo) &&
        entry.vehicle_no === vehicleNo &&
        entry.entry_date === entryDate
      );
      
      if (existingPaymentEntry) {
        // Update existing payment entry - add new amount to existing
        const newTotalCredit = parseFloat(existingPaymentEntry.credit || 0) + amount;
        await dbOperations.update('customer_ledger_entries', existingPaymentEntry.id, {
          entry_date: entryDate,
          description: `Payment - ${uniqueChallan} | ${vehicleNo}`,
          ...ledgerCredit(newTotalCredit),
        });
        
        console.log('✅ Updated existing payment entry with additional amount:', amount);
        broadcastDataChange('customer_ledger_entries', 'update', { 
          id: existingPaymentEntry.id, 
          customer_id: customer 
        });
      } else {
        // Create new ledger entry for cash receipt
        const ledgerEntry = {
          customer_id: customer,
          entry_date: entryDate,
          type: 'payment',
          description: `Payment - ${uniqueChallan} | ${vehicleNo}`,
          ...ledgerCredit(amount),
          reference_type: 'invoice',
          reference_id: null, // Will be updated when invoice is saved
          payment_type: receiptData.paymentType,
          invoice_no: invoiceNo,
          challan_no: challanNo || undefined,
          vehicle_no: vehicleNo || undefined,
          created_at: new Date().toISOString()
        };

        await dbOperations.insert('customer_ledger_entries', ledgerEntry);
        
        // Broadcast ledger entry for real-time updates
        broadcastDataChange('customer_ledger_entries', 'add', { ...ledgerEntry, customer_id: customer });
      }
      
      // Save ledger entries to backend
      if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
        try {
          const allLedgerEntries = await dbOperations.getAll('customer_ledger_entries');
          await window.electron.fs.writeFile(
            'C:/malwa-crm/Data_base/customer/Ledger.json',
            JSON.stringify(allLedgerEntries, null, 2)
          );
          console.log('✅ Customer ledger saved to backend (cash receipt)');
        } catch (err) {
          console.error('❌ Failed to save ledger to backend:', err);
        }
      }
      
      // Save to cash receipts IndexedDB (for Accounts/Cash Receipt page)
      const receiptNo = `CR${Date.now()}`;
      const cashReceiptEntry = {
        id: `cr_${Date.now()}`,
        receipt_no: receiptNo,
        receipt_date: receiptData.date,
        customer_id: customer,
        received_from: selectedCustomerDetails?.name || receiptData.name,
        amount: amount,
        payment_mode: receiptData.paymentType?.toLowerCase() || 'cash',
        particulars: `Payment for Invoice - ${invoiceNo}`,
        notes: `Vehicle: ${jobCtx.vehicleNo || 'N/A'}`,
        source: 'invoice',
        invoice_no: invoiceNo,
        challan_no: challanNo || undefined,
        vehicle_no: jobCtx.vehicleNo || '',
        created_at: new Date().toISOString(),
      };
      await dbOperations.insert('cash_receipts', cashReceiptEntry);
      
      // Also save to localStorage for backward compatibility
      const cashReceipts = JSON.parse(localStorage.getItem('cashReceipts') || '[]');
      const newReceipt = {
        id: cashReceiptEntry.id,
        name: selectedCustomerDetails?.name || receiptData.name,
        customer_id: customer,
        vehicleNo: jobCtx.vehicleNo || 'N/A',
        purpose: receiptData.purpose,
        paymentType: receiptData.paymentType,
        amount: amount,
        status: 'Received',
        date: receiptData.date,
        source: 'invoice',
        invoice_no: invoiceNo,
        challan_no: challanNo || undefined,
      };
      cashReceipts.push(newReceipt);
      localStorage.setItem('cashReceipts', JSON.stringify(cashReceipts));
      
      // Save cash receipts to backend
      if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
        try {
          const allReceipts = await dbOperations.getAll('cash_receipts');
          await window.electron.fs.writeFile(
            'C:/malwa-crm/Data_base/Accounts_Module/cash-receipts.json',
            JSON.stringify(allReceipts, null, 2)
          );
          console.log('✅ Cash receipts saved to backend');
        } catch (err) {
          console.error('❌ Failed to save cash receipts to backend:', err);
        }
      }
      
      // Update payment amount - add to existing payment
      setPaymentAmount(prev => {
        const newAmount = prev + amount;
        
        // Save to localStorage per vehicle so it persists on reload
        if (jobCtx.vehicleNo) {
          try {
            const savedPayments = JSON.parse(localStorage.getItem('invoicePaymentAmounts') || '{}');
            savedPayments[jobCtx.vehicleNo] = newAmount;
            localStorage.setItem('invoicePaymentAmounts', JSON.stringify(savedPayments));
          } catch (e) {
            console.error('Failed to save payment amount:', e);
          }
        }
        
        return newAmount;
      });
      
      toast.success('Cash receipt recorded successfully');
      setIsCashReceiptModalOpen(false);
      return true;
    } catch (error) {
      console.error('Error recording cash receipt:', error);
      toast.error('Failed to record cash receipt');
      return false;
    }
  };

  // Job Sheet data (static)
  // nonce bumps after Edit so GST preview re-reads hydrated localStorage items
  void invoicePreviewNonce;
  const jobSheetEstimate = JSON.parse(localStorage.getItem("jobSheetEstimate") || "[]");
  const extraWork = JSON.parse(localStorage.getItem("extraWork") || "[]");
  useEffect(() => {
    try {
      const raw = localStorage.getItem('jobsContext');
      if (raw) setJobCtx(JSON.parse(raw));
    } catch {}
  }, []);

  const { getCategoryMultiplier, getMultiplierByWorkType } = useMultiplierStore();

  const hasLineQty = (item) =>
    (item?.qty != null && item.qty !== '') ||
    (item?.quantity != null && item.quantity !== '');

  const lineQtyOf = (item) => {
    if (hasLineQty(item)) return Math.max(1, parseFloat(item.qty ?? item.quantity) || 1);
    return Math.max(1, parseFloat(item?.multiplier) || 1);
  };

  const calculateTotal = (item) => {
    const cost = parseFloat(item.cost) || 0;
    // Prefer explicit qty from Job Sheet / Labour Bill carry-forward
    if (hasLineQty(item)) {
      return cost * lineQtyOf(item) * (parseFloat(item.multiplier) || 1);
    }
    let multiplier = 1;
    if (item.multiplier !== undefined && item.multiplier !== null) {
      multiplier = parseFloat(item.multiplier) || 1;
    } else if (item.category) {
      multiplier = getCategoryMultiplier(item.category.trim());
    } else if (item.workBy) {
      multiplier = getMultiplierByWorkType(item.workBy);
    }
    return cost * multiplier;
  };

  const subTotalEstimate = jobSheetEstimate.reduce(
    (acc, item) => acc + calculateTotal(item),
    0
  );

  const subTotalExtra = extraWork.reduce(
    (acc, item) => acc + calculateTotal(item),
    0
  );

  const subTotal = subTotalEstimate + subTotalExtra;

  const [customer, setCustomer] = useState("");
  const [isNewCustomer, setIsNewCustomer] = useState(false);
  const [paymentType, setPaymentType] = useState("Full Payment");
  const [gstType, setGstType] = useState("CGST+SGST"); // IGST or CGST+SGST
  const [selectedCustomerDetails, setSelectedCustomerDetails] = useState(null);
  const [roundOff, setRoundOff] = useState(0);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [advancePayment, setAdvancePayment] = useState(0);
  const [invoiceNo, setInvoiceNo] = useState(""); // <-- Invoice number state
  const [invoiceSource, setInvoiceSource] = useState("Manual"); // Source: Manual or from Challan
  const [challanNo, setChallanNo] = useState(""); // Challan number if from challan
  const [completionStatus, setCompletionStatus] = useState('invoiced');
  const [completionRemark, setCompletionRemark] = useState('');

  // Generate Invoice Number
  const generateInvoiceNumber = async () => {
    try {
      setInvoiceNo(await generateNextInvoiceNumber());
    } catch (error) {
      console.error("Error generating invoice number:", error);
      // Fallback
      setInvoiceNo(`Mlw/${new Date().getFullYear()}/001`);
    }
  };

  useEffect(() => {
    generateInvoiceNumber();
  }, []);

  // Check and load challan number if invoice is created from challan
  useEffect(() => {
    const loadChallanNumber = async () => {
      try {
        const jobContext = JSON.parse(localStorage.getItem('jobsContext') || '{}');
        console.log('Invoice - Job Context:', jobContext);
        
        if (jobContext.vehicleNo) {
          const challans = await dbOperations.getAll('sell_challans');
          console.log('All Challans:', challans);
          
          // Find the most recent challan for this vehicle
          const vehicleChallans = challans.filter(ch => 
            ch.vehicle_no === jobContext.vehicleNo
          );
          
          console.log('Vehicle Challans:', vehicleChallans);
          
          if (vehicleChallans.length > 0) {
            // Sort by date to get the most recent
            vehicleChallans.sort((a, b) => new Date(b.date) - new Date(a.date));
            const latestChallan = vehicleChallans[0];
            
            console.log('Latest Challan:', latestChallan);
            
            if (latestChallan.challan_no) {
              console.log('Setting challan number:', latestChallan.challan_no);
              setChallanNo(latestChallan.challan_no);
              if (latestChallan.create_invoice) {
                setInvoiceSource(`Redirected from Challan: ${latestChallan.challan_no}`);
              } else {
                setInvoiceSource('Manual');
              }
            }
          } else {
            console.log('No challan found for this vehicle');
          }
        }
      } catch (error) {
        console.error('Failed to load challan number:', error);
      }
    };
    
    loadChallanNumber();
  }, []);

  useEffect(() => {
    // Load from estimate context
    try {
      const estimateContext = localStorage.getItem("estimateContext");
      if (estimateContext) {
        const ctx = JSON.parse(estimateContext);
        setDiscount(ctx.discount || 0);
        const advPayment = ctx.advancePayment || 0;
        setAdvancePayment(advPayment);
        setRoundOff(ctx.roundOff || 0);
      } else {
        // Fallback to old method
        setDiscount(parseFloat(localStorage.getItem("estimateDiscount")) || 0);
        const advPayment = parseFloat(localStorage.getItem("estimateAdvancePayment")) || 0;
        setAdvancePayment(advPayment);
        setRoundOff(parseFloat(localStorage.getItem("estimateRoundOff")) || 0);
      }
    } catch (e) {
      console.error('Failed to load estimate context:', e);
    }
  }, []);

  // Load saved payment amount for this specific vehicle
  useEffect(() => {
    if (jobCtx.vehicleNo) {
      try {
        const savedPayments = JSON.parse(localStorage.getItem('invoicePaymentAmounts') || '{}');
        const savedAmount = savedPayments[jobCtx.vehicleNo];
        if (savedAmount !== undefined) {
          setPaymentAmount(savedAmount);
        } else {
          // Default to advance payment if no saved payment for this vehicle
          setPaymentAmount(advancePayment);
        }
      } catch (e) {
        console.error('Failed to load payment amount:', e);
        setPaymentAmount(advancePayment);
      }
    }
  }, [jobCtx.vehicleNo, advancePayment]);

  // Load jobContext and auto-select customer
  useEffect(() => {
    try {
      const raw = localStorage.getItem('jobsContext');
      if (raw) {
        const ctx = JSON.parse(raw);
        setJobCtx(ctx);
        
        // Auto-select customer based on partyName
        if (ctx.partyName && customers.length > 0) {
          const matchingCustomer = customers.find(c => 
            c.name.toLowerCase() === ctx.partyName.toLowerCase()
          );
          if (matchingCustomer) {
            setCustomer(matchingCustomer.id);
            setSelectedCustomerDetails(matchingCustomer);
          }
        }
      }
    } catch (e) {
      console.error('Failed to load job context:', e);
    }
  }, [customers]);
  
  // Convert number to words
  const numberToWords = (num) => {
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    
    if (num === 0) return 'Zero';
    
    const convertHundreds = (n) => {
      if (n === 0) return '';
      if (n < 10) return ones[n];
      if (n < 20) return teens[n - 10];
      if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + ones[n % 10] : '');
      return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' ' + convertHundreds(n % 100) : '');
    };
    
    const crore = Math.floor(num / 10000000);
    const lakh = Math.floor((num % 10000000) / 100000);
    const thousand = Math.floor((num % 100000) / 1000);
    const hundred = num % 1000;
    
    let result = '';
    if (crore) result += convertHundreds(crore) + ' Crore ';
    if (lakh) result += convertHundreds(lakh) + ' Lakh ';
    if (thousand) result += convertHundreds(thousand) + ' Thousand ';
    if (hundred) result += convertHundreds(hundred);
    
    return result.trim() + ' Rupees Only';
  };
  
  const {
    taxable: taxableAmount,
    cgst: cgstAmount,
    sgst: sgstAmount,
    igst: igstAmount,
    total: finalTotal, // Grand Total (before advance payment)
  } = computeInvoiceTotals({ subtotal: subTotal, discount, roundOff, gstType });
  const balanceDue = finalTotal - advancePayment; // Balance after advance payment

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xl font-bold">Invoice</h3>
        <DevJobUidChip jobUid={getJobUid(jobCtx)} recordId={currentInvoiceId} label="inv" />
      </div>
      {(jobCtx.vehicleNo || jobCtx.partyName) && (
        <div className="border rounded-lg p-3 bg-gray-50">
          <div className="text-sm">Vehicle: <span className="font-semibold">{jobCtx.vehicleNo}</span></div>
          <div className="text-sm">Party: <span className="font-semibold">{jobCtx.partyName}</span></div>
        </div>
      )}

      <Card>
        {/* Customer & Payment Details */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-2 mb-4">
          <div>
            <label className="text-xs font-medium">Invoice Number</label>
            <input
              type="text"
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              className="w-full border p-1.5 rounded mt-1 text-sm bg-gray-50"
              placeholder="Mlw/24-25/001"
            />
          </div>

          <div>
            <label className="text-xs font-medium">Challan Number</label>
            <input
              type="text"
              value={challanNo || "N/A"}
              readOnly
              className="w-full border p-1.5 rounded mt-1 text-sm bg-gray-100 cursor-not-allowed"
              placeholder="CHN/YYYY/XXX"
            />
          </div>

          <div>
            <label className="text-xs font-medium">Customer</label>
            {!isNewCustomer ? (
              <select
                value={customer}
                onChange={(e) => {
                  setCustomer(e.target.value);
                  const selectedCust = customers.find(c => c.id === e.target.value);
                  setSelectedCustomerDetails(selectedCust || null);
                }}
                className="w-full border p-1.5 rounded mt-1 text-sm"
              >
                <option value="">Select Customer</option>
                {customers.map((cust) => (
                  <option key={cust.id} value={cust.id}>
                    {cust.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                placeholder="Enter new customer"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                className="w-full border p-1.5 rounded mt-1 text-sm"
              />
            )}
            <div className="mt-1">
              <button
                className="text-xs text-blue-500 underline"
                onClick={() => setShowCustomerModal(true)}
              >
                Add New Customer
              </button>
            </div>
          </div>

          <div>
            <label className="text-xs font-medium">Payment Type</label>
            <select
              value={paymentType}
              onChange={(e) => setPaymentType(e.target.value)}
              className="w-full border p-1.5 rounded mt-1 text-sm"
            >
              <option>Full Payment</option>
              <option>Advance Payment</option>
              <option>Partial Payment</option>
              <option>Payment Due</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium">Payment Received (₹)</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="number"
                  step="0.01"
                  value={paymentAmount}
                  readOnly
                  className="w-full border p-1.5 rounded mt-1 text-sm bg-gray-100 dark:bg-gray-700 cursor-not-allowed"
                  placeholder="Amount"
                />
              </div>
              <button
                type="button"
                onClick={() => setIsCashReceiptModalOpen(true)}
                disabled={!customer}
                className="mt-1 px-3 py-1.5 text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-gray-700 font-bold text-lg disabled:opacity-50 border rounded bg-white dark:bg-gray-800 cursor-pointer disabled:cursor-not-allowed"
                style={{
                  textShadow: '1px 1px 2px rgba(0,0,0,0.3)',
                  filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.2))',
                  minWidth: '45px'
                }}
                title="Record Cash Receipt"
              >
                ₹
              </button>
            </div>
            <div className="text-xs text-gray-500 mt-0.5">
              Due: ₹{(finalTotal - paymentAmount).toFixed(2)}
            </div>
          </div>

          <div>
            <label className="text-xs font-medium">Round Off (₹)</label>
            <input
              type="number"
              step="0.01"
              value={roundOff}
              onChange={(e) => setRoundOff(e.target.value)}
              className="w-full border p-1.5 rounded mt-1 text-sm"
              placeholder="0.00"
            />
          </div>

          <div>
            <label className="text-xs font-medium">GST Type</label>
            <select
              value={gstType}
              onChange={(e) => setGstType(e.target.value)}
              className="w-full border p-1.5 rounded mt-1 text-sm"
            >
              <option value="IGST">IGST 18%</option>
              <option value="CGST+SGST">CGST 9% + SGST 9%</option>
            </select>
          </div>
        </div>

        {/* Invoice Body */}
        <FitZoomPane>
        <div id="invoice-body" className="bg-white -mx-4 md:-mx-6 lg:-mx-8">
          {/* Header Section */}
          <div className="mb-6 px-4 md:px-6 lg:px-8">
            <div className="bg-red-600 text-white text-center py-1 -mx-4 md:-mx-6 lg:-mx-8 mb-4">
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
              
              {companyDetails.logo && (
                <div className="flex-shrink-0 ml-4">
                  <img 
                    src={companyDetails.logo} 
                    alt="Company Logo" 
                    className="h-32 w-32 object-contain"
                    onError={(e) => {
                      e.target.style.display = 'none';
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="px-4 md:px-6 lg:px-8">
        {/* Customer Details */}
        <div className="grid grid-cols-2 gap-4 mb-4 text-base">
            <div className="border p-3">
              <h5 className="font-bold mb-2">BILL TO:</h5>
              <div><strong>Name:</strong> {selectedCustomerDetails?.name || customer || 'N/A'}</div>
              <div><strong>Contact:</strong> {selectedCustomerDetails?.phone || jobCtx.contactNo || 'N/A'}</div>
              <div><strong>Address:</strong> {selectedCustomerDetails?.address || 'N/A'}</div>
              <div><strong>GST No:</strong> {selectedCustomerDetails?.gstin || 'N/A'}</div>
            </div>
            <div className="border p-3">
              <div><strong>Invoice Date:</strong> {new Date().toLocaleDateString('en-GB')}</div>
              <div><strong>Vehicle No:</strong> {jobCtx.vehicleNo || 'N/A'}</div>
              <div><strong>Payment Type:</strong> {paymentType}</div>
              <div><strong>Invoice No:</strong> {invoiceNo}</div> {/* <-- Invoice number display */}
            </div>
          </div>
          
        <h4 className="font-semibold mb-2">ITEMS</h4>
        <table className="w-full text-base border border-collapse">
            <thead className="bg-gray-100">
              <tr>
                <th className="p-2 border" style={{width: '5%'}}>S.No</th>
                <th className="p-2 border" style={{width: '55%'}}>Work</th>
                <th className="p-2 border" style={{width: '15%'}}>Cost (₹)</th>
                <th className="p-2 border" style={{width: '10%'}}>Qty.</th>
                <th className="p-2 border" style={{width: '15%'}}>Total (₹)</th>
              </tr>
            </thead>
            <tbody>
              {jobSheetEstimate.map((item, idx) => (
                  <tr key={`est-${idx}`} className="border-b">
                    <td className="p-2 border text-center">{idx + 1}</td>
                    <td className="p-2 border">{item.item}</td>
                    <td className="p-2 border text-right">{item.cost}</td>
                    <td className="p-2 border text-center">{lineQtyOf(item)}</td>
                    <td className="p-2 border text-right">{calculateTotal(item).toFixed(2)}</td>
                  </tr>
              ))}
              {extraWork.map((item, idx) => (
                  <tr key={`extra-${idx}`} className="border-b">
                    <td className="p-2 border text-center">{jobSheetEstimate.length + idx + 1}</td>
                    <td className="p-2 border">{item.item}</td>
                    <td className="p-2 border text-right">{item.cost}</td>
                    <td className="p-2 border text-center">{lineQtyOf(item)}</td>
                    <td className="p-2 border text-right">{calculateTotal(item).toFixed(2)}</td>
                  </tr>
              ))}
            </tbody>
          </table>

          {/* Totals Section */}
          <div className="mt-4 grid grid-cols-2 gap-4">
          {/* Left side - Amount in Words and Account Details */}
          <div className="text-base">
              <div className="font-semibold mb-2">Amount in Words:</div>
              <div className="italic mb-4">{numberToWords(Math.round(finalTotal))}</div>
              
              {/* Account Details */}
              <div className="mt-4 pt-4 border-t">
                <div className="font-semibold mb-2">Account Details:</div>
                <div><strong>{companyDetails.bankDetails?.accountHolderName || companyDetails.name || "MALWA TROLLEY"}</strong></div>
                {companyDetails.bankDetails?.accountNumber && (
                  <div>ACC. NO.: {companyDetails.bankDetails.accountNumber}</div>
                )}
                {companyDetails.bankDetails?.ifscCode && (
                  <div>IFSC: {companyDetails.bankDetails.ifscCode}</div>
                )}
                {companyDetails.bankDetails?.bankName && companyDetails.bankDetails?.branch && (
                  <div>{companyDetails.bankDetails.bankName} {companyDetails.bankDetails.branch}</div>
                )}
                {/* Fallback to default if no bank details are set */}
                {!companyDetails.bankDetails?.accountNumber && (
                  <>
                    <div>ACC. NO.: 917020005504917</div>
                    <div>IFSC: UTIB0002512</div>
                    <div>AXIS BANK PALDA INDORE</div>
                  </>
                )}
              </div>
            </div>
            
            {/* Right side - Totals and Signature */}
            <div>
              <div className="text-sm">
                <div className="flex justify-between border-b py-1">
                  <span>Subtotal:</span>
                  <span>₹{subTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b py-1">
                  <span>Discount:</span>
                  <span>₹{discount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b py-1 font-semibold">
                  <span>Taxable Amount:</span>
                  <span>₹{taxableAmount.toFixed(2)}</span>
                </div>
                {gstType === "IGST" ? (
                  <div className="flex justify-between border-b py-1">
                    <span>IGST (18%):</span>
                    <span>₹{igstAmount.toFixed(2)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between border-b py-1">
                      <span>CGST (9%):</span>
                      <span>₹{cgstAmount.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between border-b py-1">
                      <span>SGST (9%):</span>
                      <span>₹{sgstAmount.toFixed(2)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between border-b py-1">
                  <span>Round Off:</span>
                  <span>₹{parseFloat(roundOff || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-bold text-lg py-2 border-t-2">
                  <span>Grand Total:</span>
                  <span>₹{finalTotal.toFixed(2)}</span>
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

          {/* Terms & Conditions - Slim Footer */}
          {companyDetails.termsInvoice && companyDetails.termsInvoice.length > 0 && (
            <div className="mt-6 pt-3 border-t border-gray-300">
              <div className="text-xs font-semibold mb-1">Terms & Conditions:</div>
              <ul className="text-xs space-y-0.5 list-disc list-inside text-gray-700">
                {companyDetails.termsInvoice.map((term, index) => (
                  <li key={index} className="leading-tight">{term}</li>
                ))}
              </ul>
            </div>
          )}
          </div>
        </div>
        </FitZoomPane>

        {/* Buttons */}
        <div className="flex flex-wrap gap-4 mt-4">
          <Button onClick={handlePrint}>
            <Printer className="h-4 w-4 mr-2" /> Print Invoice
          </Button>

          <Button onClick={handleSavePDF}>
            <Save className="h-4 w-4 mr-2" /> Save Invoice
          </Button>

          <Button onClick={handleSaveInvoice}>
            <Save className="h-4 w-4 mr-2" /> Save Invoice (Ledger)
          </Button>

          <SendForApprovalButton
            buildPayload={() => ({
              request_type: 'invoice_making',
              vehicle_no: jobCtx.vehicleNo,
              party_name: jobCtx.partyName,
              amount: finalTotal,
              reference_type: 'invoices',
              reference_id: invoiceData?.id || null,
              message: `Invoice making approval.\nVehicle: ${jobCtx.vehicleNo || '—'}\nParty: ${jobCtx.partyName || '—'}\nGrand total: ₹${Number(finalTotal || 0).toFixed(2)}`,
            })}
          />

          <Button
            onClick={handleSendWhatsApp}
            disabled={!toWaPhone(getInvoicePhone())}
            title={
              toWaPhone(getInvoicePhone())
                ? 'Save PDF + send WhatsApp text with download link'
                : 'Customer mobile number missing'
            }
            className="!bg-[#25D366] hover:!bg-[#128C7E] !text-white !border-transparent focus:!ring-green-300"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 mr-2" fill="currentColor" aria-hidden="true">
              <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.33.16 11.89c0 2.1.55 4.14 1.6 5.95L0 24l6.3-1.65a11.9 11.9 0 0 0 5.76 1.47h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.16-3.45-8.44zM12.07 21.3h-.01a9.4 9.4 0 0 1-4.79-1.31l-.34-.2-3.74.98 1-3.64-.22-.37a9.36 9.36 0 0 1-1.44-5.0C2.53 6.64 6.8 2.38 12.07 2.38c2.5 0 4.85.97 6.62 2.75a9.3 9.3 0 0 1 2.74 6.61c0 5.26-4.28 9.56-9.36 9.56zm5.32-7.15c-.29-.15-1.72-.85-1.99-.94-.27-.1-.46-.15-.66.14-.19.29-.76.94-.93 1.13-.17.2-.34.22-.63.07-.29-.15-1.22-.45-2.33-1.43-.86-.77-1.44-1.71-1.61-2-.17-.29-.02-.45.13-.59.13-.13.29-.34.44-.51.15-.17.19-.29.29-.48.1-.2.05-.36-.02-.51-.07-.15-.66-1.59-.9-2.18-.24-.57-.48-.49-.66-.5h-.56c-.2 0-.51.07-.78.36-.27.29-1.02 1-1.02 2.43s1.05 2.82 1.19 3.01c.15.2 2.06 3.15 5 4.42.7.3 1.24.48 1.67.62.7.22 1.34.19 1.84.12.56-.08 1.72-.7 1.96-1.38.24-.68.24-1.26.17-1.38-.07-.12-.27-.19-.56-.34z" />
            </svg>
            Send
          </Button>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[200px]">
          <JobSearchBar onSearch={handleSearch} onReset={handleReset} />
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={reloadingList}
          onClick={async () => {
            setReloadingList(true);
            try {
              await loadRecords({ forceRefresh: true });
              toast.success('GST invoice list reloaded from server');
            } catch (err) {
              toast.error(err?.message || 'Reload failed');
            } finally {
              setReloadingList(false);
            }
          }}
          title="Force refresh GST invoices from MySQL"
        >
          <RefreshCw className={`h-4 w-4 mr-1 ${reloadingList ? 'animate-spin' : ''}`} />
          Reload
        </Button>
      </div>

      <JobReportList
        records={filteredRecords}
        onEdit={handleEditRecord}
        onDelete={(id) => setDeleteConfirmId(id)}
        stepName="Invoice"
      />

      <ConfirmModal
        isOpen={!!deleteConfirmId}
        onClose={() => setDeleteConfirmId(null)}
        onConfirm={() => handleDeleteRecord(deleteConfirmId)}
        title="Delete Invoice"
        message="Are you sure you want to delete this invoice record? This action cannot be undone."
      />

      <Modal
        isOpen={showCustomerModal}
        onClose={() => setShowCustomerModal(false)}
        title="Add New Customer"
      >
        <CustomerForm 
          onSave={handleAddCustomer}
          onCancel={() => setShowCustomerModal(false)}
        />
      </Modal>

      <CashReceiptModal
        isOpen={isCashReceiptModalOpen}
        onClose={() => setIsCashReceiptModalOpen(false)}
        onSubmit={handleCashReceiptSubmit}
        customerName={selectedCustomerDetails?.name || ''}
        maxAmount={finalTotal - paymentAmount}
      />
    </div>
  );
};

const CustomerForm = ({ onSave, onCancel }) => {
  const [formData, setFormData] = useState({
    name: '',
    company: '',
    phone: '',
    address: '',
    gstin: '',
    credit_limit: 0,
    credit_days: 30,
    opening_balance: 0
  });

  const handleChange = (e) => setFormData({...formData, [e.target.name]: e.target.value});

  const handleSubmit = (e) => {
    e.preventDefault();
    if(!formData.name || !formData.phone) return toast.error("Name and Phone are required.");
    onSave(formData);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div>
        <label className="block text-xs font-medium mb-1">Name *</label>
        <input
          type="text"
          name="name"
          value={formData.name}
          onChange={handleChange}
          className="w-full p-1.5 text-sm border rounded"
          required
        />
      </div>

      <div>
        <label className="block text-xs font-medium mb-1">Company</label>
        <input
          type="text"
          name="company"
          value={formData.company}
          onChange={handleChange}
          className="w-full p-1.5 text-sm border rounded"
        />
      </div>

      <div>
        <label className="block text-xs font-medium mb-1">Phone *</label>
        <input
          type="text"
          name="phone"
          value={formData.phone}
          onChange={handleChange}
          className="w-full p-1.5 text-sm border rounded"
          required
        />
      </div>

      <div>
        <label className="block text-xs font-medium mb-1">Address</label>
        <textarea
          name="address"
          value={formData.address}
          onChange={handleChange}
          rows="2"
          className="w-full p-1.5 text-sm border rounded"
        />
      </div>

      <div>
        <label className="block text-xs font-medium mb-1">GSTIN</label>
        <input
          type="text"
          name="gstin"
          value={formData.gstin}
          onChange={handleChange}
          className="w-full p-1.5 text-sm border rounded"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-medium mb-1">Credit Limit (₹)</label>
          <input
            type="number"
            name="credit_limit"
            value={formData.credit_limit}
            onChange={handleChange}
            min="0"
            className="w-full p-1.5 text-sm border rounded"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Credit Days</label>
          <input
            type="number"
            name="credit_days"
            value={formData.credit_days}
            onChange={handleChange}
            min="0"
            className="w-full p-1.5 text-sm border rounded"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium mb-1">Opening Balance (₹)</label>
        <input
          type="number"
          name="opening_balance"
          value={formData.opening_balance}
          onChange={handleChange}
          className="w-full p-1.5 text-sm border rounded"
        />
      </div>

      <div className="flex gap-2 justify-end pt-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">
          Add Customer
        </Button>
      </div>
    </form>
  );
};

export default InvoiceStep;









