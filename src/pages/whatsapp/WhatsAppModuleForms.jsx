import { Plus, Trash2 } from 'lucide-react';
import Button from '@/components/ui/Button';

/** Shared field chrome — matches CRM tab forms (p-2, rounded-lg, focus:ring-brand-red) */
export const fieldCls =
  'w-full p-2 border border-gray-300 rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text focus:ring-2 focus:ring-brand-red focus:border-transparent';
export const labelCls =
  'block text-sm font-medium text-gray-700 dark:text-dark-text-secondary mb-1';
export const thCls =
  'px-2 py-1 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase';
export const cellInput =
  'w-full p-1.5 text-sm border border-gray-300 rounded bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text focus:ring-1 focus:ring-brand-red';

const lineTotal = (qty, rate) => (parseFloat(qty) || 0) * (parseFloat(rate) || 0);

export function LineItemsTable({
  items,
  onChange,
  onAdd,
  onRemove,
  nameKey = 'work',
  nameLabel = 'Work / Item *',
  showUnit = false,
  showCategory = false,
}) {
  const total = items.reduce((s, it) => s + lineTotal(it.qty, it.rate), 0);
  return (
    <div className="space-y-2">
      <div className="border border-gray-300 dark:border-gray-600 rounded-lg overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead>
            <tr className="bg-gray-100 dark:bg-gray-700">
              <th className={thCls} style={{ width: showCategory ? '22%' : '32%' }}>{nameLabel}</th>
              {showCategory && <th className={thCls} style={{ width: '16%' }}>Category</th>}
              <th className={thCls} style={{ width: '12%' }}>Qty *</th>
              {showUnit && <th className={thCls} style={{ width: '12%' }}>Unit</th>}
              <th className={thCls} style={{ width: '14%' }}>Rate *</th>
              <th className={thCls} style={{ width: '12%' }}>Total</th>
              <th className={`${thCls} text-center`} style={{ width: '4%' }}> </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-600">
            {items.map((it) => (
              <tr key={it.id} className="bg-white dark:bg-dark-card">
                <td className="px-2 py-1">
                  <input
                    value={it[nameKey] || ''}
                    onChange={(e) => onChange(it.id, nameKey, e.target.value)}
                    className={cellInput}
                    placeholder={nameLabel.replace(' *', '')}
                  />
                </td>
                {showCategory && (
                  <td className="px-2 py-1">
                    <input
                      value={it.category || ''}
                      onChange={(e) => onChange(it.id, 'category', e.target.value)}
                      className={cellInput}
                      placeholder="Category"
                    />
                  </td>
                )}
                <td className="px-2 py-1">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={it.qty}
                    onChange={(e) => onChange(it.id, 'qty', e.target.value)}
                    className={cellInput}
                  />
                </td>
                {showUnit && (
                  <td className="px-2 py-1">
                    <select
                      value={it.unit || 'pcs'}
                      onChange={(e) => onChange(it.id, 'unit', e.target.value)}
                      className={cellInput}
                    >
                      <option value="pcs">Pieces</option>
                      <option value="kg">Kg</option>
                      <option value="ltr">Liters</option>
                      <option value="mtr">Meters</option>
                      <option value="box">Box</option>
                      <option value="job">Job</option>
                    </select>
                  </td>
                )}
                <td className="px-2 py-1">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={it.rate}
                    onChange={(e) => onChange(it.id, 'rate', e.target.value)}
                    className={`${cellInput} font-semibold text-emerald-700 dark:text-emerald-400`}
                    placeholder="0.00"
                  />
                </td>
                <td className="px-2 py-1">
                  <span className="text-sm font-medium text-gray-900 dark:text-dark-text">
                    ₹{lineTotal(it.qty, it.rate).toFixed(2)}
                  </span>
                </td>
                <td className="px-2 py-1 text-center">
                  <button
                    type="button"
                    onClick={() => onRemove(it.id)}
                    disabled={items.length === 1}
                    className="text-red-600 hover:text-red-800 disabled:opacity-30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button type="button" variant="secondary" onClick={onAdd} className="w-full">
        <Plus className="w-4 h-4 mr-2" /> Add {showCategory ? 'Material' : 'Line'}
      </Button>
      <div className="flex justify-end text-sm font-bold text-gray-800 dark:text-gray-100">
        Total: ₹{total.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
      </div>
    </div>
  );
}

/** Jobs — Estimate / Job Sheet / Inspection / Bill / Invoice style */
export function JobsModuleForm({ form, setForm, items, onItemChange, onAddItem, onRemoveItem, targetPage }) {
  const pageTitle =
    {
      inspection: 'Vehicle Inspection',
      estimate: 'Estimate',
      jobsheet: 'Job Sheet',
      chalan: 'Labour Bill',
      invoice: 'Invoice',
    }[targetPage] || 'Jobs';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
        <div>
          <label className={labelCls}>
            Vehicle No <span className="text-brand-red">*</span>
          </label>
          <input
            type="text"
            value={form.vehicleNo}
            onChange={(e) => setForm((f) => ({ ...f, vehicleNo: e.target.value.toUpperCase() }))}
            className={`${fieldCls} font-mono`}
            placeholder="MP09 AB 4521"
            required
          />
        </div>
        <div>
          <label className={labelCls}>Party / Owner Name *</label>
          <input
            type="text"
            value={form.senderName}
            onChange={(e) => setForm((f) => ({ ...f, senderName: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Contact No</label>
          <input
            type="text"
            value={form.fromNumber}
            onChange={(e) => setForm((f) => ({ ...f, fromNumber: e.target.value }))}
            className={fieldCls}
          />
        </div>
        <div>
          <label className={labelCls}>Date *</label>
          <input
            type="date"
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>GST Number</label>
          <input
            type="text"
            value={form.gstNumber || ''}
            onChange={(e) => setForm((f) => ({ ...f, gstNumber: e.target.value }))}
            className={fieldCls}
            placeholder="Optional"
          />
        </div>
        <div>
          <label className={labelCls}>Assigned Manager</label>
          <input
            type="text"
            value={form.assignedManager || ''}
            onChange={(e) => setForm((f) => ({ ...f, assignedManager: e.target.value }))}
            className={fieldCls}
          />
        </div>
      </div>

      <div>
        <label className={labelCls}>WhatsApp / Work notes</label>
        <textarea
          value={form.message}
          onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
          rows={2}
          className={fieldCls}
        />
      </div>

      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        {pageTitle} — line items
      </p>
      <LineItemsTable
        items={items}
        onChange={onItemChange}
        onAdd={onAddItem}
        onRemove={onRemoveItem}
        nameKey="work"
        nameLabel="Work / Item *"
        showUnit={targetPage === 'jobsheet' || targetPage === 'invoice'}
      />
    </div>
  );
}

/** Accounts — Purchase / Challan style (materials + rate) */
export function AccountsPurchaseStyleForm({ form, setForm, items, onItemChange, onAddItem, onRemoveItem, title }) {
  return (
    <div className="space-y-4">
      <h3 className="text-base font-bold text-gray-900 dark:text-dark-text">{title}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
        <div>
          <label className={labelCls}>Invoice / Doc No</label>
          <input
            type="text"
            value={form.docNo || ''}
            onChange={(e) => setForm((f) => ({ ...f, docNo: e.target.value }))}
            className={fieldCls}
            placeholder="Enter number"
          />
        </div>
        <div>
          <label className={labelCls}>Date *</label>
          <input
            type="date"
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Supplier / Party *</label>
          <input
            type="text"
            value={form.senderName}
            onChange={(e) => setForm((f) => ({ ...f, senderName: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Phone</label>
          <input
            type="text"
            value={form.fromNumber}
            onChange={(e) => setForm((f) => ({ ...f, fromNumber: e.target.value }))}
            className={fieldCls}
          />
        </div>
        <div className="sm:col-span-2">
          <label className={labelCls}>Notes (from WhatsApp)</label>
          <input
            type="text"
            value={form.message}
            onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
            className={fieldCls}
          />
        </div>
      </div>
      <LineItemsTable
        items={items}
        onChange={onItemChange}
        onAdd={onAddItem}
        onRemove={onRemoveItem}
        nameKey="work"
        nameLabel="Material Name *"
        showCategory
        showUnit
      />
    </div>
  );
}

/** Accounts — Voucher style */
export function AccountsVoucherForm({ form, setForm }) {
  return (
    <div className="space-y-4">
      <h3 className="text-base font-bold text-gray-900 dark:text-dark-text">Voucher</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>Voucher Date *</label>
          <input
            type="date"
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Voucher No</label>
          <input
            type="text"
            value={form.docNo || ''}
            onChange={(e) => setForm((f) => ({ ...f, docNo: e.target.value }))}
            className={fieldCls}
            placeholder="Auto / manual"
          />
        </div>
        <div>
          <label className={labelCls}>Payee Type *</label>
          <select
            value={form.payeeType || 'other'}
            onChange={(e) => setForm((f) => ({ ...f, payeeType: e.target.value }))}
            className={fieldCls}
          >
            <option value="vendor">Vendor (Service Provider)</option>
            <option value="labour">Employee (Worker)</option>
            <option value="supplier">Supplier (Material)</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>Payee Name *</label>
          <input
            type="text"
            value={form.senderName}
            onChange={(e) => setForm((f) => ({ ...f, senderName: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Amount *</label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={form.amount || ''}
            onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Payment Mode</label>
          <select
            value={form.paymentMode || 'cash'}
            onChange={(e) => setForm((f) => ({ ...f, paymentMode: e.target.value }))}
            className={fieldCls}
          >
            <option value="cash">Cash</option>
            <option value="bank">Bank</option>
            <option value="cheque">Cheque</option>
            <option value="upi">UPI</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className={labelCls}>Particulars</label>
          <textarea
            value={form.message}
            onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
            rows={3}
            className={fieldCls}
          />
        </div>
      </div>
    </div>
  );
}

/** Accounts — Cash Receipt style */
export function AccountsCashReceiptForm({ form, setForm }) {
  return (
    <div className="space-y-4">
      <h3 className="text-base font-bold text-gray-900 dark:text-dark-text">Cash Receipt</h3>
      <div className="space-y-3">
        <div>
          <label className={labelCls}>Customer Name *</label>
          <input
            type="text"
            value={form.senderName}
            onChange={(e) => setForm((f) => ({ ...f, senderName: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Purpose</label>
          <input
            type="text"
            value={form.message}
            onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
            className={fieldCls}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Payment Type</label>
            <select
              value={form.paymentMode || 'Cash'}
              onChange={(e) => setForm((f) => ({ ...f, paymentMode: e.target.value }))}
              className={fieldCls}
            >
              <option value="Cash">Cash</option>
              <option value="Online">Online</option>
              <option value="Cheque">Cheque</option>
              <option value="UPI">UPI</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Amount (₹) *</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.amount || ''}
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
              className={fieldCls}
              required
            />
          </div>
        </div>
        <div>
          <label className={labelCls}>Date</label>
          <input
            type="date"
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            className={fieldCls}
          />
        </div>
        <div>
          <label className={labelCls}>Vehicle No (optional)</label>
          <input
            type="text"
            value={form.vehicleNo}
            onChange={(e) => setForm((f) => ({ ...f, vehicleNo: e.target.value.toUpperCase() }))}
            className={`${fieldCls} font-mono`}
          />
        </div>
      </div>
    </div>
  );
}

/** Customer — Lead form style */
export function CustomerLeadForm({ form, setForm }) {
  const STATUS_OPTIONS = [
    { value: 'urgent', label: 'Urgent', active: 'bg-red-600 text-white border-red-600', inactive: 'border-red-300 text-red-600' },
    { value: 'hot', label: 'Hot', active: 'bg-orange-500 text-white border-orange-500', inactive: 'border-orange-300 text-orange-600' },
    { value: 'warm', label: 'Warm', active: 'bg-yellow-500 text-white border-yellow-500', inactive: 'border-yellow-300 text-yellow-600' },
    { value: 'cool', label: 'Cool', active: 'bg-blue-600 text-white border-blue-600', inactive: 'border-blue-300 text-blue-600' },
    { value: 'won', label: 'Won', active: 'bg-green-600 text-white border-green-600', inactive: 'border-green-300 text-green-600' },
    { value: 'lost', label: 'Lost', active: 'bg-gray-500 text-white border-gray-500', inactive: 'border-gray-300 text-gray-500' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-200">
        <div>
          <p className="font-semibold">WhatsApp lead</p>
          <p className="text-xs opacity-90">Pre-filled from capture — edit before submit.</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>Name *</label>
          <input
            type="text"
            value={form.senderName}
            onChange={(e) => setForm((f) => ({ ...f, senderName: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Phone *</label>
          <input
            type="text"
            value={form.fromNumber}
            onChange={(e) => setForm((f) => ({ ...f, fromNumber: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Company</label>
          <input
            type="text"
            value={form.company || ''}
            onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
            className={fieldCls}
          />
        </div>
        <div>
          <label className={labelCls}>Source</label>
          <select
            value={form.source || 'whatsapp'}
            onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}
            className={fieldCls}
          >
            <option value="whatsapp">WhatsApp</option>
            <option value="website">Website</option>
            <option value="referral">Referral</option>
            <option value="walk_in">Walk-in</option>
            <option value="phone">Phone Call</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>Vehicle No</label>
          <input
            type="text"
            value={form.vehicleNo}
            onChange={(e) => setForm((f) => ({ ...f, vehicleNo: e.target.value.toUpperCase() }))}
            className={`${fieldCls} font-mono`}
          />
        </div>
        <div>
          <label className={labelCls}>Date</label>
          <input
            type="date"
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            className={fieldCls}
          />
        </div>
      </div>
      <div>
        <label className={`${labelCls} mb-2`}>Status</label>
        <div className="flex flex-wrap gap-2">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() =>
                setForm((f) => ({
                  ...f,
                  leadStatus: f.leadStatus === opt.value ? '' : opt.value,
                }))
              }
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all ${
                form.leadStatus === opt.value ? opt.active : opt.inactive
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className={labelCls}>Notes</label>
        <textarea
          value={form.message}
          onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
          rows={3}
          className={fieldCls}
        />
      </div>
    </div>
  );
}

/** Customer / Vendor / Supplier / Employee — master details style */
export function PartyDetailsForm({ form, setForm, title, showGst = true, showEmployeeFields = false }) {
  return (
    <div className="space-y-4">
      <h3 className="text-base font-bold text-gray-900 dark:text-dark-text">{title}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>Name *</label>
          <input
            type="text"
            value={form.senderName}
            onChange={(e) => setForm((f) => ({ ...f, senderName: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Phone *</label>
          <input
            type="text"
            value={form.fromNumber}
            onChange={(e) => setForm((f) => ({ ...f, fromNumber: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Company</label>
          <input
            type="text"
            value={form.company || ''}
            onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
            className={fieldCls}
          />
        </div>
        {showGst && (
          <div>
            <label className={labelCls}>GSTIN</label>
            <input
              type="text"
              value={form.gstNumber || ''}
              onChange={(e) => setForm((f) => ({ ...f, gstNumber: e.target.value }))}
              className={fieldCls}
            />
          </div>
        )}
        {showEmployeeFields && (
          <>
            <div>
              <label className={labelCls}>Daily Wage / Rate</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.amount || ''}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                className={fieldCls}
              />
            </div>
            <div>
              <label className={labelCls}>Aadhaar</label>
              <input
                type="text"
                value={form.aadhaar || ''}
                onChange={(e) => setForm((f) => ({ ...f, aadhaar: e.target.value }))}
                className={fieldCls}
              />
            </div>
          </>
        )}
        <div className="sm:col-span-2">
          <label className={labelCls}>Address / Notes</label>
          <textarea
            value={form.message}
            onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
            rows={3}
            className={fieldCls}
          />
        </div>
      </div>
    </div>
  );
}

/** Ledger / attendance style */
export function LedgerEntryForm({ form, setForm, title, showVehicle = false }) {
  return (
    <div className="space-y-4">
      <h3 className="text-base font-bold text-gray-900 dark:text-dark-text">{title}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>Date *</label>
          <input
            type="date"
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Party / Name *</label>
          <input
            type="text"
            value={form.senderName}
            onChange={(e) => setForm((f) => ({ ...f, senderName: e.target.value }))}
            className={fieldCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Amount</label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={form.amount || ''}
            onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
            className={fieldCls}
          />
        </div>
        {showVehicle && (
          <div>
            <label className={labelCls}>Vehicle No</label>
            <input
              type="text"
              value={form.vehicleNo}
              onChange={(e) => setForm((f) => ({ ...f, vehicleNo: e.target.value.toUpperCase() }))}
              className={`${fieldCls} font-mono`}
            />
          </div>
        )}
        <div className="sm:col-span-2">
          <label className={labelCls}>Particulars / Notes</label>
          <textarea
            value={form.message}
            onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
            rows={3}
            className={fieldCls}
          />
        </div>
      </div>
    </div>
  );
}

/** Pick the right module form body */
export function ModuleFormBody({
  moduleName,
  targetPage,
  form,
  setForm,
  items,
  onItemChange,
  onAddItem,
  onRemoveItem,
}) {
  if (moduleName === 'Jobs') {
    return (
      <JobsModuleForm
        form={form}
        setForm={setForm}
        items={items}
        onItemChange={onItemChange}
        onAddItem={onAddItem}
        onRemoveItem={onRemoveItem}
        targetPage={targetPage}
      />
    );
  }

  if (moduleName === 'Accounts') {
    if (targetPage === 'voucher') {
      return <AccountsVoucherForm form={form} setForm={setForm} />;
    }
    if (targetPage === 'cashreceipt') {
      return <AccountsCashReceiptForm form={form} setForm={setForm} />;
    }
    if (targetPage === 'expenses') {
      return <LedgerEntryForm form={form} setForm={setForm} title="Other Expenses" />;
    }
    const titles = {
      purchase: 'Purchase Invoice',
      challan: 'Purchase Challan',
      sellchallan: 'Sell Challan',
    };
    return (
      <AccountsPurchaseStyleForm
        form={form}
        setForm={setForm}
        items={items}
        onItemChange={onItemChange}
        onAddItem={onAddItem}
        onRemoveItem={onRemoveItem}
        title={titles[targetPage] || 'Accounts Document'}
      />
    );
  }

  if (moduleName === 'Customer') {
    if (targetPage === 'leads') return <CustomerLeadForm form={form} setForm={setForm} />;
    if (targetPage === 'ledger') {
      return <LedgerEntryForm form={form} setForm={setForm} title="Customer Ledger" showVehicle />;
    }
    return (
      <PartyDetailsForm form={form} setForm={setForm} title="Customer Details" showGst />
    );
  }

  if (moduleName === 'Vendors') {
    if (targetPage === 'ledger') {
      return <LedgerEntryForm form={form} setForm={setForm} title="Vendor Ledger" />;
    }
    return (
      <PartyDetailsForm form={form} setForm={setForm} title="Vendor Details" showGst />
    );
  }

  if (moduleName === 'Supplier') {
    if (targetPage === 'ledger') {
      return <LedgerEntryForm form={form} setForm={setForm} title="Supplier Ledger" />;
    }
    return (
      <PartyDetailsForm form={form} setForm={setForm} title="Supplier Details" showGst />
    );
  }

  if (moduleName === 'Employee') {
    if (targetPage === 'attendance') {
      return <LedgerEntryForm form={form} setForm={setForm} title="Weekly Attendance / Ledger" />;
    }
    return (
      <PartyDetailsForm
        form={form}
        setForm={setForm}
        title="Employee Details"
        showGst={false}
        showEmployeeFields
      />
    );
  }

  if (moduleName === 'Inventory') {
    return (
      <AccountsPurchaseStyleForm
        form={form}
        setForm={setForm}
        items={items}
        onItemChange={onItemChange}
        onAddItem={onAddItem}
        onRemoveItem={onRemoveItem}
        title={targetPage === 'movements' ? 'Stock Movement' : 'Stock / Inventory'}
      />
    );
  }

  if (moduleName === 'O&M') {
    return <LedgerEntryForm form={form} setForm={setForm} title="O & M Update" showVehicle />;
  }

  if (moduleName === 'Others') {
    return <LedgerEntryForm form={form} setForm={setForm} title="General WhatsApp Note" />;
  }

  return (
    <LedgerEntryForm form={form} setForm={setForm} title={`${moduleName} Entry`} />
  );
}
