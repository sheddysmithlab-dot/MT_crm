import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { ArrowUp, Info, Loader2, Paperclip, X } from 'lucide-react';
import { toast } from 'sonner';
import { dbOperations } from '@/lib/db';
import { useAuthStore } from '@/store/authManagementStore';
import { compressImageFile, fileToDataUrl } from '@/utils/imageOptimize';

const MAX_DATA_URL = 1_400_000;

async function imageFileToPayload(file) {
  const compressed = await compressImageFile(file, { maxEdge: 1280, quality: 0.66, webp: false });
  const dataUrl = await fileToDataUrl(compressed);
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error('Could not read that image.');
  }
  if (dataUrl.length > MAX_DATA_URL) {
    throw new Error('Screenshot is too large. Crop it and try again.');
  }
  return {
    screenshot: dataUrl,
    image_name: compressed.name || file.name || 'screenshot.jpg',
  };
}

const BugReportModal = ({ isOpen, onClose }) => {
  const location = useLocation();
  const { user, profile } = useAuthStore();
  const fileRef = useRef(null);
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [image, setImage] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    setTitle('');
    setDetails('');
    setImage(null);
    setSaving(false);
    return undefined;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onPaste = async (event) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (!item.type?.startsWith('image/')) continue;
        const file = item.getAsFile();
        if (!file) continue;
        event.preventDefault();
        try {
          const next = await imageFileToPayload(file);
          setImage(next);
          toast.success('Screenshot pasted');
        } catch (err) {
          toast.error(err?.message || 'Could not paste screenshot');
        }
        break;
      }
    };
    const onKey = (event) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose, saving]);

  if (!isOpen) return null;

  const pagePath = `${location.pathname}${location.search || ''}`;

  const onPickFile = async (file) => {
    if (!file) return;
    if (!file.type?.startsWith('image/')) {
      toast.error('Only an image or screenshot can be attached');
      return;
    }
    try {
      const next = await imageFileToPayload(file);
      setImage(next);
    } catch (err) {
      toast.error(err?.message || 'Could not read image');
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    const text = details.trim();
    if (!text) {
      toast.error('Problem ki details likhein');
      return;
    }
    setSaving(true);
    try {
      const reporterName =
        profile?.name ||
        profile?.full_name ||
        profile?.fullName ||
        user?.name ||
        user?.username ||
        user?.email ||
        'User';
      await dbOperations.insert('bug_reports', {
        title: title.trim() || text.slice(0, 80),
        details: text,
        page_path: pagePath,
        page_title: document.title || '',
        status: 'open',
        reporter_id: user?.id || profile?.id || '',
        reporter_name: reporterName,
        reporter_role: profile?.role || user?.role || '',
        reporter_email: user?.email || profile?.email || '',
        image_name: image?.image_name || '',
        screenshot: image?.screenshot || '',
      });
      toast.success('Bug report save ho gaya');
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Report save nahi hua');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <form
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
        className="bg-white dark:bg-dark-card rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b dark:border-gray-700">
          <div className="flex items-center gap-2 min-w-0">
            <Info className="h-6 w-6 text-gray-700 dark:text-gray-200 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-brand-dark dark:text-dark-text">Report a problem</h3>
              <p className="text-[11px] text-gray-500 truncate">{pagePath}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600"
            aria-label="Close"
          >
            <X className="h-5 w-5 text-gray-600 dark:text-dark-text-secondary" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <label className="block">
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">Short title</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={180}
              placeholder="Example: Invoice print blank aa raha hai"
              className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-dark-surface px-3 py-2 text-sm text-gray-900 dark:text-dark-text"
            />
          </label>

          <div
            className="rounded-2xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-dark-surface focus-within:border-brand-red focus-within:ring-2 focus-within:ring-brand-red/30"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              onPickFile(event.dataTransfer.files?.[0]);
            }}
          >
            {image?.screenshot ? (
              <div className="px-3 pt-3">
                <div className="relative inline-block">
                  <img
                    src={image.screenshot}
                    alt="Attached screenshot"
                    className="h-16 w-16 object-cover rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-100"
                  />
                  <button
                    type="button"
                    onClick={() => setImage(null)}
                    className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-black/75 text-white text-xs leading-none"
                    aria-label="Remove screenshot"
                  >
                    ×
                  </button>
                </div>
              </div>
            ) : null}
            <textarea
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              required
              rows={3}
              placeholder="Problem likhein. Screenshot yahin paste kar sakte hain."
              onPaste={(event) => {
                const items = event.clipboardData?.items;
                if (!items) return;
                for (const item of items) {
                  if (!item.type?.startsWith('image/')) continue;
                  const file = item.getAsFile();
                  if (!file) continue;
                  event.preventDefault();
                  event.stopPropagation();
                  onPickFile(file);
                  break;
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              className="w-full resize-none border-0 bg-transparent px-3 py-2.5 text-sm text-gray-900 dark:text-dark-text placeholder:text-gray-400 focus:outline-none focus:ring-0"
            />
            <div className="flex items-center justify-between px-2 pb-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={saving}
                className="h-8 w-8 rounded-full text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center justify-center"
                aria-label="Attach photo"
                title="Attach photo"
              >
                <Paperclip className="h-4 w-4" />
              </button>
              <button
                type="submit"
                disabled={saving || !details.trim()}
                className="h-8 w-8 rounded-full bg-brand-red text-white disabled:opacity-40 flex items-center justify-center"
                aria-label="Submit report"
                title="Submit"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                onPickFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </div>
          <p className="text-[11px] text-gray-400">Enter se bhejein. Nayi line ke liye Shift+Enter.</p>
        </div>
      </form>
    </div>,
    document.body
  );
};

export default BugReportModal;
