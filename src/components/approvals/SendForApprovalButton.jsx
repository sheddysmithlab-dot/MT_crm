import { useState } from 'react';
import { Send } from 'lucide-react';
import { toast } from 'sonner';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { useAuthStore } from '@/store/authManagementStore';
import RecipientSelect from '@/components/approvals/RecipientSelect';
import {
  APPROVAL_PRIORITIES,
  REQUEST_TYPES,
  buildApprovalPayload,
  sendForApproval,
  typeLabel,
} from '@/utils/approvalsModuleHelpers';

/**
 * Soft-mailbox: Send for Approvals next to Save/Print.
 * Pick one or more recipients (user id + branch).
 */
export default function SendForApprovalButton({
  buildPayload,
  label = 'Send for Approvals',
  variant = 'secondary',
  size = 'md',
  className = '',
}) {
  const { user, profile } = useAuthStore();
  const userId = user?.id || profile?.user_id || '';
  const loggedIn = !!(userId || user?.email);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(null);
  const [recipientMode, setRecipientMode] = useState('multi');

  if (!loggedIn) return null;

  const openModal = () => {
    try {
      const partial = typeof buildPayload === 'function' ? buildPayload() || {} : {};
      const base = buildApprovalPayload(partial);
      if (!base.message) {
        base.message = `Please approve: ${typeLabel(base.request_type)}${
          base.vehicle_no ? `\nVehicle: ${base.vehicle_no}` : ''
        }${base.party_name ? `\nParty: ${base.party_name}` : ''}${
          base.amount != null ? `\nAmount: ₹${Number(base.amount).toLocaleString('en-IN')}` : ''
        }`;
      }
      base.recipients = Array.isArray(partial.recipients) ? partial.recipients : [];
      setForm(base);
      setRecipientMode('multi');
      setOpen(true);
    } catch (err) {
      console.error(err);
      setForm(
        buildApprovalPayload({
          request_type: 'general',
          message: 'Please review and approve.',
          recipients: [],
        })
      );
      setOpen(true);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form) return;
    if (!(form.recipients || []).length) {
      toast.error('Select at least one person to send to');
      return;
    }
    setSaving(true);
    try {
      const saved = await sendForApproval({
        ...form,
        recipients: form.recipients || [],
      });
      if (saved) {
        setOpen(false);
        setForm(null);
      }
    } catch (err) {
      console.error(err);
      toast.error(err?.message || 'Approval send failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        className={className}
        onClick={openModal}
        title="Send approval request to selected people (Save/Print stay free)"
      >
        <Send className="h-4 w-4 mr-2" />
        {label}
      </Button>

      <Modal
        isOpen={open && !!form}
        onClose={() => !saving && setOpen(false)}
        title="Send for Approvals"
        size="lg"
      >
        {form && (
          <form onSubmit={submit} className="space-y-3">
            <p className="text-xs text-gray-500">
              Soft mailbox — pick who should receive this. Your Save/Print is not blocked.
            </p>

            <RecipientSelect
              value={form.recipients || []}
              mode={recipientMode}
              excludeUserId={userId}
              onModeChange={setRecipientMode}
              onChange={(rows) => setForm((f) => ({ ...f, recipients: rows }))}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-gray-600">Type</label>
                <select
                  value={form.request_type}
                  onChange={(e) => setForm((f) => ({ ...f, request_type: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
                >
                  {REQUEST_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600">Priority</label>
                <select
                  value={form.priority}
                  onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
                >
                  {APPROVAL_PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Subject *</label>
              <input
                required
                value={form.subject}
                onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Message / Reason *</label>
              <textarea
                required
                rows={4}
                value={form.message}
                onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-gray-600">Amount (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.amount ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600">Vehicle</label>
                <input
                  value={form.vehicle_no || ''}
                  onChange={(e) => setForm((f) => ({ ...f, vehicle_no: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-600">Party</label>
                <input
                  value={form.party_name || ''}
                  onChange={(e) => setForm((f) => ({ ...f, party_name: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" disabled={saving} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                <Send className="h-4 w-4 mr-2" />
                {saving ? 'Sending…' : 'Send'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
