import React from 'react';
import { Download, IndianRupee } from 'lucide-react';
import { toast } from 'react-toastify';

export default function SalaryBreakdown({
  breakdown,
  onDownloadReceipt,
  months = [],
  selectedMonth,
  onMonthChange
}) {
  const currentPayPeriod = selectedMonth || breakdown?.payPeriod || 'Current Month';

  const handleDownloadSlip = () => {
    toast.info(`Downloading Salary Slip (${currentPayPeriod})...`);
    setTimeout(() => {
      toast.success('Payslip downloaded successfully!');
    }, 1000);
  };

  const handleDownloadReceipt = () => {
    if (onDownloadReceipt) {
      onDownloadReceipt(selectedMonth);
    } else {
      toast.info(`Downloading Salary Receipt (${currentPayPeriod})...`);
      setTimeout(() => {
        toast.success('Salary receipt downloaded successfully!');
      }, 1000);
    }
  };

  return (
    <>
      <style>{`
        .salary-breakdown-card {
          width: 100%;
          min-width: 0;
          box-sizing: border-box;
          background-color: #ffffff;
          border-radius: 8px;
          border: 1px solid #e5e7eb;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
          padding: 20px 24px;
        }
        .salary-breakdown-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 16px;
          padding-bottom: 14px;
          margin-bottom: 18px;
          border-bottom: 1px solid #e5e7eb;
          flex-wrap: wrap;
        }
        .salary-breakdown-columns {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 28px;
          width: 100%;
          box-sizing: border-box;
        }
        @media (max-width: 767px) {
          .salary-breakdown-card {
            padding: 16px;
          }
          .salary-breakdown-columns {
            grid-template-columns: minmax(0, 1fr);
            gap: 20px;
          }
        }
      `}</style>

      <div className="sa-card salary-breakdown-card">
        {/* Header: Title, Subtitle, Month Dropdown, Download Payslip & Download Monthly Receipt Buttons */}
        <div className="salary-breakdown-header">
          <div className="d-flex align-items-start align-items-sm-center gap-2 min-w-0 w-100 w-lg-auto">
            <IndianRupee size={17} className="text-danger flex-shrink-0 mt-1 mt-sm-0" />
            <div className="min-w-0">
              <h3 className="brand-font fw-bold m-0 text-sa-charcoal" style={{ fontSize: '14.5px', lineHeight: 1.25 }}>
                Salary Breakdown
              </h3>
              <p className="text-sa-muted m-0 mt-0.5" style={{ fontSize: '12px' }}>
                Itemized pay components for {currentPayPeriod}
              </p>
            </div>
          </div>

          <div className="d-flex flex-column flex-sm-row align-items-stretch align-items-sm-center gap-2 flex-wrap w-100 w-lg-auto">
            {/* Months Dropdown List */}
            {months && months.length > 0 && (
              <div className="d-flex align-items-center w-100 w-sm-auto">
                <select
                  value={selectedMonth || ''}
                  onChange={(e) => onMonthChange && onMonthChange(e.target.value)}
                  className="form-select form-select-sm w-100 w-sm-auto"
                  style={{
                    height: '34px',
                    fontSize: '12.5px',
                    borderRadius: '6px',
                    borderColor: '#CBD5E1',
                    color: '#1E293B',
                    fontWeight: 500,
                    backgroundColor: '#FFFFFF',
                    cursor: 'pointer'
                  }}
                  aria-label="Select Billing Month"
                >
                  {months.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={handleDownloadSlip}
              className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center justify-content-center gap-1.5 px-3 rounded-2 fw-medium flex-shrink-0 transition-all w-100 w-sm-auto"
              style={{ fontSize: '12px', height: '34px', borderColor: '#CBD5E1', color: '#475569' }}
              title="Download Payslip"
            >
              <Download size={13} className="flex-shrink-0" />
              <span>Download Payslip</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadReceipt}
              className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center justify-content-center gap-1.5 px-3 rounded-2 fw-medium flex-shrink-0 transition-all w-100 w-sm-auto"
              style={{ fontSize: '12px', height: '34px', borderColor: '#CBD5E1', color: '#475569' }}
              title="Download Monthly Salary Receipt"
            >
              <Download size={13} className="flex-shrink-0" />
              <span>Download Monthly Receipt</span>
            </button>
          </div>
        </div>

        {/* Two-Column Breakdown: Earnings & Additions | Deductions & Taxes */}
        <div className="salary-breakdown-columns">
          {/* Earnings Column */}
          <div className="d-flex flex-column min-w-0">
            <div className="d-flex align-items-center justify-content-between pb-2 mb-1 border-bottom" style={{ borderColor: '#E2E8F0' }}>
              <span className="fw-bold" style={{ fontSize: '13px', color: '#168554', letterSpacing: '0.01em' }}>
                Earnings & Additions
              </span>
            </div>
            <div className="d-flex flex-column" style={{ fontSize: '13px' }}>
              <div className="d-flex justify-content-between align-items-center py-2 border-bottom border-light" style={{ minHeight: '38px' }}>
                <span className="text-sa-charcoal">Basic Salary</span>
                <span className="fw-semibold text-sa-charcoal">₹{breakdown.basicSalary.toLocaleString()}</span>
              </div>
              <div className="d-flex justify-content-between align-items-center py-2 border-bottom border-light" style={{ minHeight: '38px' }}>
                <span className="text-sa-charcoal">Working Hours Pay</span>
                <span className="fw-semibold text-sa-charcoal">₹{breakdown.workingHoursPay.toLocaleString()}</span>
              </div>
              <div className="d-flex justify-content-between align-items-center py-2 border-bottom border-light" style={{ minHeight: '38px' }}>
                <span className="text-sa-charcoal">Overtime / Doubt Sessions</span>
                <span className="fw-semibold text-sa-charcoal">₹{breakdown.overtime.toLocaleString()}</span>
              </div>
              <div className="d-flex justify-content-between align-items-center py-2 border-bottom border-light" style={{ minHeight: '38px' }}>
                <span className="text-sa-charcoal">Other Allowances</span>
                <span className="fw-semibold text-sa-charcoal">₹{breakdown.allowances.toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* Deductions Column */}
          <div className="d-flex flex-column min-w-0">
            <div className="d-flex align-items-center justify-content-between pb-2 mb-1 border-bottom" style={{ borderColor: '#E2E8F0' }}>
              <span className="fw-bold" style={{ fontSize: '13px', color: '#DC2626', letterSpacing: '0.01em' }}>
                Deductions & Taxes
              </span>
            </div>
            <div className="d-flex flex-column" style={{ fontSize: '13px' }}>
              <div className="d-flex justify-content-between align-items-center py-2 border-bottom border-light" style={{ minHeight: '38px' }}>
                <span className="text-sa-charcoal">Professional Tax (PT)</span>
                <span className="fw-semibold text-danger">-₹{breakdown.pt.toLocaleString()}</span>
              </div>
              <div className="d-flex justify-content-between align-items-center py-2 border-bottom border-light" style={{ minHeight: '38px' }}>
                <span className="text-sa-charcoal">Leave Without Pay / Deductions</span>
                <span className="fw-semibold text-danger">-₹{breakdown.otherDeductions.toLocaleString()}</span>
              </div>
              <div className="d-flex justify-content-between align-items-center py-2 border-bottom border-light" style={{ minHeight: '38px' }}>
                <span className="text-sa-charcoal fw-medium">Total Deductions</span>
                <span className="fw-bold text-danger">-₹{breakdown.deductions.toLocaleString()}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Total Net Salary Section */}
        <div
          className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2 mt-4 px-3 py-3 rounded-2"
          style={{ backgroundColor: '#FAF8F5', border: '1px solid #F1ECE4', boxSizing: 'border-box', width: '100%' }}
        >
          <div className="min-w-0">
            <span className="text-sa-charcoal fw-bold d-block brand-font" style={{ fontSize: '13.5px' }}>
              Total Net Salary Payable
            </span>
            <span className="text-sa-muted d-block" style={{ fontSize: '11.5px', marginTop: '2px' }}>
              Calculated on {breakdown.workingHours} working hours logged
            </span>
          </div>
          <div className="text-start text-sm-end flex-shrink-0 ms-sm-3">
            <span className="brand-font fw-bold text-sa-primary" style={{ fontSize: 'clamp(1.25rem, 4.5vw, 1.5rem)', lineHeight: 1.1 }}>
              ₹{breakdown.netSalary.toLocaleString()}
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
