/**
 * Canonical Four-Firm Configuration across Mangalvar Peth & Tarabai Park branches.
 * Note: "Shubham Academy" operates separately under BOTH branches and is always
 * distinguished by its unique firm_code.
 */

export const FIRMS = [
  {
    firm_code: 'SHUBHAM_TUTORIAL_MP',
    firm_name: 'Shubham Tutorial',
    display_name: 'Shubham Tutorial (Mangalwar Peth)',
    branch: 'Mangalvar Peth',
    timing: 'Morning Batch',
    standards: ['11th', '12th'],
    batches: ['PCM', 'PCB', 'PCMB'],
    short_label: 'Shubham Tutorial – MP (Morning)'
  },
  {
    firm_code: 'SHUBHAM_ACADEMY_MP',
    firm_name: 'Shubham Academy',
    display_name: 'Shubham Academy (Mangalwar Peth)',
    branch: 'Mangalvar Peth',
    timing: 'Afternoon Batch',
    standards: ['11th', '12th'],
    batches: ['PCM', 'PCB', 'PCMB'],
    short_label: 'Shubham Academy – MP (Afternoon)'
  },
  {
    firm_code: 'SHUBHAM_COACHING_TP',
    firm_name: 'Shubham Coaching Classes',
    display_name: 'Shubham Coaching Classes (Tarabai Park)',
    branch: 'Tarabai Park',
    timing: 'Regular',
    standards: ['11th'],
    batches: ['PCM', 'PCB', 'PCMB'],
    short_label: 'Shubham Coaching Classes – TP (11th)'
  },
  {
    firm_code: 'SHUBHAM_ACADEMY_TP',
    firm_name: 'Shubham Academy',
    display_name: 'Shubham Academy (Tarabai Park)',
    branch: 'Tarabai Park',
    timing: 'Regular',
    standards: ['12th'],
    batches: ['PCM', 'PCB', 'PCMB'],
    short_label: 'Shubham Academy – TP (12th)'
  }
];

export const getFirmByCode = (firmCode) =>
  FIRMS.find((f) => f.firm_code === firmCode) || null;

export const getFirmsForBranch = (branch) => {
  if (!branch || String(branch).toUpperCase() === 'ALL') return FIRMS;
  const low = String(branch).toLowerCase();
  if (low.includes('mangal')) {
    return FIRMS.filter((f) => f.branch === 'Mangalvar Peth');
  }
  if (low.includes('tarabai')) {
    return FIRMS.filter((f) => f.branch === 'Tarabai Park');
  }
  return FIRMS;
};
