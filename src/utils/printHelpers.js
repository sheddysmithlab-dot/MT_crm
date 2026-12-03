/**
 * Print / PDF helpers — always render output in white (default) theme,
 * regardless of the user's active UI theme (dark / theme-1…5).
 */

export const THEME_DOM_CLASSES = [
  'dark',
  'light',
  'theme-1',
  'theme-2',
  'theme-3',
  'theme-4',
  'theme-5',
];

/**
 * Snapshot current html theme classes and force light / default (no theme-*).
 * @returns {() => void} restore function
 */
export function beginDefaultPrintTheme() {
  const root = document.documentElement;
  const snapshot = root.className;
  THEME_DOM_CLASSES.forEach((c) => root.classList.remove(c));
  root.classList.add('light');
  root.setAttribute('data-print-theme', 'default');
  return () => {
    root.className = snapshot;
    root.removeAttribute('data-print-theme');
  };
}

/**
 * Run async work while document is forced to white/default theme.
 */
export async function withDefaultPrintTheme(fn) {
  const restore = beginDefaultPrintTheme();
  // Let layout/paint settle so html2canvas sees light computed styles
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  try {
    return await fn();
  } finally {
    restore();
  }
}

/**
 * Strip theme classes on a cloned document (html2canvas onclone).
 */
export function applyDefaultThemeToClone(clonedDoc) {
  if (!clonedDoc?.documentElement) return;
  const html = clonedDoc.documentElement;
  THEME_DOM_CLASSES.forEach((c) => html.classList.remove(c));
  html.classList.add('light');
  if (clonedDoc.body) {
    clonedDoc.body.style.background = '#ffffff';
    clonedDoc.body.style.color = '#111827';
  }
}

/**
 * html2canvas wrapper — always white background + light theme on live DOM + clone.
 */
export async function html2canvasExport(element, options = {}) {
  const html2canvas = (await import('html2canvas')).default;
  const userOnClone = options.onclone;

  return withDefaultPrintTheme(() =>
    html2canvas(element, {
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      ...options,
      onclone: (clonedDoc, el) => {
        applyDefaultThemeToClone(clonedDoc);
        if (typeof userOnClone === 'function') {
          userOnClone(clonedDoc, el);
        }
      },
    })
  );
}

/**
 * Browser print — keep light theme until afterprint.
 */
export function printPageDefaultTheme() {
  const restore = beginDefaultPrintTheme();
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    window.removeEventListener('afterprint', finish);
    restore();
  };
  window.addEventListener('afterprint', finish);
  window.print();
  // Safety if afterprint never fires (some browsers)
  setTimeout(finish, 120000);
}

/**
 * Open print preview using the same template as PDF export
 * Works in both Web (iframe method) and Electron (native print dialog)
 *
 * @param {Object} options - Print configuration
 * @param {string} options.elementId - ID of the element to print (same as PDF template)
 * @param {string} options.title - Document title for print job
 * @param {Object} options.pageSetup - Page size and margins (A4/Letter)
 * @param {boolean} options.printBackground - Whether to print backgrounds (default: true)
 */
export const openPrintPreview = ({
  elementId,
  title = 'Print Document',
  pageSetup = { size: 'A4', orientation: 'portrait', margins: '10mm' },
  printBackground = true,
}) => {
  const element = document.getElementById(elementId);

  if (!element) {
    console.error(`Print element not found: ${elementId}`);
    return false;
  }

  if (window.electron?.print) {
    return printWithElectron(element, { title, pageSetup, printBackground });
  }

  return printWithIframe(element, { title, pageSetup, printBackground });
};

const printWithElectron = (element, { title, pageSetup, printBackground }) => {
  try {
    const content = element.innerHTML;

    window.electron.print.preview(content, {
      title,
      pageSize: pageSetup.size,
      orientation: pageSetup.orientation,
      printBackground,
      margins: pageSetup.margins,
    });

    return true;
  } catch (error) {
    console.error('Electron print failed:', error);
    return printWithIframe(element, { title, pageSetup, printBackground });
  }
};

/**
 * Web print using hidden iframe — always white page (no app theme classes).
 */
const printWithIframe = (element, { title, pageSetup, printBackground }) => {
  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);

    const iframeDoc = iframe.contentWindow.document;

    // Copy styles but strip dark/theme selectors so output stays white default
    const cssText = Array.from(document.styleSheets)
      .map((sheet) => {
        try {
          return Array.from(sheet.cssRules)
            .map((rule) => rule.cssText)
            .join('\n');
        } catch {
          return '';
        }
      })
      .join('\n');

    iframeDoc.open();
    iframeDoc.write(`
      <!DOCTYPE html>
      <html class="light">
        <head>
          <title>${title}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            html, body {
              font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
              color: #111827 !important;
              background: #ffffff !important;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
              padding: 6mm 8mm;
            }
            @page {
              size: ${pageSetup.size} ${pageSetup.orientation};
              margin: ${pageSetup.margins};
            }
            @media print {
              * {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              button, .no-print { display: none !important; }
              .no-break, .print-card, .invoice-item, tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }
              table { page-break-inside: auto; }
              thead { display: table-header-group; }
              tfoot { display: table-footer-group; }
            }
            ${cssText}
          </style>
        </head>
        <body class="light bg-white text-gray-900">
          ${element.innerHTML}
        </body>
      </html>
    `);
    iframeDoc.close();

    iframe.onload = () => {
      setTimeout(() => {
        try {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
          setTimeout(() => {
            document.body.removeChild(iframe);
          }, 1000);
        } catch (error) {
          console.error('Print failed:', error);
          document.body.removeChild(iframe);
        }
      }, 500);
    };

    return true;
  } catch (error) {
    console.error('Print with iframe failed:', error);
    return false;
  }
};

export const setupPrintShortcut = (printHandler) => {
  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
      e.preventDefault();
      printHandler();
    }
  };

  document.addEventListener('keydown', handleKeyDown);
  return () => {
    document.removeEventListener('keydown', handleKeyDown);
  };
};

export const isPrintSupported = () =>
  typeof window !== 'undefined' && (window.electron?.print || window.print);

export const PRINT_PRESETS = {
  invoice: {
    pageSetup: { size: 'A4', orientation: 'portrait', margins: '12mm' },
    printBackground: true,
  },
  estimate: {
    pageSetup: { size: 'A4', orientation: 'portrait', margins: '12mm' },
    printBackground: true,
  },
  jobSheet: {
    pageSetup: { size: 'A4', orientation: 'portrait', margins: '12mm' },
    printBackground: true,
  },
  ledger: {
    pageSetup: { size: 'A4', orientation: 'portrait', margins: '15mm' },
    printBackground: true,
  },
  report: {
    pageSetup: { size: 'A4', orientation: 'landscape', margins: '10mm' },
    printBackground: true,
  },
};

export default {
  openPrintPreview,
  setupPrintShortcut,
  isPrintSupported,
  PRINT_PRESETS,
  html2canvasExport,
  withDefaultPrintTheme,
  printPageDefaultTheme,
  beginDefaultPrintTheme,
};
