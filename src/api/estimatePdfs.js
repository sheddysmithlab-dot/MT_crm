import { apiRequest, getApiBaseUrl } from '@/api/client';

/** Public download URL customers can open from WhatsApp (always CRM web origin). */
function publicDownloadUrl(token) {
  if (!token) return '';
  const path = `/api/public/estimate-pdfs/${token}`;
  if (typeof window !== 'undefined' && window.location?.origin && !window.electron?.isElectron) {
    return `${window.location.origin}${path}`;
  }
  // Electron / fallback: same host as API
  return `${getApiBaseUrl()}/public/estimate-pdfs/${token}`;
}

/**
 * Save job PDF (estimate / labour_bill / invoice) in CRM DB and return a public download URL.
 */
export async function uploadEstimatePdf({
  filename,
  base64,
  docType = 'estimate',
  vehicleNo,
  partyName,
  estimateId,
  referenceId,
  phone,
}) {
  const data = await apiRequest('/estimate-pdfs', {
    method: 'POST',
    body: {
      filename: filename || 'document.pdf',
      base64,
      doc_type: docType || 'estimate',
      vehicle_no: vehicleNo || null,
      party_name: partyName || null,
      estimate_id: estimateId || null,
      reference_id: referenceId || estimateId || null,
      phone: phone || null,
    },
  });
  return {
    ...data,
    downloadUrl: publicDownloadUrl(data?.token),
  };
}

/** Alias — same upload API for labour bill / invoice. */
export const uploadJobPdf = uploadEstimatePdf;
