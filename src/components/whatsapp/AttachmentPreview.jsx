import { useMemo, useState } from 'react';
import {
  Image as ImageIcon,
  Mic,
  FileText,
  Paperclip,
  ExternalLink,
  Download,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';

function normalizeKind(raw) {
  const t = String(raw || 'document').toLowerCase();
  if (t === 'audio') return 'voice';
  if (t === 'document') return 'pdf';
  return t;
}

function kindMeta(kind) {
  const t = normalizeKind(kind);
  if (t === 'image') return { label: 'Image', Icon: ImageIcon, color: 'text-blue-500' };
  if (t === 'voice') return { label: 'Voice', Icon: Mic, color: 'text-violet-500' };
  if (t === 'pdf') return { label: 'PDF', Icon: FileText, color: 'text-rose-500' };
  if (t === 'video') return { label: 'Video', Icon: FileText, color: 'text-amber-500' };
  return { label: 'File', Icon: Paperclip, color: 'text-gray-500' };
}

function buildItems(types = [], files = []) {
  if (Array.isArray(files) && files.length) {
    return files.map((f, i) => ({
      key: f.id || f.vault_id || f.url || `f-${i}`,
      kind: normalizeKind(f.media_kind || f.kind || types[i] || 'document'),
      url: f.url || null,
      name: f.file_name || f.name || f.original_name || `Attachment ${i + 1}`,
      mime: f.mime_type || f.mime || '',
      size: f.file_size || f.size || null,
      expiresAt: f.expires_at || f.expiresAt || null,
      file: f,
    }));
  }
  return (types || []).map((t, i) => ({
    key: `t-${i}-${t}`,
    kind: normalizeKind(t),
    url: null,
    name: `${normalizeKind(t)} attachment`,
    mime: '',
    size: null,
    expiresAt: null,
    file: null,
  }));
}

function AttachmentViewer({ item }) {
  if (!item?.url) {
    return (
      <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900/40 p-8 text-center text-sm text-gray-500">
        File not available — either media was not captured, or it expired after 28 days.
      </div>
    );
  }
  const kind = item.kind;
  const mime = (item.mime || '').toLowerCase();
  if (kind === 'image' || mime.startsWith('image/')) {
    return (
      <div className="rounded-xl overflow-hidden bg-black/5 dark:bg-black/30 border border-gray-200 dark:border-gray-700">
        <img src={item.url} alt={item.name} className="max-h-[60vh] w-full object-contain bg-white dark:bg-dark-card" />
      </div>
    );
  }
  if (kind === 'voice' || mime.startsWith('audio/')) {
    return (
      <div className="rounded-xl border border-violet-200 dark:border-violet-800 bg-violet-50/60 dark:bg-violet-950/30 p-4">
        <audio controls src={item.url} className="w-full">
          Your browser does not support audio.
        </audio>
      </div>
    );
  }
  if (kind === 'video' || mime.startsWith('video/')) {
    return (
      <div className="rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-black">
        <video controls src={item.url} className="max-h-[60vh] w-full" />
      </div>
    );
  }
  if (kind === 'pdf' || mime.includes('pdf')) {
    return (
      <div className="rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card h-[60vh]">
        <iframe title={item.name} src={item.url} className="w-full h-full" />
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-6 text-center space-y-3">
      <Paperclip className="h-8 w-8 mx-auto text-gray-400" />
      <p className="text-sm text-gray-600 dark:text-gray-300">{item.name}</p>
      <a
        href={item.url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-2 text-sm font-semibold text-brand-red hover:underline"
      >
        <Download className="h-4 w-4" /> Open / Download
      </a>
    </div>
  );
}

/** Clickable attachment icons → popup preview (image / voice / PDF). */
export default function AttachmentIcons({ types = [], files = [] }) {
  const items = useMemo(() => buildItems(types, files), [types, files]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  if (!items.length) {
    return <span className="text-gray-300 dark:text-gray-600 text-xs">—</span>;
  }

  const current = items[Math.min(active, items.length - 1)];

  const openAt = (idx) => {
    setActive(idx);
    setOpen(true);
  };

  return (
    <>
      <div className="flex items-center gap-1.5 justify-center">
        {items.slice(0, 4).map((item, i) => {
          const { label, Icon, color } = kindMeta(item.kind);
          return (
            <button
              key={item.key}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openAt(i);
              }}
              title={`${label} — click to preview`}
              className={`inline-flex p-1 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 ${color}`}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}
        {items.length > 4 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openAt(0);
            }}
            className="text-[10px] font-semibold text-gray-500 hover:text-brand-red"
          >
            +{items.length - 4}
          </button>
        )}
      </div>

      <Modal isOpen={open} onClose={() => setOpen(false)} title="Attachments" size="xl">
        <div className="p-4 space-y-4">
          {items.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {items.map((item, i) => {
                const { label, Icon, color } = kindMeta(item.kind);
                const selected = i === active;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActive(i)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                      selected
                        ? 'border-brand-red bg-red-50 text-brand-red dark:bg-red-950/30'
                        : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                    }`}
                  >
                    <Icon className={`h-3.5 w-3.5 ${selected ? 'text-brand-red' : color}`} />
                    {label} {items.length > 1 ? i + 1 : ''}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900 dark:text-dark-text truncate">{current?.name}</p>
              <p className="text-xs text-gray-500 mt-0.5">
                {kindMeta(current?.kind).label}
                {current?.size ? ` · ${(Number(current.size) / 1024).toFixed(0)} KB` : ''}
                {current?.expiresAt ? ` · expires ${String(current.expiresAt).slice(0, 10)}` : current?.url ? ' · kept 28 days' : ''}
              </p>
            </div>
            {current?.url && (
              <a
                href={current.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 shrink-0 text-xs font-semibold text-blue-600 hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open
              </a>
            )}
          </div>

          <AttachmentViewer item={current} />
        </div>
      </Modal>
    </>
  );
}
