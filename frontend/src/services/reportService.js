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
    const cleanParams = {};
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') cleanParams[k] = v;
    });
    const res = await api.get('/reports/financial/export', {
      params: cleanParams,
      responseType: 'blob'
    });
    const fallbackName = [
      'Shubham',
      cleanParams.firm_code && cleanParams.firm_code !== 'ALL' ? cleanParams.firm_code : null,
      cleanParams.report_type || 'Financial',
      cleanParams.report_period || 'Report'
    ].filter(Boolean).join('_') + '.xlsx';
    return await saveExcelBlobResponse(res, fallbackName);
  },

  downloadReport: (reportId) => {
    const sampleText = `SHUBHAM CLASSES - KOLHAPUR\nOFFICIAL ACADEMY AUDIT REPORT\nReport ID: ${reportId}\nGenerated At: ${new Date().toISOString()}\n\n-- Official Confidential Academy Record --`;
    const blob = new Blob([sampleText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Shubham_Classes_${reportId}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }
};

export default reportService;
