import api from './api';

const EXCEL_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function saveExcelBlobResponse(res, fallbackFilename) {
  const data = res?.data;
  const contentType = String(res?.headers?.['content-type'] || data?.type || '').toLowerCase();

  if (data instanceof Blob) {
    if (contentType.includes('application/json') || contentType.includes('text/html')) {
      const txt = await data.text().catch(() => '');
      let msg = 'Failed to export Excel file.';
      try {
        const parsed = JSON.parse(txt);
        if (parsed?.detail) msg = parsed.detail;
      } catch (_) { }
      throw new Error(msg);
    }
    if (data.size === 0) {
      throw new Error('Generated Excel file is empty.');
    }
  }

  const disposition = res?.headers?.['content-disposition'] || '';
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";\n]+)/i);
  const filename = match ? decodeURIComponent(match[1].replace(/["']/g, '').trim()) : fallbackFilename;

  const blob = new Blob([data], { type: EXCEL_MIME });
  if (typeof window !== 'undefined' && window.navigator && typeof window.navigator.msSaveOrOpenBlob === 'function') {
    window.navigator.msSaveOrOpenBlob(blob, filename);
    return filename;
  }

  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();

  // Defer cleanup so Chromium/Edge finishes reading the Blob before URL revocation
  setTimeout(() => {
    try {
      if (link.parentNode) link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (_) { }
  }, 10000);

  return filename;
}

async function triggerTicketDownload(kind, params = {}) {
  const cleanParams = {};
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') cleanParams[k] = v;
  });
  const res = await api.post('/reports/export-ticket', { kind, params: cleanParams });
  const { ticket, filename, download_path } = res.data || {};
  if (!ticket || !download_path) {
    throw new Error('Server did not return a download link.');
  }
  const baseUrl = (api.defaults.baseURL || '/api').replace(/\/+$/, '');
  const fullUrl = `${baseUrl}${download_path}`;

  // Publish last download link so UI can show a manual clickable anchor fallback
  try {
    window.dispatchEvent(new CustomEvent('sa:last-download', { detail: { filename, url: fullUrl } }));
  } catch (_) {}

  // Genuine native Content-Disposition: attachment navigation — stays on the current
  // page and bypasses Edge/Chrome blob: URL & user-gesture download restrictions.
  const iframe = document.createElement('iframe');
  iframe.style.display = 'none';
  iframe.src = fullUrl;
  document.body.appendChild(iframe);
  setTimeout(() => {
    try {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    } catch (_) {}
  }, 30000);

  return filename;
}

export const reportService = {
  getSummary: async (branch = null) => {
    try {
      const params = branch ? { branch } : {};
      const res = await api.get('/reports', { params });
      return res.data;
    } catch (err) {
      console.warn('Could not fetch backend report summary:', err);
      return null;
    }
  },

  getAll: async () => {
    try {
      const res = await api.get('/reports');
      if (Array.isArray(res.data)) {
        return res.data;
      }
      return [];
    } catch {
      return [];
    }
  },

  generateReport: async (reportData) => {
    try {
      const res = await api.post('/reports/generate', reportData);
      return res.data;
    } catch (err) {
      throw err;
    }
  },

  downloadBackendExcel: async (module = 'students', branch = null) => {
    try {
      const params = { module };
      if (branch) params.branch = branch;
      const res = await api.get('/reports/export/excel', {
        params,
        responseType: 'blob'
      });
      await saveExcelBlobResponse(res, `Shubham_Classes_Kolhapur_${module.toUpperCase()}_Report.xlsx`);
      return true;
    } catch (err) {
      console.error('Failed to download backend excel:', err);
      throw err;
    }
  },

  getFirmFinancialReport: async (params = {}) => {
    const cleanParams = {};
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') cleanParams[k] = v;
    });
    const res = await api.get('/reports/financial', { params: cleanParams });
    return res.data;
  },

  downloadFirmFinancialExcel: async (params = {}) => {
    return await triggerTicketDownload('financial', params);
  },

  downloadFirmFinancialZip: async (params = {}) => {
    return await triggerTicketDownload('financial_zip', params);
  },

  getStudentsByFirmReport: async (params = {}) => {
    const cleanParams = {};
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') cleanParams[k] = v;
    });
    const res = await api.get('/reports/students-by-firm', { params: cleanParams });
    return res.data;
  },

  downloadStudentsByFirmExcel: async (params = {}) => {
    return await triggerTicketDownload('students_by_firm', params);
  },

  downloadStudentsByFirmZip: async (params = {}) => {
    return await triggerTicketDownload('students_by_firm_zip', params);
  },

  downloadReport: async (reportId, fallbackParams = {}) => {
    // Download a real formatted Excel (.xlsx) workbook instead of plain .txt
    return await reportService.downloadFirmFinancialExcel({
      report_period: fallbackParams.report_period || 'monthly',
      month: fallbackParams.month,
      year: fallbackParams.year || new Date().getFullYear(),
      branch: fallbackParams.branch || 'ALL',
      report_type: fallbackParams.report_type || 'consolidated'
    });
  }
};

export default reportService;
