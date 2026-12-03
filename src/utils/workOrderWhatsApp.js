import { html2canvasExport } from '@/utils/printHelpers';
import { toWaPhone } from '@/utils/whatsapp';

const normName = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Phone of the vendor/labour a work order is assigned to. '' when missing or when
 * two records share the same name (never guess who gets the work order). */
export const findWorkerPhone = (name, workOrder, vendors = [], labourers = []) => {
  const list = workOrder === 'Vendor' ? vendors : labourers;
  const key = normName(name);
  if (!key) return '';
  const matches = (Array.isArray(list) ? list : []).filter((p) => normName(p?.name) === key);
  if (matches.length !== 1) return '';
  const phone = matches[0].phone || matches[0].contact_no || matches[0].mobile || '';
  return toWaPhone(phone) ? String(phone) : '';
};

export const workOrderFileName = (vehicleNo, personName) => {
  const clean = (v) => String(v || '').trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return `WorkOrder_${clean(vehicleNo) || 'NA'}_${clean(personName) || 'Person'}.jpg`;
};

/** Renders one work-order section to a JPEG blob. Elements marked
 * data-html2canvas-ignore (buttons, warnings) are left out. */
export const buildSectionJpeg = async (element) => {
  if (!element) throw new Error('Work order section not found');
  const wrapper = document.createElement('div');
  wrapper.style.padding = '40px';
  wrapper.style.backgroundColor = '#ffffff';
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-9999px';
  wrapper.style.top = '0';
  wrapper.style.width = '1000px';
  wrapper.appendChild(element.cloneNode(true));
  document.body.appendChild(wrapper);
  try {
    const canvas = await html2canvasExport(wrapper, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      width: wrapper.scrollWidth,
      height: wrapper.scrollHeight,
    });
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) throw new Error('JPEG could not be created');
    return blob;
  } finally {
    wrapper.remove();
  }
};

export const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
