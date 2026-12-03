/**
 * Client-side image helpers for inspection / uploads.
 * No business-logic changes — compress, thumbnail, lazy display helpers.
 */

const DEFAULT_MAX_EDGE = 1600;
const DEFAULT_QUALITY = 0.72;
const THUMB_EDGE = 320;

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

function drawScaled(img, maxEdge) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, cw, ch);
  return canvas;
}

/**
 * Compress an image File before upload. Returns a new File (JPEG/WebP).
 */
export async function compressImageFile(file, options = {}) {
  if (!file || !file.type?.startsWith('image/')) return file;
  const maxEdge = options.maxEdge ?? DEFAULT_MAX_EDGE;
  const quality = options.quality ?? DEFAULT_QUALITY;
  const preferWebp = options.webp !== false;
  try {
    const img = await loadImageFromFile(file);
    const canvas = drawScaled(img, maxEdge);
    const type = preferWebp && canvas.toDataURL('image/webp').startsWith('data:image/webp')
      ? 'image/webp'
      : 'image/jpeg';
    const blob = await canvasToBlob(canvas, type, quality);
    if (!blob) return file;
    const ext = type === 'image/webp' ? 'webp' : 'jpg';
    const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.' + ext;
    return new File([blob], name, { type, lastModified: Date.now() });
  } catch {
    return file;
  }
}

/**
 * Generate a small data-URL thumbnail for list previews.
 */
export async function createThumbnailDataUrl(fileOrBlob, maxEdge = THUMB_EDGE) {
  try {
    const file =
      fileOrBlob instanceof File
        ? fileOrBlob
        : new File([fileOrBlob], 'thumb.jpg', { type: fileOrBlob.type || 'image/jpeg' });
    const img = await loadImageFromFile(file);
    const canvas = drawScaled(img, maxEdge);
    return canvas.toDataURL('image/jpeg', 0.6);
  } catch {
    return null;
  }
}

/**
 * Compress many files in parallel (bounded concurrency).
 */
export async function compressImagesParallel(files, { concurrency = 3, ...opts } = {}) {
  const list = Array.from(files || []);
  const out = new Array(list.length);
  let idx = 0;
  async function worker() {
    while (idx < list.length) {
      const i = idx;
      idx += 1;
      out[i] = await compressImageFile(list[i], opts);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, list.length) }, () => worker());
  await Promise.all(workers);
  return out;
}

/**
 * Props helper for progressive / lazy img tags.
 */
export function lazyImgProps(src, { alt = '', className = '', thumb } = {}) {
  return {
    src: thumb || src,
    'data-src': src,
    loading: 'lazy',
    decoding: 'async',
    alt,
    className,
    onLoad: (e) => {
      const full = e.currentTarget.getAttribute('data-src');
      if (full && e.currentTarget.src !== full && !thumb) {
        /* already full */
      } else if (full && thumb && e.currentTarget.src !== full) {
        const upgrade = new Image();
        upgrade.onload = () => {
          e.currentTarget.src = full;
        };
        upgrade.src = full;
      }
    },
  };
}

/**
 * Read file as data URL (for local preview before upload).
 */
export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
