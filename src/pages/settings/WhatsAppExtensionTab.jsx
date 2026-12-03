import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageCircle,
  ExternalLink,
  Download,
  Link2,
  RefreshCw,
  Search,
  Eye,
  Check,
  X,
  Puzzle,
  FolderOpen,
  ToggleRight,
  Sparkles,
  Clock,
  Copy,
  Trash2,
  ShieldAlert,
  Wrench,
  Wallet,
  Users,
  Truck,
  Package,
  ClipboardList,
  MoreHorizontal,
  Settings2,
  Bot,
  Image as ImageIcon,
  Mic,
} from 'lucide-react';
import { toast } from 'sonner';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import ConfirmModal from '@/components/ui/ConfirmModal';
import AttachmentIcons from '@/components/whatsapp/AttachmentPreview';
import WhatsAppReviewFlow from '@/pages/whatsapp/WhatsAppReviewFlow';
import {
  getCaptureStatus,
  listInbox,
  listCaptures,
  updateCapture,
  bulkDeleteCaptures,
  createConnectCode,
  listConnectCodes,
  revokeConnectCode,
  getAiSettings,
  saveAiSettings,
  testAiSettings,
  listGroupMaps,
  saveGroupMap,
  processAiQueue,
  isNotReady,
} from '@/api/whatsappCapture';

const AI_LOCAL_KEY = 'malwa_wa_ai_settings_v1';

const AI_PROVIDER_PRESETS = {
  zai: {
    label: 'Z.AI Flash 4.5 (Free)',
    model: 'glm-4.5-flash',
    vision_model: 'glm-4.6v-flash',
    stt_model: 'glm-asr-2512',
    base_url: 'https://api.z.ai/api/paas/v4',
    keyUrl: 'https://z.ai/manage-apikey',
  },
  openai: {
    label: 'OpenAI',
    model: 'gpt-4o-mini',
    vision_model: 'gpt-4o-mini',
    stt_model: 'whisper-1',
    base_url: '',
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  gemini: {
    label: 'Gemini',
    model: 'gemini-2.0-flash',
    vision_model: 'gemini-2.0-flash',
    stt_model: 'browser',
    base_url: '',
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  anthropic: {
    label: 'Anthropic',
    model: 'claude-3-5-haiku-latest',
    vision_model: 'claude-3-5-haiku-latest',
    stt_model: 'browser',
    base_url: '',
    keyUrl: 'https://console.anthropic.com/',
  },
  local: {
    label: 'Local / Ollama',
    model: 'llama3.2',
    vision_model: 'llava',
    stt_model: 'browser',
    base_url: 'http://127.0.0.1:11434/v1',
    keyUrl: '',
  },
};

const WHATSAPP_WEB_URL = 'https://web.whatsapp.com';
const EXTENSION_ZIP_URL = '/extension/malwa-wa-smart.zip?v=2.0.5';
const PAGE_SIZE = 12;

const MODULE_TABS = [
  { id: 'all', label: 'All Messages', icon: MessageCircle, color: 'bg-sky-600' },
  { id: 'Jobs', label: 'Jobs', icon: Wrench, color: 'bg-blue-700' },
  { id: 'Accounts', label: 'Accounts', icon: Wallet, color: 'bg-emerald-600' },
  { id: 'Customer', label: 'Customer', icon: Users, color: 'bg-violet-600' },
  { id: 'Vendors', label: 'Vendors', icon: Truck, color: 'bg-rose-600' },
  { id: 'Inventory', label: 'Inventory', icon: Package, color: 'bg-orange-500' },
  { id: 'O&M', label: 'O&M', icon: ClipboardList, color: 'bg-slate-600' },
  { id: 'Others', label: 'Others', icon: MoreHorizontal, color: 'bg-gray-700' },
];

const GROUP_OPTIONS = ['All Groups', 'Jobs', 'Accounts', 'Customer', 'Vendors', 'Supplier', 'Employee', 'Inventory', 'O&M', 'Announcements'];

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'analyzing', label: 'Analyzing' },
  { value: 'approved', label: 'Processed' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'ignored', label: 'Ignored' },
];

const STATUS_STYLE = {
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  analyzing: 'bg-sky-100 text-sky-800 border-sky-200',
  approved: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  rejected: 'bg-red-100 text-red-800 border-red-200',
  ignored: 'bg-slate-100 text-slate-600 border-slate-200',
};

const MODULE_BADGE = {
  Jobs: 'bg-blue-100 text-blue-800 border-blue-200',
  Accounts: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Customer: 'bg-violet-100 text-violet-800 border-violet-200',
  Vendors: 'bg-rose-100 text-rose-800 border-rose-200',
  Supplier: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  Employee: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  Inventory: 'bg-orange-100 text-orange-800 border-orange-200',
  'O&M': 'bg-slate-100 text-slate-800 border-slate-200',
  Others: 'bg-gray-100 text-gray-700 border-gray-200',
};

/** Matches WhatsApp Community "CRM" groups (image) */
const DEFAULT_GROUP_MAP = [
  { group_name: 'Jobs', target_module: 'jobs', default_page: 'estimate' },
  { group_name: 'Accounts', target_module: 'accounts', default_page: 'purchase' },
  { group_name: 'Customer', target_module: 'customer', default_page: 'leads' },
  { group_name: 'Vendors', target_module: 'vendors', default_page: 'details' },
  { group_name: 'Supplier', target_module: 'supplier', default_page: 'details' },
  { group_name: 'Employee', target_module: 'labour', default_page: 'details' },
  { group_name: 'Announcements', target_module: 'other', default_page: 'inbox' },
  { group_name: 'Inventory', target_module: 'inventory', default_page: 'stock' },
  { group_name: 'O&M', target_module: 'om', default_page: 'overall' },
];

/** Rich sample hub data (image-style) — used when API inbox not ready */
const HUB_SAMPLE = [
  {
    id: 'hub-1',
    capturedAt: '2026-10-26T11:42:00',
    fromNumber: '+91 98270 12345',
    senderName: 'Rafi Khan',
    group: 'Jobs',
    module: 'Jobs',
    vehicleNo: 'MP 09 ZK 7865',
    message: 'Hydraulic jack ka hose change karna hai. Kal subah vehicle le aunga.',
    attachments: ['image'],
    status: 'pending',
  },
  {
    id: 'hub-2',
    capturedAt: '2026-10-26T10:18:00',
    fromNumber: '+91 97550 44821',
    senderName: 'Sahil Patel',
    group: 'Jobs',
    module: 'Jobs',
    vehicleNo: 'MP 04 AB 2211',
    message: 'Body painting complete. Customer photo bhej raha hu.',
    attachments: ['image', 'image'],
    status: 'approved',
  },
  {
    id: 'hub-3',
    capturedAt: '2026-10-26T09:05:00',
    fromNumber: '+91 90000 11122',
    senderName: 'Accounts Desk',
    group: 'Accounts',
    module: 'Accounts',
    vehicleNo: 'MP 09 AB 4521',
    message: 'Payment received ₹1,48,680 against estimate. Receipt photo attached.',
    attachments: ['image', 'pdf'],
    status: 'pending',
  },
  {
    id: 'hub-4',
    capturedAt: '2026-10-25T18:40:00',
    fromNumber: '+91 99887 76655',
    senderName: 'Kavita Sharma',
    group: 'Customer',
    module: 'Customer',
    vehicleNo: 'New vehicle',
    message: 'Accident body repair quotation chahiye. Indore se call karungi.',
    attachments: [],
    status: 'pending',
  },
  {
    id: 'hub-5',
    capturedAt: '2026-10-25T16:22:00',
    fromNumber: '+91 95555 44332',
    senderName: 'Hydraulic Hub',
    group: 'Vendors',
    module: 'Vendors',
    vehicleNo: '—',
    message: 'Jack cylinder rate list updated. Photo attached.',
    attachments: ['image'],
    status: 'pending',
  },
  {
    id: 'hub-6',
    capturedAt: '2026-10-25T14:10:00',
    fromNumber: '+91 93333 22110',
    senderName: 'Apex Steel',
    group: 'Inventory',
    module: 'Inventory',
    vehicleNo: '—',
    message: 'MS plate 12 ton stock me add karo — delivery challan PDF.',
    attachments: ['pdf'],
    status: 'analyzing',
  },
  {
    id: 'hub-7',
    capturedAt: '2026-10-25T12:00:00',
    fromNumber: '+91 91111 00022',
    senderName: 'Floor Supervisor',
    group: 'O&M',
    module: 'O&M',
    vehicleNo: 'MP 09 GH 7788',
    message: 'Hold for material clear. WIP me shift kar do.',
    attachments: ['voice'],
    status: 'pending',
  },
  {
    id: 'hub-8',
    capturedAt: '2026-10-24T19:30:00',
    fromNumber: '+91 98888 77766',
    senderName: 'Unknown',
    group: 'Announcements',
    module: 'Others',
    vehicleNo: '—',
    message: 'Office band — festival holiday notice.',
    attachments: [],
    status: 'ignored',
  },
  {
    id: 'hub-9',
    capturedAt: '2026-10-24T15:12:00',
    fromNumber: '+91 96666 55544',
    senderName: 'Farhan',
    group: 'Customer',
    module: 'Customer',
    vehicleNo: 'MH 12 EF 3344',
    message: 'Tipper body rate? 16 feet.',
    attachments: [],
    status: 'pending',
  },
  {
    id: 'hub-10',
    capturedAt: '2026-10-24T11:45:00',
    fromNumber: '+91 91234 56789',
    senderName: 'Vikas Traders',
    group: 'Accounts',
    module: 'Accounts',
    vehicleNo: '—',
    message: 'Voucher payment done via UPI.',
    attachments: ['image'],
    status: 'approved',
  },
  {
    id: 'hub-11',
    capturedAt: '2026-10-23T17:20:00',
    fromNumber: '+91 98111 22334',
    senderName: 'Suresh',
    group: 'Jobs',
    module: 'Jobs',
    vehicleNo: 'MP 04 CD 8890',
    message: '18 feet trolley estimate chahiye. Voice note me details.',
    attachments: ['voice'],
    status: 'pending',
  },
  {
    id: 'hub-12',
    capturedAt: '2026-10-23T10:05:00',
    fromNumber: '+91 92222 10001',
    senderName: 'Amit',
    group: 'Employee',
    module: 'Others',
    vehicleNo: '—',
    message: 'Aaj late — doctor visit. Attendance note.',
    attachments: [],
    status: 'approved',
  },
];

const formatDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const normalizeRow = (r) => {
  if (r.capturedAt || r.module) return r;
  const moduleGuess =
    r.target_module === 'jobs'
      ? 'Jobs'
      : r.target_module === 'accounts'
        ? 'Accounts'
        : r.target_module === 'customer'
          ? 'Customer'
          : r.target_module === 'vendors'
            ? 'Vendors'
            : r.target_module === 'supplier'
              ? 'Supplier'
              : r.target_module === 'labour'
                ? 'Others'
                : r.target_module === 'inventory'
                  ? 'Inventory'
                  : r.target_module === 'om'
                    ? 'O&M'
                    : r.chat_name || 'Others';
  return {
    id: r.id,
    capturedAt: r.captured_at,
    fromNumber: r.sender_phone,
    senderName: r.sender_name,
    group: r.chat_name || moduleGuess,
    module: moduleGuess,
    vehicleNo: r.vehicle_no || '—',
    message: r.message_text,
    attachments: Array.isArray(r.media) && r.media.length
      ? r.media.map((m) => m.media_kind || 'document')
      : r.media_type && r.media_type !== 'text'
        ? [r.media_type]
        : [],
    mediaFiles: Array.isArray(r.media) ? r.media : [],
    status: r.status === 'approved' ? 'approved' : r.status,
    raw: r,
  };
};

const InstallExtensionModal = ({ isOpen, onClose, live }) => {
  const steps = [
    { icon: Download, title: 'Download', text: 'Extension ki .zip download karke unzip karein.' },
    { icon: ToggleRight, title: 'Developer mode', text: 'chrome://extensions → Developer mode ON.' },
    { icon: FolderOpen, title: 'Load unpacked', text: 'Unzip karke malwa-wa-smart folder Load unpacked se select karein.' },
    { icon: Link2, title: 'Connect', text: 'Connect Extension se code lekar extension Settings me paste karein.' },
  ];
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Install Malwa WA Smart" size="lg">
      <div className="space-y-4">
        <div className="flex gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <p>
            Pehle purani <b>Malwa Smart Lead Capture</b> hatao:
            chrome://extensions → Remove. Phir ye naya <b>Malwa WA Smart v2</b> load karo.
          </p>
        </div>
        <ol className="space-y-3">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <div className="h-9 w-9 rounded-full bg-green-100 text-green-700 flex items-center justify-center">
                <s.icon className="h-4 w-4" />
              </div>
              <div>
                <p className="font-semibold">{i + 1}. {s.title}</p>
                <p className="text-sm text-gray-600">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <a href={EXTENSION_ZIP_URL} className="inline-flex items-center gap-2 text-brand-red font-semibold text-sm">
          <Download className="h-4 w-4" /> Download Malwa WA Smart ZIP
        </a>
      </div>
    </Modal>
  );
};

const ConnectModal = ({ isOpen, onClose }) => {
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [tokens, setTokens] = useState([]);

  const load = useCallback(async () => {
    try {
      const res = await listConnectCodes();
      setTokens(res?.items || []);
    } catch {
      setTokens([]);
    }
  }, []);

  useEffect(() => {
    if (isOpen) load();
  }, [isOpen, load]);

  const generate = async () => {
    setBusy(true);
    try {
      const res = await createConnectCode();
      setCode(res?.token || '');
      toast.success('Connect code ready');
      load();
    } catch (e) {
      toast.error(e?.message || 'Code generate nahi hua');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Connect Extension" size="lg">
      <div className="space-y-4 text-sm">
        <p className="text-gray-600">Naya connect code banayein → extension Settings me paste → Save.</p>
        <Button onClick={generate} disabled={busy}>
          <Link2 className="h-4 w-4 mr-2" /> {busy ? 'Generating…' : 'Generate connect code'}
        </Button>
        {code && (
          <div className="flex gap-2 items-center p-3 rounded-lg bg-gray-50 border">
            <code className="flex-1 text-xs break-all">{code}</code>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                navigator.clipboard?.writeText(code);
                toast.success('Copied');
              }}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
        <div className="border rounded-lg overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-gray-100">
              <tr>
                <th className="px-2 py-1.5 text-left">User</th>
                <th className="px-2 py-1.5 text-left">Hint</th>
                <th className="px-2 py-1.5 text-left">Last used</th>
                <th className="px-2 py-1.5" />
              </tr>
            </thead>
            <tbody>
              {tokens.map((t) => (
                <tr key={t.id} className="border-t">
                  <td className="px-2 py-1.5">{t.user_name || '—'}</td>
                  <td className="px-2 py-1.5 font-mono">…{t.hint}</td>
                  <td className="px-2 py-1.5">{formatDateTime(t.last_used_at)}</td>
                  <td className="px-2 py-1.5 text-right">
                    <button
                      type="button"
                      className="text-red-500"
                      onClick={async () => {
                        await revokeConnectCode(t.id);
                        load();
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {!tokens.length && (
                <tr>
                  <td colSpan={4} className="px-2 py-4 text-center text-gray-400">
                    No active codes
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
};

const ConnectivityModal = ({ live, isOpen, onClose }) => {
  const [ai, setAi] = useState({
    enabled: true,
    provider: 'zai',
    model: 'glm-4.5-flash',
    vision_model: 'glm-4.6v-flash',
    stt_model: 'glm-asr-2512',
    base_url: 'https://api.z.ai/api/paas/v4',
    api_key: '',
    has_api_key: false,
    api_key_hint: '',
    vision_enabled: true,
    stt_enabled: true,
  });
  const [maps, setMaps] = useState(DEFAULT_GROUP_MAP);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  const applyZaiFreePack = () => {
    const p = AI_PROVIDER_PRESETS.zai;
    setAi((a) => ({
      ...a,
      enabled: true,
      provider: 'zai',
      model: p.model,
      vision_model: p.vision_model,
      stt_model: p.stt_model,
      base_url: p.base_url,
      vision_enabled: true,
      stt_enabled: true,
    }));
    toast.success('Z.AI Free pack applied', {
      description: 'Text: glm-4.5-flash · Image: glm-4.6v-flash · Voice: browser (free)',
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    (async () => {
      let loaded = false;
      try {
        const s = await getAiSettings();
        const provider = s.provider || 'zai';
        const preset = AI_PROVIDER_PRESETS[provider] || AI_PROVIDER_PRESETS.zai;
        setAi((prev) => ({
          ...prev,
          enabled: s.enabled !== false,
          provider,
          model: s.model || preset.model,
          vision_model: s.vision_model || preset.vision_model,
          stt_model: s.stt_model || preset.stt_model || 'browser',
          base_url: s.base_url || preset.base_url || '',
          has_api_key: !!s.has_api_key,
          api_key_hint: s.api_key_hint || '',
          vision_enabled: s.vision_enabled !== false,
          stt_enabled: s.stt_enabled !== false,
        }));
        loaded = true;
      } catch {
        /* offline — try local */
      }
      if (!loaded) {
        try {
          const raw = localStorage.getItem(AI_LOCAL_KEY);
          if (raw) setAi((prev) => ({ ...prev, ...JSON.parse(raw), api_key: '' }));
        } catch {
          /* ignore */
        }
      }
      try {
        const g = await listGroupMaps();
        if (g?.items?.length) {
          setMaps(
            g.items.map((m) => ({
              id: m.id,
              group_name: m.group_name,
              target_module: m.target_module,
              default_page: m.default_page,
              is_active: m.is_active,
            }))
          );
        }
      } catch {
        /* keep defaults */
      }
    })();
  }, [isOpen]);

  const saveAi = async () => {
    setBusy(true);
    const payload = {
      enabled: ai.enabled,
      provider: ai.provider,
      model: ai.model,
      vision_model: ai.vision_model,
      stt_model: ai.stt_model,
      base_url: ai.base_url || undefined,
      api_key: ai.api_key || undefined,
      vision_enabled: ai.vision_enabled,
      stt_enabled: ai.stt_enabled,
    };
    try {
      localStorage.setItem(
        AI_LOCAL_KEY,
        JSON.stringify({ ...payload, has_api_key: !!(ai.api_key || ai.has_api_key) })
      );
    } catch {
      /* ignore */
    }
    try {
      await saveAiSettings(payload);
      toast.success(
        ai.provider === 'zai' ? 'AI settings saved (Z.AI ready)' : 'AI settings saved'
      );
      setAi((a) => ({ ...a, api_key: '', has_api_key: !!(a.api_key || a.has_api_key) }));
    } catch (e) {
      toast.message('AI settings saved locally', {
        description: e?.message || 'Backend offline — local pack active; migrate for live save',
      });
    } finally {
      setBusy(false);
    }
  };

  const testAi = async () => {
    setTesting(true);
    try {
      const res = await testAiSettings({
        api_key: ai.api_key || undefined,
        provider: ai.provider,
        model: ai.model,
        base_url: ai.base_url || undefined,
      });
      toast.success('AI connected', { description: res?.reply || 'OK' });
    } catch (e) {
      if (!ai.api_key && !ai.has_api_key) {
        toast.error(
          ai.provider === 'zai' ? 'Pehle Z.AI API key paste karo' : 'Pehle API key paste karo',
          {
            description:
              ai.provider === 'zai'
                ? 'https://z.ai/manage-apikey se free key lo'
                : AI_PROVIDER_PRESETS[ai.provider]?.keyUrl || 'Provider key URL check karo',
          }
        );
      } else {
        toast.error(e?.message || 'Test failed — key / network check karo');
      }
    } finally {
      setTesting(false);
    }
  };

  const persistMaps = async () => {
    setBusy(true);
    try {
      for (const m of maps) {
        await saveGroupMap(
          {
            group_name: m.group_name,
            target_module: m.target_module,
            default_page: m.default_page,
            is_active: m.is_active !== false,
          },
          m.id
        );
      }
      toast.success('Group → module map saved');
    } catch (e) {
      toast.message('Group map preview saved locally', {
        description: e?.message || 'Run migrate_whatsapp_inbox.py for live API',
      });
    } finally {
      setBusy(false);
    }
  };

  const field =
    'w-full h-10 px-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-dark-card text-sm';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="AI Connectivity" size="2xl">
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-sm">
          <Bot className="h-4 w-4 text-brand-red" />
          <span className="text-gray-600 dark:text-gray-300">
            AI analysis + WhatsApp group → CRM module routing
          </span>
          <span
            className={`ml-auto text-xs font-semibold px-2 py-0.5 rounded-full border ${
              live
                ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                : 'text-amber-700 bg-amber-50 border-amber-200'
            }`}
          >
            {live ? 'API live' : 'Offline / sample mode'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
              <Sparkles className="h-4 w-4" /> Connect with AI
              <button
                type="button"
                onClick={applyZaiFreePack}
                className="ml-auto text-xs font-bold px-2.5 py-1 rounded-md bg-emerald-600 text-white hover:bg-emerald-700"
              >
                Use Z.AI Free Pack
              </button>
            </div>
            <p className="text-[11px] text-emerald-950/80 dark:text-emerald-200/80 leading-relaxed">
              Free: text <b>glm-4.5-flash</b>, image OCR <b>glm-4.6v-flash</b>, voice browser or glm-asr-2512.
              Gemini / OpenAI still selectable below if you prefer.
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={ai.enabled}
                onChange={(e) => setAi((a) => ({ ...a, enabled: e.target.checked }))}
              />
              AI analysis enabled (backend silent worker)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-xs font-semibold mb-1">Provider</p>
                <select
                  className={field}
                  value={ai.provider}
                  onChange={(e) => {
                    const provider = e.target.value;
                    const p = AI_PROVIDER_PRESETS[provider] || AI_PROVIDER_PRESETS.zai;
                    setAi((a) => ({
                      ...a,
                      provider,
                      model: p.model,
                      vision_model: p.vision_model,
                      stt_model: p.stt_model,
                      base_url: p.base_url,
                    }));
                  }}
                >
                  {Object.entries(AI_PROVIDER_PRESETS).map(([id, p]) => (
                    <option key={id} value={id}>{p.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <p className="text-xs font-semibold mb-1">Text model</p>
                <select
                  className={field}
                  value={ai.model}
                  onChange={(e) => setAi((a) => ({ ...a, model: e.target.value }))}
                >
                  {ai.provider === 'gemini' ? (
                    <>
                      <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                      <option value="gemini-2.0-flash-lite">gemini-2.0-flash-lite</option>
                      <option value="gemini-1.5-flash">gemini-1.5-flash</option>
                    </>
                  ) : ai.provider === 'zai' ? (
                    <>
                      <option value="glm-4.5-flash">glm-4.5-flash (FREE)</option>
                      <option value="glm-4.7-flash">glm-4.7-flash (FREE)</option>
                      <option value="glm-4.5-air">glm-4.5-air</option>
                      <option value="glm-4.5">glm-4.5</option>
                    </>
                  ) : (
                    <option value={ai.model}>{ai.model}</option>
                  )}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-xs font-semibold mb-1 flex items-center gap-1">
                  <ImageIcon className="h-3 w-3" /> Image / OCR model
                </p>
                <select
                  className={field}
                  value={ai.vision_model}
                  onChange={(e) => setAi((a) => ({ ...a, vision_model: e.target.value }))}
                  disabled={!ai.vision_enabled}
                >
                  {ai.provider === 'gemini' ? (
                    <>
                      <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                      <option value="gemini-1.5-flash">gemini-1.5-flash</option>
                    </>
                  ) : ai.provider === 'zai' ? (
                    <>
                      <option value="glm-4.6v-flash">glm-4.6v-flash (FREE)</option>
                      <option value="glm-4.5v">glm-4.5v</option>
                      <option value="glm-4.6v">glm-4.6v</option>
                    </>
                  ) : (
                    <option value={ai.vision_model}>{ai.vision_model}</option>
                  )}
                </select>
              </div>
              <div>
                <p className="text-xs font-semibold mb-1 flex items-center gap-1">
                  <Mic className="h-3 w-3" /> Voice / STT
                </p>
                <select
                  className={field}
                  value={ai.stt_model}
                  onChange={(e) => setAi((a) => ({ ...a, stt_model: e.target.value }))}
                  disabled={!ai.stt_enabled}
                >
                  <option value="browser">browser Web Speech (FREE)</option>
                  {ai.provider === 'zai' && (
                    <option value="glm-asr-2512">glm-asr-2512 (Z.AI ASR)</option>
                  )}
                  {ai.provider === 'openai' && (
                    <option value="whisper-1">whisper-1</option>
                  )}
                </select>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold mb-1">
                API key{' '}
                {ai.has_api_key && !ai.api_key && (
                  <span className="text-emerald-600 font-normal">(saved …{ai.api_key_hint})</span>
                )}
              </p>
              <input
                type="password"
                className={field}
                placeholder={
                  ai.has_api_key
                    ? '•••••••• (leave blank to keep)'
                    : ai.provider === 'zai'
                      ? 'Paste Z.AI API key'
                      : 'Paste API key'
                }
                value={ai.api_key}
                onChange={(e) => setAi((a) => ({ ...a, api_key: e.target.value }))}
              />
              {AI_PROVIDER_PRESETS[ai.provider]?.keyUrl && (
                <a
                  href={AI_PROVIDER_PRESETS[ai.provider].keyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 mt-1 text-[11px] text-blue-600 hover:underline"
                >
                  {ai.provider === 'zai' ? 'Get free API key' : 'Get API key'}{' '}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={ai.vision_enabled}
                  onChange={(e) => setAi((a) => ({ ...a, vision_enabled: e.target.checked }))}
                />
                Vision / image reading
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={ai.stt_enabled}
                  onChange={(e) => setAi((a) => ({ ...a, stt_enabled: e.target.checked }))}
                />
                Voice reading
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={saveAi} disabled={busy}>
                Save AI settings
              </Button>
              <Button size="sm" variant="secondary" onClick={testAi} disabled={testing || busy}>
                {testing ? 'Testing…' : 'Test connection'}
              </Button>
            </div>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/40 dark:bg-blue-950/20 p-3 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-blue-900 dark:text-blue-200">
              <Link2 className="h-4 w-4" /> Group → Module connectivity
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-400">
              WhatsApp community groups ko CRM modules se map karein. Extension group name se inbox filter karega.
            </p>
            <div className="overflow-x-auto rounded border bg-white dark:bg-dark-card">
              <table className="w-full text-xs">
                <thead className="bg-gray-100 dark:bg-gray-800">
                  <tr>
                    <th className="px-2 py-1.5 text-left">WhatsApp Group</th>
                    <th className="px-2 py-1.5 text-left">CRM Module</th>
                    <th className="px-2 py-1.5 text-left">Default page</th>
                  </tr>
                </thead>
                <tbody>
                  {maps.map((m, idx) => (
                    <tr key={m.group_name + idx} className="border-t dark:border-gray-700">
                      <td className="px-2 py-1.5 font-medium">{m.group_name}</td>
                      <td className="px-2 py-1">
                        <select
                          className={`${field} h-8`}
                          value={m.target_module}
                          onChange={(e) => {
                            const v = e.target.value;
                            setMaps((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, target_module: v } : row))
                            );
                          }}
                        >
                          <option value="jobs">jobs</option>
                          <option value="accounts">accounts</option>
                          <option value="customer">customer</option>
                          <option value="vendors">vendors</option>
                          <option value="supplier">supplier</option>
                          <option value="labour">labour</option>
                          <option value="inventory">inventory</option>
                          <option value="om">om</option>
                          <option value="other">other</option>
                        </select>
                      </td>
                      <td className="px-2 py-1">
                        <input
                          className={`${field} h-8`}
                          value={m.default_page || ''}
                          onChange={(e) => {
                            const v = e.target.value;
                            setMaps((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, default_page: v } : row))
                            );
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button size="sm" variant="secondary" onClick={persistMaps} disabled={busy}>
              Save group maps
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};

const WhatsAppExtensionTab = () => {
  const [mode, setMode] = useState('loading'); // loading | live | pending | denied
  const [status, setStatus] = useState(null);
  const [moduleTab, setModuleTab] = useState('all');
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [groupFilter, setGroupFilter] = useState('All Groups');
  const [statusFilter, setStatusFilter] = useState('all');
  const [applied, setApplied] = useState({
    search: '',
    module: 'All',
    fromDate: '',
    toDate: '',
    group: 'All Groups',
    status: 'all',
  });
  const [autoSync, setAutoSync] = useState(true);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [apiRows, setApiRows] = useState([]);
  const [apiTotal, setApiTotal] = useState(0);
  const [loadingRows, setLoadingRows] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectivityOpen, setConnectivityOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [localStatus, setLocalStatus] = useState({});
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [removedSampleIds, setRemovedSampleIds] = useState(() => new Set());
  const selectAllRef = useRef(null);

  const live = mode === 'live';

  const loadStatus = useCallback(async () => {
    try {
      const s = await getCaptureStatus();
      setStatus(s);
      setMode('live');
    } catch (err) {
      if (err?.status === 403) setMode('denied');
      else setMode('pending');
    }
  }, []);

  const loadRows = useCallback(async () => {
    if (mode !== 'live') return;
    setLoadingRows(true);
    try {
      try {
        await processAiQueue(10);
      } catch {
        /* queue optional */
      }
      const moduleParam =
        moduleTab === 'all'
          ? undefined
          : moduleTab === 'Jobs'
            ? 'jobs'
            : moduleTab === 'Accounts'
              ? 'accounts'
              : moduleTab === 'Customer'
                ? 'customer'
                : moduleTab === 'Vendors'
                  ? 'vendors'
                  : moduleTab === 'Inventory'
                    ? 'inventory'
                    : moduleTab === 'O&M'
                      ? 'om'
                      : moduleTab === 'Others'
                        ? 'unassigned'
                        : undefined;
      let res;
      try {
        res = await listInbox({
          module: moduleParam,
          status: applied.status === 'all' ? '' : applied.status === 'approved' ? 'approved' : applied.status,
          q: applied.search,
          from: applied.fromDate,
          to: applied.toDate,
          skip: page * pageSize,
          limit: pageSize,
        });
      } catch {
        res = await listCaptures({
          status: applied.status === 'all' ? '' : applied.status,
          q: applied.search,
          from: applied.fromDate,
          to: applied.toDate,
          skip: page * pageSize,
          limit: pageSize,
        });
      }
      setApiRows((res?.items || []).map(normalizeRow));
      setApiTotal(res?.total || 0);
    } catch {
      setApiRows([]);
      setApiTotal(0);
    } finally {
      setLoadingRows(false);
    }
  }, [mode, moduleTab, applied, page, pageSize]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  // Near-realtime: poll inbox while Settings → WhatsApp Extension is open
  useEffect(() => {
    if (mode !== 'live') return undefined;
    const t = setInterval(() => {
      loadStatus();
      loadRows();
    }, 8000);
    return () => clearInterval(t);
  }, [mode, loadStatus, loadRows]);

  useEffect(() => {
    setPage(0);
  }, [moduleTab, applied]);

  const sampleFiltered = useMemo(() => {
    const q = applied.search.trim().toLowerCase();
    return HUB_SAMPLE.filter((row) => {
      if (removedSampleIds.has(String(row.id))) return false;
      const status = localStatus[row.id] || row.status;
      if (moduleTab !== 'all' && row.module !== moduleTab) return false;
      if (applied.module !== 'All' && row.module !== applied.module) return false;
      if (applied.group !== 'All Groups' && row.group !== applied.group) return false;
      if (applied.status !== 'all') {
        const want = applied.status === 'approved' ? 'approved' : applied.status;
        if (status !== want) return false;
      }
      if (applied.fromDate && row.capturedAt.slice(0, 10) < applied.fromDate) return false;
      if (applied.toDate && row.capturedAt.slice(0, 10) > applied.toDate) return false;
      if (q) {
        const hay = [row.message, row.vehicleNo, row.fromNumber, row.senderName, row.group]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => String(b.capturedAt).localeCompare(String(a.capturedAt)));
  }, [applied, moduleTab, localStatus, removedSampleIds]);

  const shownRows = live ? apiRows : sampleFiltered.slice(page * pageSize, page * pageSize + pageSize);
  const total = live ? apiTotal : sampleFiltered.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const visibleSelectedCount = shownRows.filter((row) => selectedIds.has(String(row.id))).length;
  const allVisibleSelected = shownRows.length > 0 && visibleSelectedCount === shownRows.length;
  const selectedCount = selectedIds.size;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = visibleSelectedCount > 0 && !allVisibleSelected;
    }
  }, [visibleSelectedCount, allVisibleSelected]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [moduleTab, applied, page, pageSize]);

  const toggleRow = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const key = String(id);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        shownRows.forEach((row) => next.delete(String(row.id)));
      } else {
        shownRows.forEach((row) => next.add(String(row.id)));
      }
      return next;
    });
  };

  const confirmBulkDelete = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0 || bulkDeleting) return;
    setBulkDeleting(true);
    try {
      const backendIds = ids.filter((id) => !String(id).startsWith('hub-'));
      const sampleIds = ids.filter((id) => String(id).startsWith('hub-'));
      if (live && backendIds.length > 0) {
        await bulkDeleteCaptures(backendIds);
      }
      if (sampleIds.length > 0) {
        setRemovedSampleIds((prev) => {
          const next = new Set(prev);
          sampleIds.forEach((id) => next.add(String(id)));
          return next;
        });
      }
      setSelectedIds(new Set());
      setBulkDeleteOpen(false);
      toast.success(`Deleted ${ids.length} message${ids.length !== 1 ? 's' : ''}`);
      if (live) await loadRows();
    } catch (e) {
      toast.error(e?.message || 'Delete failed');
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleSearch = (e) => {
    e?.preventDefault?.();
    setApplied({
      search,
      module: moduleFilter,
      fromDate,
      toDate,
      group: groupFilter,
      status: statusFilter,
    });
  };

  const handleReset = () => {
    setSearch('');
    setModuleFilter('All');
    setFromDate('');
    setToDate('');
    setGroupFilter('All Groups');
    setStatusFilter('all');
    setApplied({
      search: '',
      module: 'All',
      fromDate: '',
      toDate: '',
      group: 'All Groups',
      status: 'all',
    });
  };

  const openReview = (row) => {
    setSelected({
      ...row,
      status: localStatus[row.id] || row.status,
      sender_name: row.senderName,
      sender_phone: row.fromNumber,
      message_text: row.message,
      captured_at: row.capturedAt,
      vehicle_no: row.vehicleNo,
    });
  };

  const confirmReject = async () => {
    try {
      if (live && rejectTarget?.id && !String(rejectTarget.id).startsWith('hub-')) {
        await updateCapture(rejectTarget.id, { status: 'rejected' });
      }
      setLocalStatus((p) => ({ ...p, [rejectTarget.id]: 'rejected' }));
      toast.success('Rejected');
      setRejectTarget(null);
      loadRows();
    } catch (e) {
      toast.error(e?.message || 'Reject failed');
    }
  };

  if (mode === 'denied') {
    return (
      <div className="flex flex-col items-center justify-center text-center gap-2 py-16 text-gray-600">
        <ShieldAlert className="h-10 w-10 text-red-500" />
        <p className="font-semibold">WhatsApp Extension access nahi hai.</p>
      </div>
    );
  }

  const inputCls =
    'w-full h-10 px-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-dark-card text-sm focus:ring-2 focus:ring-brand-red/30 focus:border-brand-red';

  return (
    <div className="space-y-4">
      {/* Header actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-brand-dark dark:text-dark-text flex items-center gap-2">
            <MessageCircle className="h-6 w-6 text-emerald-600" />
            Source Data
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Central hub — all modules · group routing · AI · extension connect
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => window.open(WHATSAPP_WEB_URL, '_blank', 'noopener,noreferrer')}
          >
            <ExternalLink className="h-4 w-4 mr-1" /> WhatsApp Web
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setInstallOpen(true)}>
            <Puzzle className="h-4 w-4 mr-1" /> Install
          </Button>
          <Button size="sm" onClick={() => setConnectOpen(true)} disabled={!live && mode !== 'pending'}>
            <Link2 className="h-4 w-4 mr-1" /> Connect Extension
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setConnectivityOpen(true)}
          >
            <Settings2 className="h-4 w-4 mr-1" /> AI Connectivity
          </Button>
          <button
            type="button"
            onClick={() => {
              loadStatus();
              loadRows();
            }}
            className="inline-flex items-center gap-1 px-3 h-9 rounded-lg border text-sm"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingRows ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs text-gray-600">
        <span className={`h-2 w-2 rounded-full ${live && status?.connected ? 'bg-emerald-500' : 'bg-gray-400'}`} />
        {live && status?.connected ? 'Extension connected' : 'Extension not connected / sample mode'}
        <span className="text-gray-300">|</span>
        Last sync: {live ? formatDateTime(status?.last_sync_at) : '—'}
        {mode === 'pending' && (
          <span className="inline-flex items-center gap-1 text-amber-700">
            <Clock className="h-3 w-3" /> Sample inbox active
          </span>
        )}
      </div>

      {/* Module chips — image style (first viewport) */}
      <div className="flex flex-wrap gap-2">
        {MODULE_TABS.map((tab) => {
          const active = moduleTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setModuleTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold border transition-all ${
                active
                  ? `${tab.color} text-white border-transparent shadow-md`
                  : 'bg-white dark:bg-dark-card text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-gray-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <form
        onSubmit={handleSearch}
        className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card p-3 sm:p-4 shadow-sm"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 items-end">
          <div className="xl:col-span-2">
            <label className="block text-xs font-semibold mb-1">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                className={`${inputCls} pl-9`}
                placeholder="Search message, vehicle no, number..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Module</label>
            <select className={inputCls} value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)}>
              <option value="All">All</option>
              {MODULE_TABS.filter((t) => t.id !== 'all').map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">From Date</label>
            <input type="date" className={inputCls} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">To Date</label>
            <input type="date" className={inputCls} value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Group</label>
            <select className={inputCls} value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
              {GROUP_OPTIONS.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Status</label>
            <select className={inputCls} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="submit" className="bg-brand-red text-white">
            <Search className="h-4 w-4 mr-1" /> Search
          </Button>
          <Button type="button" variant="secondary" onClick={handleReset}>
            <X className="h-4 w-4 mr-1" /> Reset
          </Button>
        </div>
      </form>

      {/* Table header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h3 className="text-base font-bold">WhatsApp Messages (Latest First)</h3>
        <div className="flex items-center gap-3 text-sm flex-wrap justify-end">
          <span className="font-semibold">
            Total: <span className="text-brand-red">{total}</span>
          </span>
          {selectedCount > 0 && (
            <>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-md px-2 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
              >
                Clear selection
              </button>
              <button
                type="button"
                onClick={() => setBulkDeleteOpen(true)}
                disabled={bulkDeleting}
                className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Selected ({selectedCount})
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setAutoSync((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold ${
              autoSync
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                : 'bg-gray-50 text-gray-500 border-gray-300'
            }`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${autoSync ? 'animate-spin' : ''}`} style={autoSync ? { animationDuration: '2.5s' } : undefined} />
            Auto Sync: {autoSync ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-dark-card shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-[1100px] w-full text-sm">
            <thead>
              <tr className="bg-gray-100 dark:bg-gray-800 text-left text-xs font-semibold uppercase text-gray-600">
                <th className="px-3 py-2.5 w-10">#</th>
                <th className="px-3 py-2.5">Date &amp; Time</th>
                <th className="px-3 py-2.5">From Number</th>
                <th className="px-3 py-2.5">Sender Name</th>
                <th className="px-3 py-2.5">Group / Module</th>
                <th className="px-3 py-2.5">Vehicle No</th>
                <th className="px-3 py-2.5 min-w-[200px]">Message</th>
                <th className="px-3 py-2.5 text-center">Attachments</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-center whitespace-nowrap">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none normal-case">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleAllVisible}
                      disabled={shownRows.length === 0}
                      title="Select all"
                      className="h-3.5 w-3.5 cursor-pointer accent-red-600"
                    />
                    <span className="uppercase">Actions</span>
                  </label>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {mode === 'loading' || loadingRows ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-gray-400">
                    Loading…
                  </td>
                </tr>
              ) : shownRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-gray-400">
                    No messages for this filter.
                  </td>
                </tr>
              ) : (
                shownRows.map((row, idx) => {
                  const st = localStatus[row.id] || row.status;
                  const statusLabel = st === 'approved' ? 'Processed' : st;
                  const isChecked = selectedIds.has(String(row.id));
                  return (
                    <tr
                      key={row.id}
                      className={`hover:bg-sky-50/40 dark:hover:bg-sky-950/20 ${
                        isChecked ? 'bg-red-50/50 dark:bg-red-950/20' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5 text-gray-500">{page * pageSize + idx + 1}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{formatDateTime(row.capturedAt)}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-medium">{row.fromNumber}</td>
                      <td className="px-3 py-2.5">{row.senderName}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md text-xs font-semibold border ${
                            MODULE_BADGE[row.module] || MODULE_BADGE.Others
                          }`}
                        >
                          {row.group} / {row.module}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap">
                        {row.vehicleNo || '—'}
                      </td>
                      <td className="px-3 py-2.5 max-w-xs">
                        <span className="line-clamp-2" title={row.message}>{row.message}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <AttachmentIcons types={row.attachments} files={row.mediaFiles || row.raw?.media} />
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-bold capitalize ${
                            STATUS_STYLE[st] || STATUS_STYLE.ignored
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="inline-flex items-center justify-center gap-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleRow(row.id)}
                            title="Select for bulk delete"
                            className="h-3.5 w-3.5 cursor-pointer accent-red-600"
                          />
                          <button
                            type="button"
                            className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50"
                            title="View / Edit"
                            onClick={() => openReview(row)}
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                            title="Review & Submit"
                            onClick={() => openReview(row)}
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50"
                            title="Reject"
                            onClick={() => setRejectTarget(row)}
                          >
                            <X className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                            title="Delete (server)"
                            onClick={() => {
                              setSelectedIds(new Set([String(row.id)]));
                              setBulkDeleteOpen(true);
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 border-t text-xs text-gray-500">
          <span>
            Showing {total === 0 ? 0 : page * pageSize + 1} to {Math.min((page + 1) * pageSize, total)} of{' '}
            {total} records
          </span>
          <div className="flex items-center gap-2">
            <select
              className="h-8 rounded border px-2 text-xs"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(0);
              }}
            >
              {[12, 25, 50].map((n) => (
                <option key={n} value={n}>
                  {n} / page
                </option>
              ))}
            </select>
            <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              Prev
            </Button>
            <span>
              {page + 1} / {pageCount}
            </span>
            <Button
              size="sm"
              variant="secondary"
              disabled={page + 1 >= pageCount}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      <InstallExtensionModal isOpen={installOpen} onClose={() => setInstallOpen(false)} live={live} />
      <ConnectModal isOpen={connectOpen} onClose={() => { setConnectOpen(false); loadStatus(); }} />
      <ConnectivityModal
        live={live}
        isOpen={connectivityOpen}
        onClose={() => setConnectivityOpen(false)}
      />

      {selected && (
        <WhatsAppReviewFlow
          key={selected.id}
          row={selected}
          moduleName={
            selected.module === 'O&M'
              ? 'O&M'
              : selected.module === 'Inventory'
                ? 'Inventory'
                : selected.module === 'Others'
                  ? 'Others'
                  : selected.module || 'Jobs'
          }
          open
          onClose={() => setSelected(null)}
          onRejected={(r) => {
            if (r?.id) setLocalStatus((p) => ({ ...p, [r.id]: 'rejected' }));
          }}
          onSubmitted={(payload) => {
            if (payload?.sourceId) setLocalStatus((p) => ({ ...p, [payload.sourceId]: 'approved' }));
            loadRows();
          }}
        />
      )}

      <ConfirmModal
        isOpen={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        onConfirm={confirmReject}
        title="Reject message"
        message={`Reject this WhatsApp message from ${rejectTarget?.senderName || ''}?`}
      />

      <ConfirmModal
        isOpen={bulkDeleteOpen}
        onClose={() => {
          if (!bulkDeleting) setBulkDeleteOpen(false);
        }}
        onConfirm={confirmBulkDelete}
        title="Delete selected messages"
        message={
          bulkDeleting
            ? `Deleting ${selectedCount} message${selectedCount !== 1 ? 's' : ''}…`
            : `Permanently delete ${selectedCount} selected WhatsApp message${selectedCount !== 1 ? 's' : ''} from the server? This cannot be undone.`
        }
      />
    </div>
  );
};

export default WhatsAppExtensionTab;
