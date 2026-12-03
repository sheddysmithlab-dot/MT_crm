import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import useCustomerStore from '@/store/customerStore';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import ConfirmModal from '@/components/ui/ConfirmModal';
import { toast } from 'sonner';
import {
  Trash2, Globe, Phone, MessageCircle, Eye, ChevronDown, Search, Pencil,
} from 'lucide-react';
import headCache, { JOB_FLOW_NAV_STATE } from '@/utils/headCacheManager';

const STATUS_CONFIG = {
    all:    { label: 'All',    color: 'bg-gray-100 text-gray-700 border-gray-300',       badge: 'bg-gray-100 text-gray-600' },
    website:{ label: 'Website', color: 'bg-indigo-100 text-indigo-700 border-indigo-400', badge: 'bg-indigo-100 text-indigo-700' },
    whatsapp:{ label: 'WhatsApp', color: 'bg-emerald-100 text-emerald-700 border-emerald-400', badge: 'bg-emerald-100 text-emerald-700' },
    urgent: { label: 'Urgent', color: 'bg-red-100 text-red-700 border-red-400',           badge: 'bg-red-100 text-red-700' },
    hot:    { label: 'Hot',    color: 'bg-orange-100 text-orange-700 border-orange-400',  badge: 'bg-orange-100 text-orange-700' },
    warm:   { label: 'Warm',   color: 'bg-yellow-100 text-yellow-700 border-yellow-400',  badge: 'bg-yellow-100 text-yellow-700' },
    cool:   { label: 'Cool',   color: 'bg-blue-100 text-blue-700 border-blue-400',        badge: 'bg-blue-100 text-blue-700' },
    won:    { label: 'Won',    color: 'bg-green-100 text-green-700 border-green-400',     badge: 'bg-green-100 text-green-700' },
    lost:   { label: 'Lost',   color: 'bg-gray-200 text-gray-500 border-gray-400',        badge: 'bg-gray-200 text-gray-500' },
};

const STATUS_ACTIVE = {
    all:    'bg-gray-600 text-white border-gray-600',
    website:'bg-indigo-600 text-white border-indigo-600',
    whatsapp:'bg-emerald-600 text-white border-emerald-600',
    urgent: 'bg-red-600 text-white border-red-600',
    hot:    'bg-orange-500 text-white border-orange-500',
    warm:   'bg-yellow-500 text-white border-yellow-500',
    cool:   'bg-blue-600 text-white border-blue-600',
    won:    'bg-green-600 text-white border-green-600',
    lost:   'bg-gray-500 text-white border-gray-500',
};

const QUICK_STATUS_OPTIONS = [
    { value: 'lost', label: 'Lost', className: 'text-gray-600 hover:bg-gray-100' },
    { value: 'won',  label: 'Won',  className: 'text-green-700 hover:bg-green-50' },
    { value: 'hot',  label: 'Hot',  className: 'text-orange-700 hover:bg-orange-50' },
    { value: 'cool', label: 'Cool', className: 'text-blue-700 hover:bg-blue-50' },
];

const isWebsiteLead = (lead) =>
    String(lead?.source || '').toLowerCase() === 'website'
    || String(lead?.notes || '').includes('[Website Estimate Request]');

const isWhatsAppLead = (lead) =>
    ['whatsapp_web', 'whatsapp'].includes(String(lead?.source || '').toLowerCase())
    || String(lead?.notes || '').includes('[WhatsApp Lead]');

const LeadForm = ({ lead, onSave, onCancel }) => {
    const [formData, setFormData] = useState(
        lead || { name: '', phone: '', address: '', company: '', email: '', source: 'website', status: 'hot', notes: '', vehicles: [] }
    );
    const [vehicleInput, setVehicleInput] = useState('');

    useEffect(() => {
        if (lead) {
            setFormData({
                name: '',
                phone: '',
                address: '',
                company: '',
                email: '',
                source: '',
                status: '',
                notes: '',
                vehicles: [],
                ...lead,
            });
        } else {
            setFormData({ name: '', phone: '', address: '', company: '', email: '', source: 'website', status: 'hot', notes: '', vehicles: [] });
        }
    }, [lead]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleAddVehicle = () => {
        if (vehicleInput.trim()) {
            setFormData(prev => ({
                ...prev,
                vehicles: [...(prev.vehicles || []), vehicleInput.trim()]
            }));
            setVehicleInput('');
        }
    };

    const handleRemoveVehicle = (index) => {
        setFormData(prev => ({
            ...prev,
            vehicles: prev.vehicles.filter((_, i) => i !== index)
        }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!formData.name || !formData.phone) {
            toast.error("Lead name and phone are required.");
            return;
        }
        onSave(formData);
    };

    const STATUS_OPTIONS = [
        { value: 'urgent', label: 'Urgent', dot: 'bg-red-500',    active: 'bg-red-600 text-white border-red-600',    inactive: 'border-red-300 text-red-600 hover:bg-red-50' },
        { value: 'hot',    label: 'Hot',    dot: 'bg-orange-500', active: 'bg-orange-500 text-white border-orange-500', inactive: 'border-orange-300 text-orange-600 hover:bg-orange-50' },
        { value: 'warm',   label: 'Warm',   dot: 'bg-yellow-400', active: 'bg-yellow-500 text-white border-yellow-500', inactive: 'border-yellow-300 text-yellow-600 hover:bg-yellow-50' },
        { value: 'cool',   label: 'Cool',   dot: 'bg-blue-500',   active: 'bg-blue-600 text-white border-blue-600',   inactive: 'border-blue-300 text-blue-600 hover:bg-blue-50' },
        { value: 'won',    label: 'Won',    dot: 'bg-green-500',  active: 'bg-green-600 text-white border-green-600',  inactive: 'border-green-300 text-green-600 hover:bg-green-50' },
        { value: 'lost',   label: 'Lost',   dot: 'bg-gray-400',   active: 'bg-gray-500 text-white border-gray-500',   inactive: 'border-gray-300 text-gray-500 hover:bg-gray-50' },
    ];

    const fromWebsite = isWebsiteLead(formData);

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {fromWebsite && (
                <div className="flex items-start gap-2 rounded-lg border border-indigo-200 bg-indigo-50 dark:bg-indigo-950/40 dark:border-indigo-800 px-3 py-2 text-sm text-indigo-800 dark:text-indigo-200">
                    <Globe className="h-4 w-4 mt-0.5 shrink-0" />
                    <div>
                        <p className="font-semibold">Website estimate lead</p>
                        <p className="text-xs opacity-90">Came from malwatrolley.com estimate form. Review notes for work details.</p>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label className="block text-sm font-medium mb-1 dark:text-dark-text">Name *</label>
                    <input type="text" name="name" value={formData.name || ''} onChange={handleChange} className="w-full p-2 border rounded-lg bg-transparent dark:border-gray-600 focus:ring-2 focus:ring-brand-red dark:text-dark-text" required />
                </div>
                <div>
                    <label className="block text-sm font-medium mb-1 dark:text-dark-text">Phone *</label>
                    <div className="flex gap-1">
                        <input type="text" name="phone" value={formData.phone || ''} onChange={handleChange} className="w-full p-2 border rounded-lg bg-transparent dark:border-gray-600 focus:ring-2 focus:ring-brand-red dark:text-dark-text" required />
                        {formData.phone ? (
                            <a
                                href={`tel:${formData.phone}`}
                                className="inline-flex items-center justify-center px-2 rounded-lg border border-green-300 text-green-700 hover:bg-green-50"
                                title="Call"
                            >
                                <Phone className="h-4 w-4" />
                            </a>
                        ) : null}
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label className="block text-sm font-medium mb-1 dark:text-dark-text">Company</label>
                    <input type="text" name="company" value={formData.company || ''} onChange={handleChange} className="w-full p-2 border rounded-lg bg-transparent dark:border-gray-600 focus:ring-2 focus:ring-brand-red dark:text-dark-text" />
                </div>
                <div>
                    <label className="block text-sm font-medium mb-1 dark:text-dark-text">Source</label>
                    <select name="source" value={formData.source || ''} onChange={handleChange} className="w-full p-2 border rounded-lg bg-transparent dark:border-gray-600 focus:ring-2 focus:ring-brand-red dark:text-dark-text">
                        <option value="">Select Source</option>
                        <option value="referral">Referral</option>
                        <option value="website">Website</option>
                        <option value="social_media">Social Media</option>
                        <option value="walk_in">Walk-in</option>
                        <option value="phone">Phone Call</option>
                        <option value="other">Other</option>
                    </select>
                    <p className="mt-1 text-[11px] text-gray-500">
                        WhatsApp leads sirf Settings → WhatsApp Extension se Approve hone ke baad yahan aate hain.
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label className="block text-sm font-medium mb-1 dark:text-dark-text">Email</label>
                    <input type="email" name="email" value={formData.email || ''} onChange={handleChange} className="w-full p-2 border rounded-lg bg-transparent dark:border-gray-600 focus:ring-2 focus:ring-brand-red dark:text-dark-text" />
                </div>
                <div>
                    <label className="block text-sm font-medium mb-1 dark:text-dark-text">City</label>
                    <input type="text" name="city" value={formData.city || ''} onChange={handleChange} className="w-full p-2 border rounded-lg bg-transparent dark:border-gray-600 focus:ring-2 focus:ring-brand-red dark:text-dark-text" />
                </div>
            </div>

            <div>
                <label className="block text-sm font-medium mb-2 dark:text-dark-text">Status</label>
                <div className="flex flex-wrap gap-2">
                    {STATUS_OPTIONS.map(opt => (
                        <button
                            key={opt.value}
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, status: prev.status === opt.value ? '' : opt.value }))}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all ${formData.status === opt.value ? opt.active : opt.inactive}`}
                        >
                            <span className={`w-2 h-2 rounded-full ${formData.status === opt.value ? 'bg-white/80' : opt.dot}`} />
                            {opt.label}
                        </button>
                    ))}
                </div>
            </div>

            <div>
                <label className="block text-sm font-medium mb-1 dark:text-dark-text">Address</label>
                <textarea name="address" value={formData.address || ''} onChange={handleChange} rows="2" className="w-full mt-1 p-2 border rounded-lg bg-transparent dark:border-gray-600 focus:ring-2 focus:ring-brand-red dark:text-dark-text" />
            </div>
            <div>
                <label className="block text-sm font-medium mb-1 dark:text-dark-text">Vehicles</label>
                <div className="flex gap-2">
                    <input
                        type="text"
                        value={vehicleInput}
                        onChange={(e) => setVehicleInput(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddVehicle())}
                        placeholder="Vehicle Number (e.g., MP 09 HH 2550)"
                        className="flex-1 p-2 border rounded-lg bg-transparent dark:border-gray-600 focus:ring-2 focus:ring-brand-red dark:text-dark-text"
                    />
                    <Button type="button" onClick={handleAddVehicle}>Add</Button>
                </div>
                {formData.vehicles && formData.vehicles.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                        {formData.vehicles.map((vehicle, index) => (
                            <span key={index} className="inline-flex items-center gap-1 px-3 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 rounded-full text-sm">
                                {vehicle}
                                <button type="button" onClick={() => handleRemoveVehicle(index)} className="hover:text-red-600">×</button>
                            </span>
                        ))}
                    </div>
                )}
            </div>
            <div>
                <label className="block text-sm font-medium mb-1 dark:text-dark-text">Notes</label>
                <textarea name="notes" value={formData.notes || ''} onChange={handleChange} rows="5" className="w-full mt-1 p-2 border rounded-lg bg-transparent dark:border-gray-600 focus:ring-2 focus:ring-brand-red dark:text-dark-text font-mono text-xs" placeholder="Additional notes about this lead..." />
            </div>
            <div className="flex justify-end space-x-2">
                <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
                <Button type="submit">Save Lead</Button>
            </div>
        </form>
    );
};

const LeadViewModal = ({ lead, onClose, onEstimation }) => {
    if (!lead) return null;
    const statusCfg = STATUS_CONFIG[lead.status];
    const web = isWebsiteLead(lead);
    const wa = !web && isWhatsAppLead(lead);

    return (
        <Modal isOpen={!!lead} onClose={onClose} title="Lead Details">
            <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <div>
                        <p className="text-xs font-semibold uppercase text-gray-500 mb-0.5">Name</p>
                        <p className="font-medium dark:text-dark-text flex items-center gap-1.5">
                            {web ? <Globe className="h-3.5 w-3.5 text-indigo-500" /> : null}
                            {wa ? <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> : null}
                            {lead.name || '—'}
                        </p>
                    </div>
                    <div>
                        <p className="text-xs font-semibold uppercase text-gray-500 mb-0.5">Phone</p>
                        <p className="dark:text-dark-text">{lead.phone || '—'}</p>
                    </div>
                    <div>
                        <p className="text-xs font-semibold uppercase text-gray-500 mb-0.5">Company</p>
                        <p className="dark:text-dark-text">{lead.company || '—'}</p>
                    </div>
                    <div>
                        <p className="text-xs font-semibold uppercase text-gray-500 mb-0.5">Email</p>
                        <p className="dark:text-dark-text">{lead.email || '—'}</p>
                    </div>
                    <div>
                        <p className="text-xs font-semibold uppercase text-gray-500 mb-0.5">Status</p>
                        {statusCfg ? (
                            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${statusCfg.badge}`}>
                                {statusCfg.label}
                            </span>
                        ) : (
                            <span className="text-gray-400">—</span>
                        )}
                    </div>
                    <div>
                        <p className="text-xs font-semibold uppercase text-gray-500 mb-0.5">Source</p>
                        <p className="capitalize dark:text-dark-text">
                            {web ? 'Website' : wa ? 'WhatsApp' : (lead.source || '—')}
                        </p>
                    </div>
                    <div className="sm:col-span-2">
                        <p className="text-xs font-semibold uppercase text-gray-500 mb-0.5">Address</p>
                        <p className="dark:text-dark-text">{lead.address || lead.city || '—'}</p>
                    </div>
                    <div className="sm:col-span-2">
                        <p className="text-xs font-semibold uppercase text-gray-500 mb-0.5">Vehicles</p>
                        {lead.vehicles?.length ? (
                            <div className="flex flex-wrap gap-1">
                                {lead.vehicles.map((v, i) => (
                                    <span key={i} className="px-2 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 rounded text-xs">{v}</span>
                                ))}
                            </div>
                        ) : (
                            <p className="text-gray-400">—</p>
                        )}
                    </div>
                    <div className="sm:col-span-2">
                        <p className="text-xs font-semibold uppercase text-gray-500 mb-0.5">Notes</p>
                        <div className="rounded-lg bg-gray-50 dark:bg-gray-800/60 border dark:border-gray-700 p-3 text-sm whitespace-pre-wrap max-h-40 overflow-y-auto">
                            {lead.notes || <span className="text-gray-400">—</span>}
                        </div>
                    </div>
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t dark:border-gray-700">
                    <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
                    <Button type="button" onClick={() => onEstimation(lead)} className="bg-brand-red hover:bg-red-700">
                        Estimation
                    </Button>
                </div>
            </div>
        </Modal>
    );
};

const LeadActionDropdown = ({ lead, open, onToggle, onStatus, onUpdate, onClose }) => {
    const ref = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const onDoc = (e) => {
            if (ref.current && !ref.current.contains(e.target)) onClose();
        };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, [open, onClose]);

    return (
        <div className="relative inline-block" ref={ref}>
            <button
                type="button"
                onClick={onToggle}
                className="inline-flex items-center gap-0.5 p-1 rounded hover:bg-blue-50 dark:hover:bg-gray-700"
                title="Status / Update"
            >
                <Pencil className="h-4 w-4 text-blue-600" />
                <ChevronDown className="h-3 w-3 text-blue-600" />
            </button>
            {open && (
                <div className="absolute right-0 z-30 mt-1 w-36 rounded-lg border bg-white shadow-lg dark:bg-gray-800 dark:border-gray-600 py-1 text-left">
                    {QUICK_STATUS_OPTIONS.map((opt) => (
                        <button
                            key={opt.value}
                            type="button"
                            onClick={() => onStatus(lead, opt.value)}
                            className={`w-full px-3 py-1.5 text-left text-xs font-semibold ${opt.className} ${lead.status === opt.value ? 'bg-gray-50 dark:bg-gray-700' : ''}`}
                        >
                            {opt.label}
                            {lead.status === opt.value ? ' ✓' : ''}
                        </button>
                    ))}
                    <div className="border-t dark:border-gray-600 my-1" />
                    <button
                        type="button"
                        onClick={() => onUpdate(lead)}
                        className="w-full px-3 py-1.5 text-left text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-gray-700"
                    >
                        Update
                    </button>
                </div>
            )}
        </div>
    );
};

const LeadsTab = () => {
    const navigate = useNavigate();
    const { leads = [], addLead, updateLead, deleteLead } = useCustomerStore();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingLead, setEditingLead] = useState(null);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [leadToDelete, setLeadToDelete] = useState(null);
    const [viewLead, setViewLead] = useState(null);
    const [activeFilter, setActiveFilter] = useState('all');
    const [search, setSearch] = useState('');
    const [openMenuId, setOpenMenuId] = useState(null);

    const statusCounts = useMemo(() => {
        const counts = { all: leads.length, website: 0, whatsapp: 0 };
        Object.keys(STATUS_CONFIG).forEach(s => { if (!['all', 'website', 'whatsapp'].includes(s)) counts[s] = 0; });
        leads.forEach(l => {
            if (isWebsiteLead(l)) counts.website += 1;
            if (isWhatsAppLead(l)) counts.whatsapp += 1;
            if (l.status && counts[l.status] !== undefined) counts[l.status]++;
        });
        return counts;
    }, [leads]);

    const filteredLeads = useMemo(() => {
        let list = leads;
        if (activeFilter === 'website') list = leads.filter(isWebsiteLead);
        else if (activeFilter === 'whatsapp') list = leads.filter(isWhatsAppLead);
        else if (activeFilter !== 'all') list = leads.filter(l => l.status === activeFilter);

        const q = search.trim().toLowerCase();
        if (!q) return list;
        return list.filter((l) => {
            const hay = [
                l.name, l.phone, l.email, l.company, l.source, l.notes, l.address, l.city,
                ...(Array.isArray(l.vehicles) ? l.vehicles : []),
            ].map((v) => String(v || '').toLowerCase()).join(' ');
            return hay.includes(q);
        });
    }, [leads, activeFilter, search]);

    const handleAdd = () => { setEditingLead(null); setIsModalOpen(true); };

    useEffect(() => {
        const openAdd = () => handleAdd();
        window.addEventListener('crm:open-add-lead', openAdd);
        return () => window.removeEventListener('crm:open-add-lead', openAdd);
    }, []);

    const handleEdit = (lead) => {
        setOpenMenuId(null);
        setEditingLead(lead);
        setIsModalOpen(true);
    };

    const handleSave = async (leadData) => {
        try {
            const src = String(leadData?.source || '').toLowerCase();
            if (!editingLead && (src === 'whatsapp_web' || src === 'whatsapp') && !leadData?.fromWaCaptureApprove) {
                toast.error('WhatsApp leads Settings → WhatsApp Extension se Approve karke hi add hote hain');
                return;
            }
            if (editingLead) {
                await updateLead({ ...editingLead, ...leadData });
                toast.success("Lead updated!");
            } else {
                const { fromWaCaptureApprove, ...safe } = leadData || {};
                await addLead(safe);
                toast.success("New lead added!");
            }
            setIsModalOpen(false);
        } catch {
            toast.error("Failed to save lead");
        }
    };

    const handleDelete = (lead) => { setLeadToDelete(lead); setIsDeleteModalOpen(true); };
    const confirmDelete = async () => {
        try {
            await deleteLead(leadToDelete.id);
            toast.success(`Lead "${leadToDelete.name}" deleted.`);
            setIsDeleteModalOpen(false);
            setLeadToDelete(null);
        } catch {
            toast.error("Failed to delete lead");
        }
    };

    const handleQuickStatus = async (lead, status) => {
        setOpenMenuId(null);
        if (lead.status === status) return;
        try {
            await updateLead({ ...lead, status });
            toast.success(`Status → ${STATUS_CONFIG[status]?.label || status}`);
        } catch {
            toast.error('Status update failed');
        }
    };

    const handleEstimation = (lead) => {
        const vehicleNo = Array.isArray(lead.vehicles) && lead.vehicles.length
            ? String(lead.vehicles[0] || '').trim()
            : '';
        const ctx = {
            vehicleNo,
            partyName: lead.name || '',
            contactNo: lead.phone || '',
            phone: lead.phone || '',
            address: lead.address || lead.city || '',
            gstNumber: lead.gst_number || lead.gstNumber || '',
            date: new Date().toISOString().split('T')[0],
            fromLeadId: lead.id,
            leadPrefill: true,
        };
        try {
            localStorage.removeItem('estimateContext');
            localStorage.removeItem('estimateAdvancePayment');
            localStorage.removeItem('estimateDiscount');
            localStorage.removeItem('estimateRoundOff');
        } catch {}
        headCache.setJobsContext(ctx);
        try {
            localStorage.setItem('jobsContext', JSON.stringify(ctx));
        } catch {}
        setViewLead(null);
        toast.success('Opening Inspection with lead details…');
        navigate('/jobs?step=inspection', { state: { ...JOB_FLOW_NAV_STATE, leadPrefill: true } });
    };

    const inputCls = 'p-2 border rounded-md text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-dark-text';

    return (
        <div className="space-y-3">
            <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingLead ? "Edit Lead" : "Add New Lead"}>
                <LeadForm lead={editingLead} onSave={handleSave} onCancel={() => setIsModalOpen(false)} />
            </Modal>
            <ConfirmModal
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                onConfirm={confirmDelete}
                title="Delete Lead"
                message={`Are you sure you want to delete ${leadToDelete?.name}? This action cannot be undone.`}
            />
            <LeadViewModal
                lead={viewLead}
                onClose={() => setViewLead(null)}
                onEstimation={handleEstimation}
            />

            <div className="flex flex-wrap gap-1.5">
                {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
                    const isActive = activeFilter === key;
                    return (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setActiveFilter(key)}
                            className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${isActive ? STATUS_ACTIVE[key] : cfg.color}`}
                        >
                            {cfg.label}
                            <span className={`ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isActive ? 'bg-white/20' : 'bg-white/60'}`}>
                                {statusCounts[key] ?? 0}
                            </span>
                        </button>
                    );
                })}
            </div>

            <div className="relative max-w-md">
                <Search className="h-4 w-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                    className={`${inputCls} w-full pl-8`}
                    placeholder="Search name, phone, notes…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
            </div>

            <div className="overflow-x-auto rounded-lg border dark:border-gray-700">
                <table className="w-full text-sm dark:text-dark-text-secondary">
                    <thead className="bg-gray-50 dark:bg-gray-700 text-left">
                        <tr>
                            <th className="px-2 py-2">Name</th>
                            <th className="px-2 py-2">Phone</th>
                            <th className="px-2 py-2">Notes</th>
                            <th className="px-2 py-2">Source</th>
                            <th className="px-2 py-2">Status</th>
                            <th className="px-2 py-2 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredLeads.length > 0 ? filteredLeads.map(lead => {
                            const statusCfg = STATUS_CONFIG[lead.status] || null;
                            const web = isWebsiteLead(lead);
                            const wa = !web && isWhatsAppLead(lead);
                            return (
                                <tr key={lead.id} className="border-t dark:border-gray-700 even:bg-gray-50 dark:even:bg-gray-800/50">
                                    <td className="px-2 py-2 font-medium dark:text-dark-text">
                                        <div className="flex items-center gap-1.5">
                                            {web ? <Globe className="h-3.5 w-3.5 text-indigo-500 shrink-0" title="Website lead" /> : null}
                                            {wa ? <MessageCircle className="h-3.5 w-3.5 text-emerald-600 shrink-0" title="WhatsApp lead" /> : null}
                                            <span>{lead.name}</span>
                                        </div>
                                        {lead.company ? (
                                            <p className="text-[11px] text-gray-500 font-normal mt-0.5">{lead.company}</p>
                                        ) : null}
                                    </td>
                                    <td className="px-2 py-2 whitespace-nowrap">{lead.phone || '—'}</td>
                                    <td className="px-2 py-2 max-w-[280px]">
                                        <p className="line-clamp-2" title={lead.notes || ''}>
                                            {lead.notes || <span className="text-gray-400">—</span>}
                                        </p>
                                    </td>
                                    <td className="px-2 py-2">
                                        {web ? (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                                                Website
                                            </span>
                                        ) : wa ? (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                                                WhatsApp
                                            </span>
                                        ) : (
                                            <span className="capitalize">{lead.source || '—'}</span>
                                        )}
                                    </td>
                                    <td className="px-2 py-2">
                                        {statusCfg ? (
                                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusCfg.badge}`}>
                                                {statusCfg.label}
                                            </span>
                                        ) : (
                                            <span className="text-gray-400 text-xs">—</span>
                                        )}
                                    </td>
                                    <td className="px-2 py-2 text-right whitespace-nowrap space-x-1">
                                        <button
                                            type="button"
                                            onClick={() => setViewLead(lead)}
                                            className="p-1 rounded hover:bg-blue-50 dark:hover:bg-gray-700"
                                            title="View"
                                        >
                                            <Eye className="h-4 w-4 text-blue-600" />
                                        </button>
                                        <LeadActionDropdown
                                            lead={lead}
                                            open={openMenuId === lead.id}
                                            onToggle={() => setOpenMenuId(openMenuId === lead.id ? null : lead.id)}
                                            onClose={() => setOpenMenuId(null)}
                                            onStatus={handleQuickStatus}
                                            onUpdate={handleEdit}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => handleDelete(lead)}
                                            className="p-1 rounded hover:bg-red-50 dark:hover:bg-gray-700"
                                            title="Delete"
                                        >
                                            <Trash2 className="h-4 w-4 text-red-500" />
                                        </button>
                                    </td>
                                </tr>
                            );
                        }) : (
                            <tr>
                                <td colSpan={6} className="text-center p-8 text-gray-500 dark:text-dark-text-secondary">
                                    <p>
                                        {search.trim()
                                            ? 'No leads match your search.'
                                            : activeFilter === 'all'
                                                ? 'No leads found.'
                                                : activeFilter === 'website'
                                                    ? 'No website leads yet.'
                                                    : activeFilter === 'whatsapp'
                                                        ? 'No WhatsApp leads yet.'
                                                        : `No ${STATUS_CONFIG[activeFilter]?.label} leads.`}
                                    </p>
                                    {activeFilter === 'all' && !search.trim() && (
                                        <p className="text-xs mt-1">Click &quot;Add New Leads&quot; to get started — website estimate form also creates leads here.</p>
                                    )}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default LeadsTab;
