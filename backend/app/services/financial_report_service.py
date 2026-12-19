"""
Centralized Firm-Wise Financial Management, Reporting & Excel Export Service.

Single source of truth shared by:
  - Financial Dashboard KPI Cards
  - Consolidated Firm-Wise Financial Matrix (24 rows)
  - Student-Wise Fee Collection Reports (all registered students incl. unpaid)
  - Teacher-Wise Salary Reports (assigned firm vs paying firm, multi-firm safe)
  - Non-Teaching Staff-Wise Salary Reports
  - Chronological Financial Transaction History (running net movement)
  - Monthly & Yearly Excel Workbooks (.xlsx) with pre-computed exact totals
    (visible immediately in Excel Protected View — never blank formula cells)

All monetary math uses Decimal (ROUND_HALF_UP). All dates are evaluated in
Asia/Kolkata (IST) timezone.
"""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
import io
from typing import Optional, Dict, Any, List, Tuple

import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

from app.core.firms import (
    FIRMS,
    FIRM_BY_CODE,
    resolve_firm,
    normalize_branch_canonical,
    normalize_standard_short,
    normalize_stream_batch,
    normalize_payment_category,
    classify_tx_status,
    parse_period_bounds,
    parse_salary_month_str,
    to_ist_naive,
    money_dec,
    money_float,
)
from app.models.student import Student
from app.models.teacher import Teacher
from app.models.fees import FeePayment
from app.models.salary import SalaryPayment
from app.models.staff import StaffMember, StaffSalaryPayment
from app.models.user import User

D0 = Decimal("0.00")

EXCEL_TAB_NAMES = {
    "SHUBHAM_TUTORIAL_MP": "MP - Shubham Tutorial",
    "SHUBHAM_ACADEMY_MP": "MP - Shubham Academy",
    "SHUBHAM_COACHING_TP": "TP - Shubham Coaching Classes",
    "SHUBHAM_ACADEMY_TP": "TP - Shubham Academy",
}


def _in_period(dt: Optional[datetime], start_dt: Optional[datetime], end_dt: Optional[datetime]) -> bool:
    if not start_dt or not end_dt:
        return True
    ndt = to_ist_naive(dt)
    if not ndt:
        return False
    return start_dt <= ndt <= end_dt


def _month_matches_period(month_str: Optional[str], start_dt: Optional[datetime], end_dt: Optional[datetime]) -> bool:
    """Check if a salary obligation month (e.g. 'December 2026') falls in [start_dt, end_dt]."""
    if not start_dt or not end_dt:
        return True
    parsed = parse_salary_month_str(month_str)
    if not parsed:
        return False
    return start_dt <= parsed <= end_dt


def _init_month_slots(
    yr_start: Optional[datetime],
    selected_start: Optional[datetime],
    report_period: str,
) -> Dict[str, Dict[str, Any]]:
    base_y = yr_start.year if yr_start else datetime.now().year
    base_m = yr_start.month if yr_start else 1
    is_monthly = (report_period or "monthly").strip().lower() == "monthly"
    slots: Dict[str, Dict[str, Any]] = {}
    for offset in range(12):
        total_m = (base_y * 12 + (base_m - 1)) + offset
        y = total_m // 12
        m = (total_m % 12) + 1
        key = f"{y:04d}-{m:02d}"
        dt_first = datetime(y, m, 1)
        slots[key] = {
            "month_key": key,
            "month_label": dt_first.strftime("%B %Y"),
            "short_label": dt_first.strftime("%b %Y"),
            "is_selected": bool(
                is_monthly and selected_start and y == selected_start.year and m == selected_start.month
            ),
            "fee_cash": D0,
            "fee_online": D0,
            "fee_unknown": D0,
            "fee_total": D0,
            "teacher_salary_cash": D0,
            "teacher_salary_online": D0,
            "teacher_salary_unknown": D0,
            "teacher_salary_total": D0,
            "staff_salary_cash": D0,
            "staff_salary_online": D0,
            "staff_salary_unknown": D0,
            "staff_salary_total": D0,
        }
    return slots


def _empty_firm_bucket_dec(firm: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "firm_code": firm["firm_code"],
        "firm_name": firm["firm_name"],
        "display_name": firm["display_name"],
        "branch": firm["branch"],
        "timing": firm["timing"],
        # Student metrics (cumulative as of cutoff / all registered in firm)
        "student_count": 0,
        "fully_paid_students": 0,
        "partially_paid_students": 0,
        "unpaid_students": 0,
        "total_assigned_fees": D0,
        "total_approved_discounts": D0,
        "total_payable_fees": D0,
        "student_cumulative_paid": D0,
        "student_pending_fees": D0,
        "student_advance_credit": D0,
        # Period actual fee collections (Cash / Online / Unknown)
        "fee_total": D0,
        "fee_cash": D0,
        "fee_online": D0,
        "fee_unknown": D0,
        "fee_count": 0,
        # Teacher salary metrics
        "teacher_ids": set(),
        "teacher_salary_payable": D0,
        "teacher_salary_total": D0,
        "teacher_salary_cash": D0,
        "teacher_salary_online": D0,
        "teacher_salary_unknown": D0,
        "teacher_salary_pending": D0,
        "teacher_salary_advance": D0,
        "teacher_salary_count": 0,
        # Staff salary metrics
        "staff_ids": set(),
        "staff_salary_payable": D0,
        "staff_salary_total": D0,
        "staff_salary_cash": D0,
        "staff_salary_online": D0,
        "staff_salary_unknown": D0,
        "staff_salary_pending": D0,
        "staff_salary_advance": D0,
        "staff_salary_count": 0,
        # Books fee (tracked separately, never mixed into tuition income)
        "books_fee_total": D0,
        "books_fee_paid": D0,
        "books_fee_remaining": D0,
    }


def _finalize_firm_bucket(b: Dict[str, Any]) -> Dict[str, Any]:
    total_income = money_dec(b["fee_total"])
    total_sal_exp = money_dec(b["teacher_salary_total"] + b["staff_salary_total"])
    cash_exp = money_dec(b["teacher_salary_cash"] + b["staff_salary_cash"])
    online_exp = money_dec(b["teacher_salary_online"] + b["staff_salary_online"])
    total_pending_sal = money_dec(b["teacher_salary_pending"] + b["staff_salary_pending"])
    net_surplus = money_dec(total_income - total_sal_exp)
    expected_after_pending = money_dec(net_surplus - total_pending_sal)
    return {
        "firm_code": b["firm_code"],
        "firm_name": b["firm_name"],
        "display_name": b["display_name"],
        "branch": b["branch"],
        "timing": b["timing"],
        "student_count": b["student_count"],
        "fully_paid_students": b["fully_paid_students"],
        "partially_paid_students": b["partially_paid_students"],
        "unpaid_students": b["unpaid_students"],
        "total_assigned_fees": float(money_dec(b["total_assigned_fees"])),
        "total_approved_discounts": float(money_dec(b["total_approved_discounts"])),
        "total_payable_fees": float(money_dec(b["total_payable_fees"])),
        "student_cumulative_paid": float(money_dec(b["student_cumulative_paid"])),
        "student_pending_fees": float(money_dec(b["student_pending_fees"])),
        "student_advance_credit": float(money_dec(b["student_advance_credit"])),
        "fee_total": float(total_income),
        "fee_cash": float(money_dec(b["fee_cash"])),
        "fee_online": float(money_dec(b["fee_online"])),
        "fee_unknown": float(money_dec(b["fee_unknown"])),
        "fee_count": b["fee_count"],
        "teacher_count": len(b["teacher_ids"]),
        "teacher_salary_payable": float(money_dec(b["teacher_salary_payable"])),
        "teacher_salary_total": float(money_dec(b["teacher_salary_total"])),
        "teacher_salary_cash": float(money_dec(b["teacher_salary_cash"])),
        "teacher_salary_online": float(money_dec(b["teacher_salary_online"])),
        "teacher_salary_unknown": float(money_dec(b["teacher_salary_unknown"])),
        "teacher_salary_pending": float(money_dec(b["teacher_salary_pending"])),
        "teacher_salary_advance": float(money_dec(b["teacher_salary_advance"])),
        "teacher_salary_count": b["teacher_salary_count"],
        "staff_count": len(b["staff_ids"]),
        "staff_salary_payable": float(money_dec(b["staff_salary_payable"])),
        "staff_salary_total": float(money_dec(b["staff_salary_total"])),
        "staff_salary_cash": float(money_dec(b["staff_salary_cash"])),
        "staff_salary_online": float(money_dec(b["staff_salary_online"])),
        "staff_salary_unknown": float(money_dec(b["staff_salary_unknown"])),
        "staff_salary_pending": float(money_dec(b["staff_salary_pending"])),
        "staff_salary_advance": float(money_dec(b["staff_salary_advance"])),
        "staff_salary_count": b["staff_salary_count"],
        "total_salary_expense": float(total_sal_exp),
        "total_cash_expense": float(cash_exp),
        "total_online_expense": float(online_exp),
        "total_pending_salary": float(total_pending_sal),
        "total_income": float(total_income),
        "total_actual_expenses": float(total_sal_exp),
        "net_cash_movement": float(money_dec(b["fee_cash"] - cash_exp)),
        "net_online_movement": float(money_dec(b["fee_online"] - online_exp)),
        "net_surplus": float(net_surplus),
        "expected_surplus_after_pending_salary": float(expected_after_pending),
        "books_fee_total": float(money_dec(b["books_fee_total"])),
        "books_fee_paid": float(money_dec(b["books_fee_paid"])),
        "books_fee_remaining": float(money_dec(b["books_fee_remaining"])),
    }


def _filter_matches_scope(
    firm_info: Dict[str, Any],
    std_val: str,
    batch_val: str,
    mode_cat: str,
    allowed_branch: Optional[str],
    branch_filter: Optional[str],
    firm_filter: Optional[str],
    standard_filter: Optional[str],
    batch_filter: Optional[str],
    mode_filter: Optional[str],
    check_std_batch: bool = True,
) -> bool:
    if allowed_branch:
        if normalize_branch_canonical(firm_info["branch"]) != normalize_branch_canonical(allowed_branch):
            return False
    if branch_filter and str(branch_filter).upper() not in ["ALL", "BOTH", ""]:
        if normalize_branch_canonical(firm_info["branch"]) != normalize_branch_canonical(branch_filter):
            return False
    if firm_filter and str(firm_filter).upper() not in ["ALL", ""]:
        if firm_info["firm_code"] != str(firm_filter).strip().upper():
            return False
    if check_std_batch:
        if standard_filter and str(standard_filter).upper() not in ["ALL", ""]:
            sf = normalize_standard_short(standard_filter)
            sv = normalize_standard_short(std_val, batch_val)
            if sf and sv and sv != sf:
                return False
            if sf and not sv:
                return False
        if batch_filter and str(batch_filter).upper() not in ["ALL", ""]:
            bf = normalize_stream_batch(batch_filter)
            bv = normalize_stream_batch(batch_val)
            if bf and bv and bv != bf:
                return False
            if bf and not bv:
                return False
    if mode_filter and str(mode_filter).upper() not in ["ALL", ""]:
        if mode_cat.lower() != str(mode_filter).strip().lower():
            return False
    return True


def _get_val(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _extract_ref_id(ref: Any) -> str:
    if ref is None:
        return ""
    if isinstance(ref, dict):
        return str(ref.get("id") or ref.get("_id") or ref.get("$id") or "")
    if isinstance(ref, str):
        return ref
    if hasattr(ref, "id"):
        return str(ref.id)
    if hasattr(ref, "ref") and hasattr(ref.ref, "id"):
        return str(ref.ref.id)
    return ""


def compute_financial_report_from_records(
    students_raw: List[Dict[str, Any]],
    fee_payments_raw: List[Dict[str, Any]],
    teachers_raw: List[Dict[str, Any]],
    salary_docs_raw: List[Dict[str, Any]],
    staff_members_raw: List[Dict[str, Any]],
    staff_salary_docs_raw: List[Dict[str, Any]],
    *,
    generated_by: str = "Academy Admin",
    allowed_branch: Optional[str] = None,
    report_period: str = "monthly",
    month: Optional[str] = None,
    year: Optional[int] = None,
    year_mode: str = "calendar",
    financial_year: Optional[str] = None,
    branch: Optional[str] = None,
    firm_code: Optional[str] = None,
    standard: Optional[str] = None,
    batch: Optional[str] = None,
    payment_mode: Optional[str] = None,
    report_type: str = "consolidated",
    student_fee_status: Optional[str] = None,
    teacher_salary_status: Optional[str] = None,
    staff_salary_status: Optional[str] = None,
    search_query: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Pure, deterministic calculation engine (used by live MongoDB loader AND
    isolated automated tests). Zero side effects, zero double counting.
    """
    period_clean = (report_period or "monthly").strip().lower()
    start_dt, end_dt, period_label = parse_period_bounds(
        report_period=period_clean,
        month=month,
        year=year,
        year_mode=year_mode,
        financial_year=financial_year,
    )
    yr_start, yr_end, yr_label = parse_period_bounds(
        report_period="yearly",
        month=month,
        year=year or (start_dt.year if start_dt else datetime.now().year),
        year_mode=year_mode,
        financial_year=financial_year,
    )

    branch_firms = [
        f for f in FIRMS
        if (not allowed_branch or normalize_branch_canonical(f["branch"]) == normalize_branch_canonical(allowed_branch))
        and (
            not branch
            or str(branch).upper() in ["ALL", "BOTH", ""]
            or normalize_branch_canonical(f["branch"]) == normalize_branch_canonical(branch)
        )
    ]
    if firm_code and str(firm_code).upper() not in ["ALL", ""]:
        firm_matched = [f for f in branch_firms if f["firm_code"] == str(firm_code).strip().upper()]
        visible_firms = firm_matched if firm_matched else []
    else:
        visible_firms = branch_firms

    visible_codes = {f["firm_code"] for f in visible_firms}
    firm_buckets: Dict[str, Dict[str, Any]] = {f["firm_code"]: _empty_firm_bucket_dec(f) for f in FIRMS}
    yearly_firm_buckets: Dict[str, Dict[str, Any]] = {f["firm_code"]: _empty_firm_bucket_dec(f) for f in FIRMS}
    monthly_map = _init_month_slots(yr_start, start_dt, period_clean)
    discrepancies: List[Dict[str, Any]] = []
    tx_history: List[Dict[str, Any]] = []
    unallocated_teacher_pending = D0
    unallocated_staff_pending = D0
    unallocated_teacher_payable = D0
    unallocated_staff_payable = D0

    search_low = str(search_query or "").strip().lower()

    # ---------------------------------------------------------
    # Index Students (Primary source of student firm mapping!)
    # ---------------------------------------------------------
    student_by_id: Dict[str, Dict[str, Any]] = {}
    student_firm_by_id: Dict[str, Dict[str, Any]] = {}
    for st in students_raw:
        sid = str(st["id"])
        std_raw = st.get("standard") or ""
        batch_raw = st.get("batch") or ""
        std_short = normalize_standard_short(std_raw, batch_raw) or std_raw or "11th"
        batch_stream = normalize_stream_batch(batch_raw)
        center_val = st.get("center_type") or st.get("institution_name") or ""
        sess_val = st.get("session") or ""
        explicit_fc = st.get("firm_code")

        firm_info = resolve_firm(
            firm_code=explicit_fc,
            firm_name=center_val or st.get("firm_name"),
            branch=st.get("branch"),
            standard=std_short,
            session=sess_val,
            account_type=center_val,
            allow_fallback=True,
        )
        if not firm_info:
            discrepancies.append({
                "type": "MISSING_STUDENT_FIRM",
                "entity": f"Student {st.get('student_id') or sid}",
                "message": f"Student '{st.get('name')}' could not be mapped to a firm.",
            })
            continue

        # Flag Mangalwar Peth session/firm mismatch (e.g. STU-001: Morning + Shubham Academy)
        if (
            firm_info["branch"] == "Mangalvar Peth"
            and sess_val
            and not explicit_fc
        ):
            s_low = sess_val.lower()
            if "morning" in s_low and firm_info["firm_code"] == "SHUBHAM_ACADEMY_MP":
                discrepancies.append({
                    "type": "SESSION_FIRM_MISMATCH",
                    "entity": f"Student {st.get('student_id') or sid} ({st.get('name')})",
                    "message": f"Session is 'Morning' (normally Shubham Tutorial) but firm is '{firm_info['display_name']}'.",
                })
            elif "afternoon" in s_low and firm_info["firm_code"] == "SHUBHAM_TUTORIAL_MP":
                discrepancies.append({
                    "type": "SESSION_FIRM_MISMATCH",
                    "entity": f"Student {st.get('student_id') or sid} ({st.get('name')})",
                    "message": f"Session is 'Afternoon' (normally Shubham Academy) but firm is '{firm_info['display_name']}'.",
                })

        st_norm = {
            **st,
            "standard_short": std_short,
            "batch_stream": batch_stream,
            "firm_info": firm_info,
        }
        student_by_id[sid] = st_norm
        student_firm_by_id[sid] = firm_info

    # ---------------------------------------------------------
    # 1. Process Fee Payments (Actual transactions; no duplicates)
    # ---------------------------------------------------------
    seen_fee_ids = set()
    fee_rows: List[Dict[str, Any]] = []
    stu_cum_cash: Dict[str, Decimal] = {}
    stu_cum_online: Dict[str, Decimal] = {}
    stu_cum_unknown: Dict[str, Decimal] = {}
    stu_period_paid: Dict[str, Decimal] = {}
    stu_yearly_paid: Dict[str, Decimal] = {}
    stu_last_pay_dt: Dict[str, datetime] = {}
    stu_history: Dict[str, List[Dict[str, Any]]] = {}
    stu_tx_count_any: Dict[str, int] = {}

    for p in fee_payments_raw:
        pid = str(p.get("id") or "")
        if pid in seen_fee_ids:
            continue
        seen_fee_ids.add(pid)

        raw_amt = money_dec(p.get("amount_paid", 0))
        if raw_amt == D0:
            continue

        tx_status = classify_tx_status(p.get("payment_status"))
        tx_type_raw = str(p.get("transaction_type") or "FEE_COLLECTION").strip().upper()
        if tx_status in ("CANCELLED", "PENDING"):
            continue

        is_outflow = tx_status in ("REFUND", "REVERSED") or tx_type_raw in ("FEE_REFUND", "REFUND", "REVERSAL")
        signed_amt = -abs(raw_amt) if is_outflow else abs(raw_amt)

        sid = str(p.get("student_ref_id") or "")
        stu_info = student_by_id.get(sid, {})
        reg_firm = stu_info.get("firm_info")

        pay_dt = p.get("payment_date")
        ist_dt = to_ist_naive(pay_dt)
        std_raw = p.get("standard") or stu_info.get("standard") or "11th"
        batch_raw = p.get("batch") or stu_info.get("batch") or ""
        std_short = normalize_standard_short(std_raw, batch_raw) or std_raw or "11th"
        batch_stream = normalize_stream_batch(batch_raw)

        # Receiving firm: explicit payment firm -> student's registered firm -> fallback
        firm_info = resolve_firm(
            firm_code=p.get("firm_code"),
            firm_name=p.get("firm_name"),
            branch=p.get("branch") or stu_info.get("branch"),
            standard=std_short,
            session=stu_info.get("session"),
            account_type=stu_info.get("center_type"),
            allow_fallback=True,
        ) or reg_firm

        if not firm_info:
            discrepancies.append({
                "type": "MISSING_PAYMENT_FIRM",
                "entity": f"Receipt {p.get('receipt_number') or pid}",
                "message": f"Fee payment of ₹{raw_amt} could not be mapped to a receiving firm.",
            })
            continue

        if reg_firm and reg_firm["firm_code"] != firm_info["firm_code"]:
            discrepancies.append({
                "type": "CROSS_FIRM_PAYMENT",
                "entity": f"Receipt {p.get('receipt_number') or pid}",
                "message": f"Student registered under {reg_firm['display_name']} but fee received under {firm_info['display_name']}.",
            })

        mode_raw = p.get("payment_method") or ""
        mode_cat = normalize_payment_category(mode_raw, strict=True)
        if mode_cat == "Unknown":
            discrepancies.append({
                "type": "UNKNOWN_PAYMENT_MODE",
                "entity": f"Receipt {p.get('receipt_number') or pid}",
                "message": f"Payment mode '{mode_raw}' could not be classified as Cash or Online.",
            })

        # Accumulate cumulative student paid as of cutoff (end_dt if provided)
        if sid:
            stu_tx_count_any[sid] = stu_tx_count_any.get(sid, 0) + 1
            if not end_dt or (ist_dt and ist_dt <= end_dt):
                if mode_cat == "Cash":
                    stu_cum_cash[sid] = stu_cum_cash.get(sid, D0) + signed_amt
                elif mode_cat == "Online":
                    stu_cum_online[sid] = stu_cum_online.get(sid, D0) + signed_amt
                else:
                    stu_cum_unknown[sid] = stu_cum_unknown.get(sid, D0) + signed_amt
                if ist_dt and (sid not in stu_last_pay_dt or ist_dt > stu_last_pay_dt[sid]):
                    stu_last_pay_dt[sid] = ist_dt
                stu_history.setdefault(sid, []).append({
                    "id": pid,
                    "receipt_number": p.get("receipt_number") or f"REC-{pid[-6:].upper()}",
                    "payment_date": ist_dt.strftime("%Y-%m-%d") if ist_dt else "",
                    "payment_datetime": ist_dt.strftime("%Y-%m-%d %H:%M") if ist_dt else "",
                    "amount": float(signed_amt),
                    "payment_mode": mode_cat,
                    "payment_mode_detail": mode_raw or mode_cat,
                    "receiving_firm": firm_info["display_name"],
                    "firm_code": firm_info["firm_code"],
                    "transaction_ref": p.get("transaction_reference") or "--",
                    "installment_number": p.get("installment_number"),
                    "status": "Refunded" if is_outflow else "Success",
                    "collected_by": p.get("cash_received_by") or p.get("collected_by") or "Academy Admin",
                    "cash_paid_by": p.get("cash_paid_by") or "",
                    "remarks": p.get("remarks") or "",
                })

        if not _filter_matches_scope(
            firm_info, std_short, batch_stream, mode_cat,
            allowed_branch, branch, firm_code, standard, batch, payment_mode,
        ):
            continue

        # Yearly accumulation for Monthly Breakdown & Yearly Firm Totals
        if _in_period(pay_dt, yr_start, yr_end):
            if sid:
                stu_yearly_paid[sid] = stu_yearly_paid.get(sid, D0) + signed_amt
            yb = yearly_firm_buckets[firm_info["firm_code"]]
            yb["fee_total"] += signed_amt
            yb["fee_count"] += 1
            if mode_cat == "Cash":
                yb["fee_cash"] += signed_amt
            elif mode_cat == "Online":
                yb["fee_online"] += signed_amt
            else:
                yb["fee_unknown"] += signed_amt
            if ist_dt:
                mk = f"{ist_dt.year:04d}-{ist_dt.month:02d}"
                if mk in monthly_map:
                    monthly_map[mk]["fee_total"] += signed_amt
                    if mode_cat == "Cash":
                        monthly_map[mk]["fee_cash"] += signed_amt
                    elif mode_cat == "Online":
                        monthly_map[mk]["fee_online"] += signed_amt
                    else:
                        monthly_map[mk]["fee_unknown"] += signed_amt

        if not _in_period(pay_dt, start_dt, end_dt):
            continue

        if sid:
            stu_period_paid[sid] = stu_period_paid.get(sid, D0) + signed_amt

        bkt = firm_buckets[firm_info["firm_code"]]
        bkt["fee_total"] += signed_amt
        bkt["fee_count"] += 1
        if mode_cat == "Cash":
            bkt["fee_cash"] += signed_amt
        elif mode_cat == "Online":
            bkt["fee_online"] += signed_amt
        else:
            bkt["fee_unknown"] += signed_amt

        receipt_no = p.get("receipt_number") or f"REC-{pid[-6:].upper()}"
        dt_str = ist_dt.strftime("%Y-%m-%d") if ist_dt else ""
        dttm_str = ist_dt.strftime("%Y-%m-%d %H:%M") if ist_dt else ""
        stu_name = stu_info.get("name") or "Student"
        stu_roll = stu_info.get("student_id") or "N/A"
        stu_total_fees = money_dec(stu_info.get("total_fees", 0))

        fee_rows.append({
            "id": pid,
            "receipt_number": receipt_no,
            "student_id_ref": sid,
            "student_name": stu_name,
            "student_id": stu_roll,
            "parent_name": p.get("parent_name") or stu_info.get("parent_name") or "--",
            "branch": firm_info["branch"],
            "firm_code": firm_info["firm_code"],
            "firm_name": firm_info["display_name"],
            "registered_firm_name": reg_firm["display_name"] if reg_firm else firm_info["display_name"],
            "standard": std_short,
            "batch": batch_stream,
            "total_fees": float(stu_total_fees),
            "amount_paid": float(signed_amt),
            "payment_date": dt_str,
            "payment_datetime": dttm_str,
            "payment_mode": mode_cat,
            "payment_method_detail": mode_raw or mode_cat,
            "payment_status": "Refunded" if is_outflow else "Success",
            "installment_number": p.get("installment_number"),
            "cash_paid_by": p.get("cash_paid_by") or "",
            "cash_received_by": p.get("cash_received_by") or p.get("collected_by") or "",
            "transaction_ref": p.get("transaction_reference") or "--",
            "remarks": p.get("remarks") or "",
        })

        tx_history.append({
            "transaction_id": pid,
            "date": dt_str,
            "datetime": dttm_str,
            "sort_ts": ist_dt.isoformat() if ist_dt else "",
            "firm_code": firm_info["firm_code"],
            "firm_name": firm_info["display_name"],
            "branch": firm_info["branch"],
            "transaction_type": "Student Fee Refund" if is_outflow else "Student Fee Collection",
            "category": "Fee Refund" if is_outflow else "Student Fees",
            "party_name": stu_name,
            "party_id": stu_roll,
            "description": p.get("remarks") or (f"Refund for {stu_name}" if is_outflow else f"Fee payment — {std_short} {batch_stream}"),
            "reference": receipt_no,
            "payment_mode": mode_cat,
            "incoming_amount": 0.0 if is_outflow else float(abs(signed_amt)),
            "outgoing_amount": float(abs(signed_amt)) if is_outflow else 0.0,
            "status": "Refunded" if is_outflow else "Success",
            "processed_by": p.get("cash_received_by") or p.get("collected_by") or "Academy Admin",
        })

    # ---------------------------------------------------------
    # 2. Build Complete Student-Wise Fee Ledger (incl. Unpaid!)
    # ---------------------------------------------------------
    student_wise_rows: List[Dict[str, Any]] = []
    std_batch_summary: Dict[str, Dict[str, Any]] = {}

    for sid, st in student_by_id.items():
        firm_info = st["firm_info"]
        std_short = st["standard_short"]
        batch_stream = st["batch_stream"]

        if not _filter_matches_scope(
            firm_info, std_short, batch_stream, "Cash",
            allowed_branch, branch, firm_code, standard, batch, None,
        ):
            continue

        discount_amt = money_dec(st.get("discount_amount", 0))
        final_payable = money_dec(st.get("total_fees", 0))
        orig_fees = money_dec(st.get("original_fees", 0))
        if orig_fees <= D0:
            orig_fees = money_dec(final_payable + discount_amt)
        elif final_payable <= D0 and orig_fees > D0:
            final_payable = max(D0, orig_fees - discount_amt)

        cum_cash = stu_cum_cash.get(sid, D0)
        cum_online = stu_cum_online.get(sid, D0)
        cum_unknown = stu_cum_unknown.get(sid, D0)
        cum_paid = money_dec(cum_cash + cum_online + cum_unknown)
        stored_paid = money_dec(st.get("paid_fees", 0))

        # Historical discrepancy check: stored paid_fees with zero payment documents
        if stored_paid > D0 and stu_tx_count_any.get(sid, 0) == 0:
            discrepancies.append({
                "type": "MISSING_FEE_TRANSACTIONS",
                "entity": f"Student {st.get('student_id') or sid} ({st.get('name')})",
                "message": f"Student profile shows ₹{stored_paid} paid, but no FeePayment receipts exist in MongoDB. Actual report counts only verified receipts (₹0).",
            })

        pending_fees = max(D0, money_dec(final_payable - cum_paid))
        advance_credit = max(D0, money_dec(cum_paid - final_payable))

        if pending_fees <= D0 and final_payable >= D0 and (cum_paid > D0 or final_payable == D0):
            pay_status = "Fully Paid"
        elif cum_paid > D0:
            pay_status = "Partially Paid"
        else:
            pay_status = "Unpaid"

        if student_fee_status and str(student_fee_status).upper() not in ("ALL", ""):
            if pay_status.lower() != str(student_fee_status).strip().lower():
                continue

        # Books fee separate
        bk_total = money_dec(st.get("books_fee_total", 0))
        bk_paid = money_dec(st.get("books_fee_paid", 0))
        if bk_total <= D0 and bk_paid > D0:
            bk_total = bk_paid
        bk_rem = max(D0, money_dec(bk_total - bk_paid))

        bkt = firm_buckets[firm_info["firm_code"]]
        ybkt = yearly_firm_buckets[firm_info["firm_code"]]
        for target_b in (bkt, ybkt):
            target_b["student_count"] += 1
            if pay_status == "Fully Paid":
                target_b["fully_paid_students"] += 1
            elif pay_status == "Partially Paid":
                target_b["partially_paid_students"] += 1
            else:
                target_b["unpaid_students"] += 1
            target_b["total_assigned_fees"] += orig_fees
            target_b["total_approved_discounts"] += discount_amt
            target_b["total_payable_fees"] += final_payable
            target_b["student_cumulative_paid"] += cum_paid
            target_b["student_pending_fees"] += pending_fees
            target_b["student_advance_credit"] += advance_credit
            target_b["books_fee_total"] += bk_total
            target_b["books_fee_paid"] += bk_paid
            target_b["books_fee_remaining"] += bk_rem

        adm_ist = to_ist_naive(st.get("admission_date"))
        last_dt = stu_last_pay_dt.get(sid)
        period_col = stu_period_paid.get(sid, D0)
        yearly_col = stu_yearly_paid.get(sid, D0)
        hist = sorted(stu_history.get(sid, []), key=lambda x: x.get("payment_datetime", ""), reverse=True)

        sw_row = {
            "id": sid,
            "student_id": st.get("student_id") or "N/A",
            "student_name": st.get("name") or "Student",
            "parent_name": st.get("parent_name") or "--",
            "parent_mobile": st.get("parent_mobile") or "",
            "admission_date": adm_ist.strftime("%Y-%m-%d") if adm_ist else "",
            "branch": firm_info["branch"],
            "firm_code": firm_info["firm_code"],
            "firm_name": firm_info["display_name"],
            "standard": std_short,
            "batch": batch_stream,
            "session": st.get("session") or "--",
            "total_assigned_fees": float(orig_fees),
            "approved_discount": float(discount_amt),
            "final_payable_fees": float(final_payable),
            "total_fees": float(final_payable),  # backwards compat alias
            "cash_paid": float(cum_cash),
            "online_paid": float(cum_online),
            "total_paid_fees": float(cum_paid),
            "total_paid": float(cum_paid),
            "pending_fees": float(pending_fees),
            "advance_credit": float(advance_credit),
            "period_collection": float(period_col),
            "period_total": float(period_col),
            "yearly_total": float(yearly_col),
            "books_fee_total": float(bk_total),
            "books_fee_paid": float(bk_paid),
            "books_fee_remaining": float(bk_rem),
            "last_payment_date": last_dt.strftime("%Y-%m-%d") if last_dt else "--",
            "payment_status": pay_status,
            "installments_count": len(hist),
            "payment_history": hist,
        }

        if search_low:
            hay = " ".join([
                sw_row["student_name"], sw_row["student_id"],
                " ".join(h.get("receipt_number", "") for h in hist),
            ]).lower()
            if search_low not in hay:
                continue

        student_wise_rows.append(sw_row)

        sb_key = f"{firm_info['firm_code']}::{std_short}::{batch_stream}"
        if sb_key not in std_batch_summary:
            std_batch_summary[sb_key] = {
                "firm_code": firm_info["firm_code"],
                "firm_name": firm_info["display_name"],
                "branch": firm_info["branch"],
                "standard": std_short,
                "batch": batch_stream,
                "student_count": 0,
                "cash_total": D0,
                "online_total": D0,
                "total_collected": D0,
                "pending_total": D0,
            }
        sb = std_batch_summary[sb_key]
        sb["student_count"] += 1
        sb["cash_total"] += cum_cash
        sb["online_total"] += cum_online
        sb["total_collected"] += cum_paid
        sb["pending_total"] += pending_fees

    # Assign serial numbers sorted by Firm -> Name
    student_wise_rows.sort(key=lambda r: (r["firm_name"], r["student_name"].lower(), r["student_id"]))
    for idx, r in enumerate(student_wise_rows, 1):
        r["sr_no"] = idx

    std_batch_list = [
        {
            **sb,
            "cash_total": float(money_dec(sb["cash_total"])),
            "online_total": float(money_dec(sb["online_total"])),
            "total_collected": float(money_dec(sb["total_collected"])),
            "pending_total": float(money_dec(sb["pending_total"])),
        }
        for sb in std_batch_summary.values()
    ]

    # ---------------------------------------------------------
    # 3. Process Teacher Salaries (Obligation vs Actual Disbursement)
    # ---------------------------------------------------------
    teacher_by_id: Dict[str, Dict[str, Any]] = {str(t["id"]): t for t in teachers_raw}
    teacher_rows: List[Dict[str, Any]] = []
    teacher_wise_list: List[Dict[str, Any]] = []
    seen_teacher_ids_in_scope = set()

    for s in salary_docs_raw:
        t_ref_id = str(s.get("teacher_ref_id") or "")
        t_info = teacher_by_id.get(t_ref_id, {})
        t_name = t_info.get("name") or s.get("teacher_name") or "Faculty"
        emp_id = s.get("employee_id") or t_info.get("employee_id") or "--"
        sal_month = s.get("month_name") or ""
        net_payable = money_dec(s.get("net_payable", 0))
        if net_payable <= D0:
            net_payable = max(D0, money_dec(s.get("base_salary", 0)) + money_dec(s.get("allowances", 0)) - money_dec(s.get("deductions", 0)))

        raw_t_std = s.get("standard") or ""
        raw_t_batch = s.get("batch") or ""
        if (not raw_t_std or not raw_t_batch) and len(t_info.get("assigned_batches") or []) == 1:
            only_b = t_info["assigned_batches"][0]
            raw_t_std = raw_t_std or normalize_standard_short("", only_b)
            raw_t_batch = raw_t_batch or normalize_stream_batch(only_b)

        assigned_firm = resolve_firm(
            firm_code=s.get("assigned_firm_code") or s.get("firm_code"),
            firm_name=s.get("assigned_firm_name") or s.get("firm_name"),
            branch=s.get("branch") or t_info.get("branch"),
            standard=raw_t_std,
            account_type=s.get("account_type"),
            allow_fallback=False,
        )

        # Build canonical installment disbursement events (zero double-counting!)
        insts = s.get("installments") or []
        events: List[Dict[str, Any]] = []
        if len(insts) > 0:
            for idx, inst in enumerate(insts):
                i_amt = money_dec(inst.get("amount", 0))
                if i_amt == D0:
                    continue
                ev_status = classify_tx_status(inst.get("payment_status"))
                if ev_status in ("CANCELLED", "PENDING"):
                    continue
                is_rev = ev_status == "REVERSED"
                events.append({
                    "id": f"{s['id']}-inst-{idx}",
                    "amount": -abs(i_amt) if is_rev else abs(i_amt),
                    "is_reversal": is_rev,
                    "date": inst.get("date") or s.get("disbursed_date") or parse_salary_month_str(sal_month),
                    "mode": inst.get("payment_mode") or s.get("payment_mode") or "Online",
                    "cash_paid_by": inst.get("cash_paid_by") or s.get("cash_paid_by") or "",
                    "cash_received_by": inst.get("cash_received_by") or s.get("cash_received_by") or "",
                    "ref": inst.get("transaction_ref") or s.get("transaction_ref") or "--",
                    "firm_code": inst.get("firm_code") or s.get("firm_code"),
                    "firm_name": inst.get("firm_name") or s.get("firm_name"),
                    "branch": inst.get("branch") or s.get("branch") or t_info.get("branch"),
                    "standard": inst.get("standard") or raw_t_std,
                    "batch": inst.get("batch") or raw_t_batch,
                    "remarks": inst.get("remarks") or s.get("remarks") or "",
                })
        elif money_dec(s.get("amount_paid", 0)) > D0:
            events.append({
                "id": str(s["id"]),
                "amount": money_dec(s.get("amount_paid", 0)),
                "is_reversal": False,
                "date": s.get("disbursed_date") or parse_salary_month_str(sal_month),
                "mode": s.get("payment_mode") or "Online",
                "cash_paid_by": s.get("cash_paid_by") or "",
                "cash_received_by": s.get("cash_received_by") or "",
                "ref": s.get("transaction_ref") or "--",
                "firm_code": s.get("firm_code"),
                "firm_name": s.get("firm_name"),
                "branch": s.get("branch") or t_info.get("branch"),
                "standard": raw_t_std,
                "batch": raw_t_batch,
                "remarks": s.get("remarks") or "",
            })

        # Track cumulative paid for this salary month obligation (all firms combined -> zero duplicate counting!)
        total_paid_all_firms_for_record = D0
        period_cash_by_firm: Dict[str, Decimal] = {}
        period_online_by_firm: Dict[str, Decimal] = {}
        period_paid_by_firm: Dict[str, Decimal] = {}
        paying_firms_seen: List[str] = []
        last_ev_dt: Optional[datetime] = None
        record_events_out: List[Dict[str, Any]] = []

        for ev in events:
            ev_dt = ev["date"]
            ev_ist = to_ist_naive(ev_dt)
            ev_amt = ev["amount"]
            total_paid_all_firms_for_record += ev_amt

            ev_firm = resolve_firm(
                firm_code=ev["firm_code"],
                firm_name=ev["firm_name"],
                branch=ev["branch"],
                standard=ev["standard"],
                account_type=s.get("account_type"),
                allow_fallback=True,
            ) or assigned_firm
            if not ev_firm:
                discrepancies.append({
                    "type": "MISSING_SALARY_FIRM",
                    "entity": f"Teacher {t_name} ({sal_month})",
                    "message": f"Teacher salary payment of ₹{ev_amt} has no paying firm assigned.",
                })
                continue

            mode_cat = normalize_payment_category(ev["mode"], strict=True)
            if mode_cat == "Unknown":
                discrepancies.append({
                    "type": "UNKNOWN_PAYMENT_MODE",
                    "entity": f"Teacher {t_name} ({sal_month})",
                    "message": f"Salary payment mode '{ev['mode']}' could not be classified as Cash or Online.",
                })

            std_short = normalize_standard_short(ev["standard"], ev["batch"]) if (ev["standard"] or ev["batch"]) else ""
            batch_stream = normalize_stream_batch(ev["batch"]) if ev["batch"] else ""

            ev_out = {
                "id": ev["id"],
                "payment_date": ev_ist.strftime("%Y-%m-%d") if ev_ist else "",
                "payment_datetime": ev_ist.strftime("%Y-%m-%d %H:%M") if ev_ist else "",
                "salary_month": sal_month,
                "paying_firm": ev_firm["display_name"],
                "firm_code": ev_firm["firm_code"],
                "amount": float(ev_amt),
                "payment_mode": mode_cat,
                "payment_mode_detail": ev["mode"] or mode_cat,
                "transaction_ref": ev["ref"],
                "cash_paid_by": ev["cash_paid_by"],
                "cash_received_by": ev["cash_received_by"],
                "status": "Reversed" if ev["is_reversal"] else "Success",
                "remarks": ev["remarks"],
            }
            record_events_out.append(ev_out)
            if ev_ist and (not last_ev_dt or ev_ist > last_ev_dt):
                last_ev_dt = ev_ist
            if ev_firm["display_name"] not in paying_firms_seen:
                paying_firms_seen.append(ev_firm["display_name"])

            # Respect filters for financial expenses (check std/batch only if present on record!)
            has_ev_academic = bool(std_short or batch_stream)
            if not _filter_matches_scope(
                ev_firm, std_short, batch_stream, mode_cat,
                allowed_branch, branch, firm_code, standard, batch, payment_mode,
                check_std_batch=has_ev_academic,
            ):
                continue

            # Yearly actual expense (by payment_date, NOT salary_month!)
            if _in_period(ev_dt, yr_start, yr_end):
                yb = yearly_firm_buckets[ev_firm["firm_code"]]
                yb["teacher_salary_total"] += ev_amt
                yb["teacher_salary_count"] += 1
                yb["teacher_ids"].add(t_ref_id or emp_id)
                if mode_cat == "Cash":
                    yb["teacher_salary_cash"] += ev_amt
                elif mode_cat == "Online":
                    yb["teacher_salary_online"] += ev_amt
                else:
                    yb["teacher_salary_unknown"] += ev_amt
                if ev_ist:
                    mk = f"{ev_ist.year:04d}-{ev_ist.month:02d}"
                    if mk in monthly_map:
                        monthly_map[mk]["teacher_salary_total"] += ev_amt
                        if mode_cat == "Cash":
                            monthly_map[mk]["teacher_salary_cash"] += ev_amt
                        elif mode_cat == "Online":
                            monthly_map[mk]["teacher_salary_online"] += ev_amt
                        else:
                            monthly_map[mk]["teacher_salary_unknown"] += ev_amt

            # Selected period actual expense (by payment_date!)
            if _in_period(ev_dt, start_dt, end_dt):
                bkt = firm_buckets[ev_firm["firm_code"]]
                bkt["teacher_salary_total"] += ev_amt
                bkt["teacher_salary_count"] += 1
                bkt["teacher_ids"].add(t_ref_id or emp_id)
                if mode_cat == "Cash":
                    bkt["teacher_salary_cash"] += ev_amt
                    period_cash_by_firm[ev_firm["firm_code"]] = period_cash_by_firm.get(ev_firm["firm_code"], D0) + ev_amt
                elif mode_cat == "Online":
                    bkt["teacher_salary_online"] += ev_amt
                    period_online_by_firm[ev_firm["firm_code"]] = period_online_by_firm.get(ev_firm["firm_code"], D0) + ev_amt
                else:
                    bkt["teacher_salary_unknown"] += ev_amt
                period_paid_by_firm[ev_firm["firm_code"]] = period_paid_by_firm.get(ev_firm["firm_code"], D0) + ev_amt

                dt_str = ev_ist.strftime("%Y-%m-%d") if ev_ist else ""
                teacher_rows.append({
                    "id": ev["id"],
                    "teacher_name": t_name,
                    "employee_id": emp_id,
                    "branch": ev_firm["branch"],
                    "firm_code": ev_firm["firm_code"],
                    "firm_name": ev_firm["display_name"],
                    "assigned_firm": assigned_firm["display_name"] if assigned_firm else "Unassigned",
                    "paying_firm": ev_firm["display_name"],
                    "standard": std_short or "--",
                    "batch": batch_stream or "--",
                    "salary_month": sal_month or (dt_str[:7] if dt_str else ""),
                    "salary_amount": float(ev_amt),
                    "payment_date": dt_str,
                    "payment_mode": mode_cat,
                    "payment_mode_detail": ev["mode"] or mode_cat,
                    "payment_status": "Reversed" if ev["is_reversal"] else "Success",
                    "cash_paid_by": ev["cash_paid_by"],
                    "cash_received_by": ev["cash_received_by"],
                    "transaction_ref": ev["ref"],
                    "remarks": ev["remarks"],
                })

                tx_history.append({
                    "transaction_id": ev["id"],
                    "date": dt_str,
                    "datetime": ev_ist.strftime("%Y-%m-%d %H:%M") if ev_ist else "",
                    "sort_ts": ev_ist.isoformat() if ev_ist else "",
                    "firm_code": ev_firm["firm_code"],
                    "firm_name": ev_firm["display_name"],
                    "branch": ev_firm["branch"],
                    "transaction_type": "Salary Payment Reversal" if ev["is_reversal"] else "Teacher Salary Payment",
                    "category": "Teacher Salary",
                    "party_name": t_name,
                    "party_id": emp_id,
                    "description": f"Salary for {sal_month}" + (f" ({ev['remarks']})" if ev["remarks"] else ""),
                    "reference": ev["ref"],
                    "payment_mode": mode_cat,
                    "incoming_amount": float(abs(ev_amt)) if ev["is_reversal"] else 0.0,
                    "outgoing_amount": 0.0 if ev["is_reversal"] else float(abs(ev_amt)),
                    "status": "Reversed" if ev["is_reversal"] else "Success",
                    "processed_by": ev["cash_paid_by"] or "Academy Admin",
                })

        # Salary obligation (payable & pending) belongs to salary_month!
        pending_for_record = max(D0, money_dec(net_payable - total_paid_all_firms_for_record))
        advance_for_record = max(D0, money_dec(total_paid_all_firms_for_record - net_payable))

        if net_payable > D0:
            if _month_matches_period(sal_month, yr_start, yr_end):
                if assigned_firm:
                    yb_ob = yearly_firm_buckets[assigned_firm["firm_code"]]
                    yb_ob["teacher_salary_payable"] += net_payable
                    yb_ob["teacher_salary_pending"] += pending_for_record
                    yb_ob["teacher_salary_advance"] += advance_for_record
                    yb_ob["teacher_ids"].add(t_ref_id or emp_id)

            if _month_matches_period(sal_month, start_dt, end_dt):
                if assigned_firm:
                    if _filter_matches_scope(
                        assigned_firm,
                        normalize_standard_short(raw_t_std, raw_t_batch),
                        normalize_stream_batch(raw_t_batch) if raw_t_batch else "",
                        "Cash",
                        allowed_branch, branch, firm_code, standard, batch, None,
                        check_std_batch=bool(raw_t_std or raw_t_batch),
                    ):
                        b_ob = firm_buckets[assigned_firm["firm_code"]]
                        b_ob["teacher_salary_payable"] += net_payable
                        b_ob["teacher_salary_pending"] += pending_for_record
                        b_ob["teacher_salary_advance"] += advance_for_record
                        b_ob["teacher_ids"].add(t_ref_id or emp_id)
                else:
                    unallocated_teacher_payable += net_payable
                    unallocated_teacher_pending += pending_for_record

        # Build Teacher-Wise Summary row (visible if obligation OR payment is in selected period)
        in_obl_period = _month_matches_period(sal_month, start_dt, end_dt) and net_payable > D0
        has_period_pay = bool(period_paid_by_firm)
        if not (in_obl_period or has_period_pay):
            continue

        t_status = (
            "Fully Paid" if (net_payable > D0 and pending_for_record <= D0)
            else ("Partially Paid" if total_paid_all_firms_for_record > D0 else "Unpaid")
        )
        if teacher_salary_status and str(teacher_salary_status).upper() not in ("ALL", ""):
            if t_status.lower() != str(teacher_salary_status).strip().lower():
                continue

        # If a specific firm filter is active, show only records relevant to that firm
        if firm_code and str(firm_code).upper() not in ("ALL", ""):
            fc_target = str(firm_code).strip().upper()
            rel_assigned = assigned_firm and assigned_firm["firm_code"] == fc_target
            rel_paid = fc_target in period_paid_by_firm
            if not (rel_assigned or rel_paid):
                continue
            disp_cash = period_cash_by_firm.get(fc_target, D0)
            disp_online = period_online_by_firm.get(fc_target, D0)
            disp_paid = period_paid_by_firm.get(fc_target, D0)
            row_firm_code = fc_target
            row_firm_name = FIRM_BY_CODE[fc_target]["display_name"] if fc_target in FIRM_BY_CODE else fc_target
            row_payable = net_payable if rel_assigned else D0
            row_pending = pending_for_record if rel_assigned else D0
        else:
            if assigned_firm and assigned_firm["firm_code"] not in visible_codes and not any(fc in visible_codes for fc in period_paid_by_firm):
                continue
            disp_cash = sum((v for k, v in period_cash_by_firm.items() if k in visible_codes), D0)
            disp_online = sum((v for k, v in period_online_by_firm.items() if k in visible_codes), D0)
            disp_paid = sum((v for k, v in period_paid_by_firm.items() if k in visible_codes), D0)
            row_firm_code = assigned_firm["firm_code"] if assigned_firm else (next(iter(period_paid_by_firm.keys()), "UNALLOCATED"))
            row_firm_name = assigned_firm["display_name"] if assigned_firm else "Unallocated"
            row_payable = net_payable if (assigned_firm and assigned_firm["firm_code"] in visible_codes) else D0
            row_pending = pending_for_record if (assigned_firm and assigned_firm["firm_code"] in visible_codes) else D0

        if search_low:
            hay = f"{t_name} {emp_id} {sal_month} {row_firm_name}".lower()
            if search_low not in hay:
                continue

        seen_teacher_ids_in_scope.add(t_ref_id or emp_id)
        teacher_wise_list.append({
            "id": str(s["id"]),
            "employee_id": emp_id,
            "teacher_name": t_name,
            "employee_name": t_name,
            "designation": t_info.get("designation") or "Faculty",
            "branch": assigned_firm["branch"] if assigned_firm else (t_info.get("branch") or "--"),
            "firm_code": row_firm_code,
            "firm_name": row_firm_name,
            "assigned_firm": assigned_firm["display_name"] if assigned_firm else "Unallocated",
            "paying_firm": ", ".join(paying_firms_seen) if paying_firms_seen else "--",
            "salary_month": sal_month or "--",
            "net_payable": float(row_payable),
            "cash_paid": float(disp_cash),
            "online_paid": float(disp_online),
            "period_total": float(disp_paid),
            "total_paid": float(total_paid_all_firms_for_record),
            "pending_salary": float(row_pending),
            "advance_salary": float(advance_for_record),
            "payment_date": last_ev_dt.strftime("%Y-%m-%d") if last_ev_dt else "--",
            "payment_status": t_status,
            "yearly_total": float(total_paid_all_firms_for_record),
            "payment_history": sorted(record_events_out, key=lambda x: x.get("payment_datetime", ""), reverse=True),
        })

    teacher_wise_list.sort(key=lambda r: (r["firm_name"], r["teacher_name"].lower(), r["salary_month"]))
    for idx, r in enumerate(teacher_wise_list, 1):
        r["sr_no"] = idx

    # ---------------------------------------------------------
    # 4. Process Non-Teaching Staff Salaries
    #    (Never excluded by student standard/batch filters!)
    # ---------------------------------------------------------
    staff_rows: List[Dict[str, Any]] = []
    staff_wise_list: List[Dict[str, Any]] = []
    staff_by_emp_id: Dict[str, Dict[str, Any]] = {}
    for m in staff_members_raw:
        eid = str(m.get("employee_id") or m.get("id") or "")
        if eid:
            staff_by_emp_id[eid] = m

    staff_paid_by_emp_month: Dict[Tuple[str, str], Decimal] = {}
    staff_cash_by_emp_month: Dict[Tuple[str, str], Decimal] = {}
    staff_online_by_emp_month: Dict[Tuple[str, str], Decimal] = {}
    staff_events_by_emp_month: Dict[Tuple[str, str], List[Dict[str, Any]]] = {}
    staff_paying_firms: Dict[Tuple[str, str], List[str]] = {}
    staff_last_dt: Dict[Tuple[str, str], datetime] = {}

    for st in staff_salary_docs_raw:
        raw_amt = money_dec(st.get("salary_amount", 0))
        if raw_amt == D0:
            continue
        st_status = classify_tx_status(st.get("payment_status"))
        if st_status in ("CANCELLED", "PENDING"):
            continue
        is_rev = st_status == "REVERSED" or str(st.get("transaction_type") or "").upper() == "REVERSAL"
        amt = -abs(raw_amt) if is_rev else abs(raw_amt)

        firm_info = resolve_firm(
            firm_code=st.get("firm_code"),
            firm_name=st.get("firm_name"),
            branch=st.get("branch"),
            allow_fallback=True,
        )
        if not firm_info:
            discrepancies.append({
                "type": "MISSING_STAFF_SALARY_FIRM",
                "entity": f"Staff {st.get('staff_name')} ({st.get('salary_month')})",
                "message": f"Staff salary payment of ₹{raw_amt} has no paying firm assigned.",
            })
            continue

        mode_raw = st.get("payment_mode") or ""
        mode_cat = normalize_payment_category(mode_raw, strict=True)
        pay_dt = st.get("payment_date")
        ist_dt = to_ist_naive(pay_dt)
        sal_month = st.get("salary_month") or (ist_dt.strftime("%B %Y") if ist_dt else "")
        emp_id = str(st.get("employee_id") or st.get("staff_id") or "")
        key_em = (emp_id, sal_month)

        # Cumulative paid for obligation month (unfiltered by period)
        staff_paid_by_emp_month[key_em] = staff_paid_by_emp_month.get(key_em, D0) + amt
        if mode_cat == "Cash":
            staff_cash_by_emp_month[key_em] = staff_cash_by_emp_month.get(key_em, D0) + amt
        elif mode_cat == "Online":
            staff_online_by_emp_month[key_em] = staff_online_by_emp_month.get(key_em, D0) + amt
        if firm_info["display_name"] not in staff_paying_firms.setdefault(key_em, []):
            staff_paying_firms[key_em].append(firm_info["display_name"])
        if ist_dt and (key_em not in staff_last_dt or ist_dt > staff_last_dt[key_em]):
            staff_last_dt[key_em] = ist_dt
        staff_events_by_emp_month.setdefault(key_em, []).append({
            "id": str(st.get("id") or ""),
            "payment_date": ist_dt.strftime("%Y-%m-%d") if ist_dt else "",
            "payment_datetime": ist_dt.strftime("%Y-%m-%d %H:%M") if ist_dt else "",
            "salary_month": sal_month,
            "paying_firm": firm_info["display_name"],
            "firm_code": firm_info["firm_code"],
            "amount": float(amt),
            "payment_mode": mode_cat,
            "payment_mode_detail": mode_raw or mode_cat,
            "transaction_ref": st.get("transaction_ref") or "--",
            "status": "Reversed" if is_rev else "Success",
            "remarks": st.get("remarks") or "",
        })

        # Staff salary never excluded by student standard/batch filter!
        if not _filter_matches_scope(
            firm_info, "", "", mode_cat,
            allowed_branch, branch, firm_code, None, None, payment_mode,
            check_std_batch=False,
        ):
            continue

        if _in_period(pay_dt, yr_start, yr_end):
            yb = yearly_firm_buckets[firm_info["firm_code"]]
            yb["staff_salary_total"] += amt
            yb["staff_salary_count"] += 1
            yb["staff_ids"].add(emp_id or st.get("staff_name"))
            if mode_cat == "Cash":
                yb["staff_salary_cash"] += amt
            elif mode_cat == "Online":
                yb["staff_salary_online"] += amt
            else:
                yb["staff_salary_unknown"] += amt
            if ist_dt:
                mk = f"{ist_dt.year:04d}-{ist_dt.month:02d}"
                if mk in monthly_map:
                    monthly_map[mk]["staff_salary_total"] += amt
                    if mode_cat == "Cash":
                        monthly_map[mk]["staff_salary_cash"] += amt
                    elif mode_cat == "Online":
                        monthly_map[mk]["staff_salary_online"] += amt
                    else:
                        monthly_map[mk]["staff_salary_unknown"] += amt

        if not _in_period(pay_dt, start_dt, end_dt):
            continue

        bkt = firm_buckets[firm_info["firm_code"]]
        bkt["staff_salary_total"] += amt
        bkt["staff_salary_count"] += 1
        bkt["staff_ids"].add(emp_id or st.get("staff_name"))
        if mode_cat == "Cash":
            bkt["staff_salary_cash"] += amt
        elif mode_cat == "Online":
            bkt["staff_salary_online"] += amt
        else:
            bkt["staff_salary_unknown"] += amt

        dt_str = ist_dt.strftime("%Y-%m-%d") if ist_dt else ""
        staff_rows.append({
            "id": str(st.get("id") or ""),
            "staff_name": st.get("staff_name") or "Staff",
            "employee_id": emp_id,
            "designation": st.get("designation") or "Office Staff",
            "branch": firm_info["branch"],
            "firm_code": firm_info["firm_code"],
            "firm_name": firm_info["display_name"],
            "paying_firm": firm_info["display_name"],
            "salary_month": sal_month,
            "salary_amount": float(amt),
            "payment_date": dt_str,
            "payment_mode": mode_cat,
            "transaction_ref": st.get("transaction_ref") or "--",
            "payment_status": "Reversed" if is_rev else "Success",
            "remarks": st.get("remarks") or "",
        })

        tx_history.append({
            "transaction_id": str(st.get("id") or ""),
            "date": dt_str,
            "datetime": ist_dt.strftime("%Y-%m-%d %H:%M") if ist_dt else "",
            "sort_ts": ist_dt.isoformat() if ist_dt else "",
            "firm_code": firm_info["firm_code"],
            "firm_name": firm_info["display_name"],
            "branch": firm_info["branch"],
            "transaction_type": "Salary Payment Reversal" if is_rev else "Staff Salary Payment",
            "category": "Staff Salary",
            "party_name": st.get("staff_name") or "Staff",
            "party_id": emp_id,
            "description": f"Staff salary for {sal_month}" + (f" ({st['remarks']})" if st.get("remarks") else ""),
            "reference": st.get("transaction_ref") or "--",
            "payment_mode": mode_cat,
            "incoming_amount": float(abs(amt)) if is_rev else 0.0,
            "outgoing_amount": 0.0 if is_rev else float(abs(amt)),
            "status": "Reversed" if is_rev else "Success",
            "processed_by": st.get("created_by") or "Academy Admin",
        })

    # Compute Staff Salary Payable & Pending from StaffMember directory
    seen_staff_keys = set()
    obligation_months = (
        [period_label] if period_clean == "monthly"
        else list({mk["month_label"] for mk in monthly_map.values()})
    )

    for m in staff_members_raw:
        if str(m.get("status") or "Active").lower() not in ("active", ""):
            continue
        eid = str(m.get("employee_id") or m.get("id") or "")
        monthly_sal = money_dec(m.get("monthly_salary", 0))
        def_firm = resolve_firm(
            firm_code=m.get("default_firm_code"),
            firm_name=m.get("default_firm_name"),
            branch=m.get("branch"),
            allow_fallback=bool(m.get("default_firm_code") or m.get("default_firm_name")),
        )

        # Yearly obligation count: months present in monthly_map (12 months for yearly)
        yr_months_paid = {sm for (e_k, sm) in staff_paid_by_emp_month if e_k == eid and _month_matches_period(sm, yr_start, yr_end)}
        yr_obl_months = yr_months_paid if yr_months_paid else ({period_label} if period_clean == "monthly" else set())
        if def_firm:
            if not _filter_matches_scope(def_firm, "", "", "Cash", allowed_branch, branch, firm_code, None, None, None, check_std_batch=False):
                continue
        elif firm_code and str(firm_code).upper() not in ("ALL", ""):
            # Only include if this employee was actually paid by firm_code
            paid_here = any(
                ev["firm_code"] == str(firm_code).strip().upper()
                for (e_k, _), evs in staff_events_by_emp_month.items()
                if e_k == eid
                for ev in evs
            )
            if not paid_here:
                continue

        # Build obligation rows for relevant months (monthly: selected month; yearly: months with payments OR 1 row per active month with payable)
        target_months = (
            [period_label] if period_clean == "monthly"
            else sorted(list(yr_obl_months or {period_label}))
        )
        for sm in target_months:
            key_em = (eid, sm)
            seen_staff_keys.add(key_em)
            paid_em = staff_paid_by_emp_month.get(key_em, D0)
            cash_em = staff_cash_by_emp_month.get(key_em, D0)
            online_em = staff_online_by_emp_month.get(key_em, D0)
            payable_em = monthly_sal if monthly_sal > D0 else paid_em
            pend_em = max(D0, money_dec(payable_em - paid_em))
            adv_em = max(D0, money_dec(paid_em - payable_em))

            if def_firm:
                bkt = firm_buckets[def_firm["firm_code"]]
                ybkt = yearly_firm_buckets[def_firm["firm_code"]]
                bkt["staff_salary_payable"] += payable_em
                bkt["staff_salary_pending"] += pend_em
                bkt["staff_salary_advance"] += adv_em
                bkt["staff_ids"].add(eid)
                ybkt["staff_salary_payable"] += payable_em
                ybkt["staff_salary_pending"] += pend_em
                ybkt["staff_salary_advance"] += adv_em
                ybkt["staff_ids"].add(eid)
            else:
                unallocated_staff_payable += payable_em
                unallocated_staff_pending += pend_em

            st_stat = (
                "Fully Paid" if (payable_em > D0 and pend_em <= D0)
                else ("Partially Paid" if paid_em > D0 else "Unpaid")
            )
            if staff_salary_status and str(staff_salary_status).upper() not in ("ALL", ""):
                if st_stat.lower() != str(staff_salary_status).strip().lower():
                    continue
            if search_low and search_low not in f"{m.get('staff_name','')} {eid} {sm}".lower():
                continue

            evs_em = sorted(staff_events_by_emp_month.get(key_em, []), key=lambda x: x.get("payment_datetime", ""), reverse=True)
            staff_wise_list.append({
                "id": f"{eid}-{sm}",
                "employee_id": eid,
                "staff_name": m.get("staff_name") or "Staff",
                "employee_name": m.get("staff_name") or "Staff",
                "designation": m.get("designation") or "Office Staff",
                "branch": def_firm["branch"] if def_firm else (m.get("branch") or "--"),
                "firm_code": def_firm["firm_code"] if def_firm else "UNALLOCATED",
                "firm_name": def_firm["display_name"] if def_firm else "Unallocated",
                "assigned_firm": def_firm["display_name"] if def_firm else "Unallocated",
                "paying_firm": ", ".join(staff_paying_firms.get(key_em, [])) or "--",
                "salary_month": sm,
                "net_payable": float(payable_em),
                "cash_paid": float(cash_em),
                "online_paid": float(online_em),
                "period_total": float(paid_em),
                "total_paid": float(paid_em),
                "pending_salary": float(pend_em),
                "advance_salary": float(adv_em),
                "payment_date": staff_last_dt[key_em].strftime("%Y-%m-%d") if key_em in staff_last_dt else "--",
                "payment_status": st_stat,
                "yearly_total": float(paid_em),
                "payment_history": evs_em,
            })

    # Include staff salary payments whose employee wasn't in active StaffMember directory
    for (eid, sm), paid_em in staff_paid_by_emp_month.items():
        if (eid, sm) in seen_staff_keys:
            continue
        if not _month_matches_period(sm, start_dt, end_dt):
            continue
        evs_em = staff_events_by_emp_month.get((eid, sm), [])
        if not evs_em:
            continue
        first_ev = evs_em[0]
        f_obj = FIRM_BY_CODE.get(first_ev["firm_code"])
        if not f_obj:
            continue
        if not _filter_matches_scope(f_obj, "", "", "Cash", allowed_branch, branch, firm_code, None, None, None, check_std_batch=False):
            continue
        if staff_salary_status and str(staff_salary_status).upper() not in ("ALL", ""):
            if "fully paid" != str(staff_salary_status).strip().lower():
                continue
        staff_wise_list.append({
            "id": f"{eid}-{sm}",
            "employee_id": eid,
            "staff_name": next((r["staff_name"] for r in staff_rows if r["employee_id"] == eid), eid),
            "employee_name": next((r["staff_name"] for r in staff_rows if r["employee_id"] == eid), eid),
            "designation": next((r["designation"] for r in staff_rows if r["employee_id"] == eid), "Office Staff"),
            "branch": f_obj["branch"],
            "firm_code": f_obj["firm_code"],
            "firm_name": f_obj["display_name"],
            "assigned_firm": f_obj["display_name"],
            "paying_firm": ", ".join(staff_paying_firms.get((eid, sm), [])) or f_obj["display_name"],
            "salary_month": sm,
            "net_payable": float(paid_em),
            "cash_paid": float(staff_cash_by_emp_month.get((eid, sm), D0)),
            "online_paid": float(staff_online_by_emp_month.get((eid, sm), D0)),
            "period_total": float(paid_em),
            "total_paid": float(paid_em),
            "pending_salary": 0.0,
            "advance_salary": 0.0,
            "payment_date": staff_last_dt[(eid, sm)].strftime("%Y-%m-%d") if (eid, sm) in staff_last_dt else "--",
            "payment_status": "Fully Paid",
            "yearly_total": float(paid_em),
            "payment_history": sorted(evs_em, key=lambda x: x.get("payment_datetime", ""), reverse=True),
        })

    staff_wise_list.sort(key=lambda r: (r["firm_name"], r["staff_name"].lower(), r["salary_month"]))
    for idx, r in enumerate(staff_wise_list, 1):
        r["sr_no"] = idx

    # ---------------------------------------------------------
    # 5. Finalize Firm Buckets, Combined Totals & 24-Row Matrix
    # ---------------------------------------------------------
    scoped_by_firm: Dict[str, Dict[str, Any]] = {}
    scoped_yearly_by_firm: Dict[str, Dict[str, Any]] = {}
    all_teacher_ids_union = set()
    all_staff_ids_union = set()

    for f in visible_firms:
        fc = f["firm_code"]
        all_teacher_ids_union |= firm_buckets[fc]["teacher_ids"]
        all_staff_ids_union |= firm_buckets[fc]["staff_ids"]
        scoped_by_firm[fc] = _finalize_firm_bucket(firm_buckets[fc])
        scoped_yearly_by_firm[fc] = _finalize_firm_bucket(yearly_firm_buckets[fc])

    def _sum_fld(fld: str) -> Decimal:
        return sum((money_dec(scoped_by_firm[f["firm_code"]].get(fld, 0)) for f in visible_firms), D0)

    total_fees_collected = _sum_fld("fee_total")
    total_cash_collection = _sum_fld("fee_cash")
    total_online_collection = _sum_fld("fee_online")
    total_teacher_salary_paid = _sum_fld("teacher_salary_total")
    total_teacher_salary_cash = _sum_fld("teacher_salary_cash")
    total_teacher_salary_online = _sum_fld("teacher_salary_online")
    total_teacher_salary_payable = _sum_fld("teacher_salary_payable")
    total_teacher_salary_pending = _sum_fld("teacher_salary_pending")
    total_staff_salary_paid = _sum_fld("staff_salary_total")
    total_staff_salary_cash = _sum_fld("staff_salary_cash")
    total_staff_salary_online = _sum_fld("staff_salary_online")
    total_staff_salary_payable = _sum_fld("staff_salary_payable")
    total_staff_salary_pending = _sum_fld("staff_salary_pending")
    total_salary_expenses = money_dec(total_teacher_salary_paid + total_staff_salary_paid)
    total_cash_expenses = money_dec(total_teacher_salary_cash + total_staff_salary_cash)
    total_online_expenses = money_dec(total_teacher_salary_online + total_staff_salary_online)
    total_pending_salary = money_dec(total_teacher_salary_pending + total_staff_salary_pending)
    net_surplus = money_dec(total_fees_collected - total_salary_expenses)
    expected_after_pending = money_dec(net_surplus - total_pending_salary)

    matrix_specs = [
        ("Registered Students", "student_count", False),
        ("Total Assigned Fees", "total_assigned_fees", True),
        ("Approved Discounts", "total_approved_discounts", True),
        ("Final Payable Fees", "total_payable_fees", True),
        ("Cash Fee Collection", "fee_cash", True),
        ("Online Fee Collection", "fee_online", True),
        ("Total Fees Collected", "fee_total", True),
        ("Pending Student Fees", "student_pending_fees", True),
        ("Teacher Salary Payable", "teacher_salary_payable", True),
        ("Teacher Salary Paid – Cash", "teacher_salary_cash", True),
        ("Teacher Salary Paid – Online", "teacher_salary_online", True),
        ("Total Teacher Salary Paid", "teacher_salary_total", True),
        ("Pending Teacher Salary", "teacher_salary_pending", True),
        ("Staff Salary Payable", "staff_salary_payable", True),
        ("Staff Salary Paid – Cash", "staff_salary_cash", True),
        ("Staff Salary Paid – Online", "staff_salary_online", True),
        ("Total Staff Salary Paid", "staff_salary_total", True),
        ("Pending Staff Salary", "staff_salary_pending", True),
        ("Total Salary Expenses", "total_salary_expense", True),
        ("Total Pending Salary", "total_pending_salary", True),
        ("Total Income", "total_income", True),
        ("Total Actual Expenses", "total_actual_expenses", True),
        ("Net Financial Surplus", "net_surplus", True),
        ("Expected Surplus After Pending Salary", "expected_surplus_after_pending_salary", True),
    ]
    consolidated_rows = []
    for label, key, is_curr in matrix_specs:
        row_d: Dict[str, Any] = {"category": label, "is_currency": is_curr, "combined_total": 0}
        if is_curr:
            comb = D0
            for f in visible_firms:
                val = money_dec(scoped_by_firm[f["firm_code"]].get(key, 0))
                row_d[f["firm_code"]] = float(val)
                comb += val
            row_d["combined_total"] = float(comb)
        else:
            comb_i = 0
            for f in visible_firms:
                iv = int(scoped_by_firm[f["firm_code"]].get(key, 0))
                row_d[f["firm_code"]] = iv
                comb_i += iv
            row_d["combined_total"] = comb_i
        consolidated_rows.append(row_d)

    # Monthly breakdown
    monthly_breakdown = []
    for slot in monthly_map.values():
        t_sal = money_dec(slot["teacher_salary_total"])
        s_sal = money_dec(slot["staff_salary_total"])
        tot_sal = money_dec(t_sal + s_sal)
        f_tot = money_dec(slot["fee_total"])
        monthly_breakdown.append({
            "month_key": slot["month_key"],
            "month_label": slot["month_label"],
            "short_label": slot["short_label"],
            "is_selected": slot["is_selected"],
            "fee_cash": float(money_dec(slot["fee_cash"])),
            "fee_online": float(money_dec(slot["fee_online"])),
            "fee_total": float(f_tot),
            "teacher_salary_cash": float(money_dec(slot["teacher_salary_cash"])),
            "teacher_salary_online": float(money_dec(slot["teacher_salary_online"])),
            "teacher_salary_total": float(t_sal),
            "staff_salary_cash": float(money_dec(slot["staff_salary_cash"])),
            "staff_salary_online": float(money_dec(slot["staff_salary_online"])),
            "staff_salary_total": float(s_sal),
            "total_salary_expense": float(tot_sal),
            "net_surplus": float(money_dec(f_tot - tot_sal)),
        })

    # Chronological Financial Transaction History + Cumulative Net Movement
    tx_history.sort(key=lambda x: (x.get("sort_ts", ""), x.get("transaction_id", "")))
    running = D0
    for tx in tx_history:
        running += money_dec(tx["incoming_amount"]) - money_dec(tx["outgoing_amount"])
        tx["cumulative_net_movement"] = float(running)

    fee_rows.sort(key=lambda r: r.get("payment_datetime", ""), reverse=True)
    teacher_rows.sort(key=lambda r: r.get("payment_date", ""), reverse=True)
    staff_rows.sort(key=lambda r: r.get("payment_date", ""), reverse=True)

    return {
        "period_type": period_clean,
        "period_label": period_label,
        "year_label": yr_label,
        "year_mode": year_mode,
        "cutoff_date": end_dt.strftime("%Y-%m-%d") if end_dt else "",
        "timezone": "Asia/Kolkata",
        "report_type": report_type,
        "scope_branch": allowed_branch or branch or "All Branches",
        "balance_label": "Net Fee Collection After Salary Expenses",
        "has_opening_balance": False,
        "applied_filters": {
            "branch": allowed_branch or branch or "ALL",
            "firm_code": firm_code or "ALL",
            "standard": standard or "ALL",
            "batch": batch or "ALL",
            "payment_mode": payment_mode or "ALL",
            "student_fee_status": student_fee_status or "ALL",
            "teacher_salary_status": teacher_salary_status or "ALL",
            "staff_salary_status": staff_salary_status or "ALL",
            "search": search_query or "",
        },
        "generated_by": generated_by,
        "generated_at": datetime.now().strftime("%d %b %Y, %I:%M %p"),
        "firms_meta": visible_firms,
        "visible_firm_codes": [f["firm_code"] for f in visible_firms],
        "summary": {
            # Student KPIs
            "total_students": sum(scoped_by_firm[f["firm_code"]]["student_count"] for f in visible_firms),
            "fully_paid_students": sum(scoped_by_firm[f["firm_code"]]["fully_paid_students"] for f in visible_firms),
            "partially_paid_students": sum(scoped_by_firm[f["firm_code"]]["partially_paid_students"] for f in visible_firms),
            "unpaid_students": sum(scoped_by_firm[f["firm_code"]]["unpaid_students"] for f in visible_firms),
            "total_assigned_fees": float(_sum_fld("total_assigned_fees")),
            "total_approved_discounts": float(_sum_fld("total_approved_discounts")),
            "total_payable_fees": float(_sum_fld("total_payable_fees")),
            "total_pending_fees": float(_sum_fld("student_pending_fees")),
            "total_advance_credit": float(_sum_fld("student_advance_credit")),
            "total_fees_collected": float(total_fees_collected),
            "total_cash_collection": float(total_cash_collection),
            "total_online_collection": float(total_online_collection),
            # Teacher KPIs
            "total_teachers": len(all_teacher_ids_union),
            "total_teacher_salary_payable": float(total_teacher_salary_payable),
            "total_teacher_salary_paid": float(total_teacher_salary_paid),
            "total_teacher_salary_cash": float(total_teacher_salary_cash),
            "total_teacher_salary_online": float(total_teacher_salary_online),
            "total_pending_teacher_salary": float(total_teacher_salary_pending),
            # Staff KPIs
            "total_staff": len(all_staff_ids_union),
            "total_staff_salary_payable": float(total_staff_salary_payable),
            "total_staff_salary_paid": float(total_staff_salary_paid),
            "total_staff_salary_cash": float(total_staff_salary_cash),
            "total_staff_salary_online": float(total_staff_salary_online),
            "total_pending_staff_salary": float(total_staff_salary_pending),
            # Firm Financial Summary KPIs
            "total_income": float(total_fees_collected),
            "total_salary_expenses": float(total_salary_expenses),
            "total_cash_expenses": float(total_cash_expenses),
            "total_online_expenses": float(total_online_expenses),
            "net_cash_movement": float(money_dec(total_cash_collection - total_cash_expenses)),
            "net_online_movement": float(money_dec(total_online_collection - total_online_expenses)),
            "total_pending_salary": float(total_pending_salary),
            "unallocated_teacher_salary_pending": float(money_dec(unallocated_teacher_pending)),
            "unallocated_staff_salary_pending": float(money_dec(unallocated_staff_pending)),
            "net_surplus": float(net_surplus),
            "expected_surplus_after_pending_salary": float(expected_after_pending),
            # Books fee (kept separate!)
            "total_books_fee": float(_sum_fld("books_fee_total")),
            "total_books_paid": float(_sum_fld("books_fee_paid")),
            "total_books_remaining": float(_sum_fld("books_fee_remaining")),
        },
        "by_firm": scoped_by_firm,
        "yearly_by_firm": scoped_yearly_by_firm,
        "consolidated_rows": consolidated_rows,
        "monthly_breakdown": monthly_breakdown,
        "student_fees": {
            "rows": fee_rows,
            "student_wise": student_wise_rows,
            "standard_batch_summary": std_batch_list,
        },
        "teacher_salary": {
            "rows": teacher_rows,
            "teacher_wise": teacher_wise_list,
        },
        "staff_salary": {
            "rows": staff_rows,
            "staff_wise": staff_wise_list,
        },
        "transaction_history": tx_history,
        "discrepancies": discrepancies,
    }


async def _load_mongo_snapshot() -> Tuple[List[Dict], List[Dict], List[Dict], List[Dict], List[Dict], List[Dict]]:
    """Load real MongoDB collections into normalized dicts for the centralized engine."""
    users = await User.find_all().to_list()
    user_map: Dict[str, Tuple[str, str]] = {
        str(u.id): (u.full_name or "", u.email or "") for u in users
    }

    students = await Student.find_all().to_list()
    students_raw: List[Dict[str, Any]] = []
    for s in students:
        s_name = getattr(s, "full_name", None) or ""
        s_email = getattr(s, "email", None) or ""
        uid = _extract_ref_id(getattr(s, "user", None))
        if uid and uid in user_map:
            s_name = s_name or user_map[uid][0]
            s_email = s_email or user_map[uid][1]
        students_raw.append({
            "id": str(s.id),
            "student_id": getattr(s, "student_id", "") or "N/A",
            "name": s_name or "Student",
            "email": s_email,
            "mobile_number": getattr(s, "mobile_number", "") or "",
            "parent_name": getattr(s, "parent_name", "") or "--",
            "parent_mobile": getattr(s, "father_mobile", None) or getattr(s, "parent_mobile", None) or getattr(s, "mother_mobile", None) or "",
            "branch": getattr(s, "branch", "") or "",
            "standard": getattr(s, "standard", "") or "",
            "batch": getattr(s, "academic_batch", None) or getattr(s, "batch", "") or "",
            "session": getattr(s, "session", "") or "",
            "center_type": getattr(s, "center_type", None) or "",
            "institution_name": getattr(s, "institution_name", None) or "",
            "admission_date": getattr(s, "admission_date", None),
            "admission_confirmation_status": getattr(s, "admission_confirmation_status", None) or "CONFIRMED",
            "academic_year": getattr(s, "academic_year", None) or "2026-2027",
            "original_fees": getattr(s, "original_fees", 0.0) or 0.0,
            "discount_amount": getattr(s, "discount_amount", 0.0) or 0.0,
            "total_fees": getattr(s, "total_fees", 0.0) or 0.0,
            "paid_fees": getattr(s, "paid_fees", 0.0) or 0.0,
            "books_fee_total": getattr(s, "books_fee_total", 0.0) or 0.0,
            "books_fee_paid": getattr(s, "books_fee_paid", 0.0) or 0.0,
        })

    fee_payments = await FeePayment.find_all().to_list()
    fee_payments_raw = [
        {
            "id": str(p.id),
            "student_ref_id": _extract_ref_id(getattr(p, "student", None)),
            "amount_paid": getattr(p, "amount_paid", 0.0) or 0.0,
            "payment_date": getattr(p, "payment_date", None),
            "payment_method": getattr(p, "payment_method", "") or "",
            "transaction_reference": getattr(p, "transaction_reference", "") or "--",
            "receipt_number": getattr(p, "receipt_number", None),
            "remarks": getattr(p, "remarks", "") or "",
            "branch": getattr(p, "branch", None),
            "standard": getattr(p, "standard", None),
            "batch": getattr(p, "batch", None),
            "parent_name": getattr(p, "parent_name", None),
            "firm_code": getattr(p, "firm_code", None),
            "firm_name": getattr(p, "firm_name", None),
            "registered_firm_code": getattr(p, "registered_firm_code", None),
            "installment_number": getattr(p, "installment_number", None),
            "payment_status": getattr(p, "payment_status", "SUCCESS") or "SUCCESS",
            "transaction_type": getattr(p, "transaction_type", "FEE_COLLECTION") or "FEE_COLLECTION",
            "collected_by": getattr(p, "collected_by", None),
            "cash_paid_by": getattr(p, "cash_paid_by", None),
            "cash_received_by": getattr(p, "cash_received_by", None),
        }
        for p in fee_payments
    ]

    teachers = await Teacher.find_all().to_list()
    teachers_raw: List[Dict[str, Any]] = []
    for t in teachers:
        uid = _extract_ref_id(getattr(t, "user", None))
        t_name = user_map[uid][0] if (uid and uid in user_map) else ""
        teachers_raw.append({
            "id": str(t.id),
            "name": t_name or getattr(t, "employee_id", None) or "Faculty",
            "employee_id": getattr(t, "employee_id", "") or "",
            "branch": getattr(t, "branch", "") or "",
            "assigned_batches": list(getattr(t, "assigned_batches", []) or []),
            "designation": ", ".join(getattr(t, "subjects", []) or []) or "Faculty",
        })

    salary_docs = await SalaryPayment.find_all().to_list()
    salary_docs_raw = [
        {
            "id": str(s.id),
            "teacher_ref_id": _extract_ref_id(getattr(s, "teacher", None)),
            "employee_id": getattr(s, "employee_id", None),
            "month_name": getattr(s, "month_name", "") or "",
            "base_salary": getattr(s, "base_salary", 0.0) or 0.0,
            "allowances": getattr(s, "allowances", 0.0) or 0.0,
            "deductions": getattr(s, "deductions", 0.0) or 0.0,
            "net_payable": getattr(s, "net_payable", 0.0) or 0.0,
            "amount_paid": getattr(s, "amount_paid", 0.0) or 0.0,
            "amount_pending": getattr(s, "amount_pending", 0.0) or 0.0,
            "account_type": getattr(s, "account_type", None),
            "firm_code": getattr(s, "firm_code", None),
            "firm_name": getattr(s, "firm_name", None),
            "assigned_firm_code": getattr(s, "assigned_firm_code", None),
            "assigned_firm_name": getattr(s, "assigned_firm_name", None),
            "branch": getattr(s, "branch", None),
            "standard": getattr(s, "standard", None),
            "batch": getattr(s, "batch", None),
            "payment_mode": getattr(s, "payment_mode", None),
            "cash_paid_by": getattr(s, "cash_paid_by", None),
            "cash_received_by": getattr(s, "cash_received_by", None),
            "transaction_ref": getattr(s, "transaction_ref", "--"),
            "remarks": getattr(s, "remarks", "") or "",
            "disbursed_date": getattr(s, "disbursed_date", None),
            "status": getattr(s, "status", "Processing"),
            "installments": [
                {
                    "amount": getattr(i, "amount", 0.0) or 0.0,
                    "date": getattr(i, "date", None),
                    "transaction_ref": getattr(i, "transaction_ref", "--"),
                    "payment_mode": getattr(i, "payment_mode", None),
                    "cash_paid_by": getattr(i, "cash_paid_by", None),
                    "cash_received_by": getattr(i, "cash_received_by", None),
                    "firm_code": getattr(i, "firm_code", None),
                    "firm_name": getattr(i, "firm_name", None),
                    "branch": getattr(i, "branch", None),
                    "standard": getattr(i, "standard", None),
                    "batch": getattr(i, "batch", None),
                    "remarks": getattr(i, "remarks", "") or "",
                }
                for i in (getattr(s, "installments", None) or [])
            ],
        }
        for s in salary_docs
    ]

    staff_members = await StaffMember.find_all().to_list()
    staff_members_raw = [
        {
            "id": str(m.id),
            "staff_name": m.staff_name,
            "employee_id": m.employee_id,
            "designation": m.designation or "Office Staff",
            "branch": m.branch or "",
            "default_firm_code": m.default_firm_code,
            "default_firm_name": m.default_firm_name,
            "monthly_salary": m.monthly_salary or 0.0,
            "status": m.status or "Active",
        }
        for m in staff_members
    ]

    staff_salary_docs = await StaffSalaryPayment.find_all().to_list()
    staff_salary_docs_raw = [
        {
            "id": str(st.id),
            "staff_id": st.staff_id,
            "staff_name": st.staff_name,
            "employee_id": st.employee_id,
            "designation": st.designation or "Office Staff",
            "branch": st.branch,
            "firm_code": st.firm_code,
            "firm_name": st.firm_name,
            "salary_month": st.salary_month,
            "salary_amount": st.salary_amount or 0.0,
            "payment_date": st.payment_date,
            "payment_mode": st.payment_mode,
            "payment_status": getattr(st, "payment_status", "SUCCESS") or "SUCCESS",
            "transaction_type": getattr(st, "transaction_type", "STAFF_SALARY") or "STAFF_SALARY",
            "transaction_ref": st.transaction_ref or "--",
            "remarks": st.remarks or "",
            "created_by": st.created_by,
        }
        for st in staff_salary_docs
    ]
    return students_raw, fee_payments_raw, teachers_raw, salary_docs_raw, staff_members_raw, staff_salary_docs_raw


async def generate_financial_report_data(
    current_user: User,
    report_period: str = "monthly",
    month: Optional[str] = None,
    year: Optional[int] = None,
    year_mode: str = "calendar",
    financial_year: Optional[str] = None,
    branch: Optional[str] = None,
    firm_code: Optional[str] = None,
    standard: Optional[str] = None,
    batch: Optional[str] = None,
    payment_mode: Optional[str] = None,
    report_type: str = "consolidated",
    student_fee_status: Optional[str] = None,
    teacher_salary_status: Optional[str] = None,
    staff_salary_status: Optional[str] = None,
    search: Optional[str] = None,
) -> Dict[str, Any]:
    role_norm = (getattr(current_user, "role", "") or "").lower().replace("-", "_")
    allowed_branch = None
    if role_norm == "admin":
        allowed_branch = normalize_branch_canonical(getattr(current_user, "branch", None)) or "Tarabai Park"

    snapshot = await _load_mongo_snapshot()
    return compute_financial_report_from_records(
        *snapshot,
        generated_by=getattr(current_user, "full_name", None) or "Academy Admin",
        allowed_branch=allowed_branch,
        report_period=report_period,
        month=month,
        year=year,
        year_mode=year_mode,
        financial_year=financial_year,
        branch=branch,
        firm_code=firm_code,
        standard=standard,
        batch=batch,
        payment_mode=payment_mode,
        report_type=report_type,
        student_fee_status=student_fee_status,
        teacher_salary_status=teacher_salary_status,
        staff_salary_status=staff_salary_status,
        search_query=search,
    )


# ---------------------------------------------------------
# Excel Styling & Pre-Computed Total Helpers
# (ZERO blank cached formula cells in Protected View!)
# ---------------------------------------------------------

def _configure_print_setup(ws):
    ws.views.sheetView[0].showGridLines = True
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0


def _style_title_banner(ws, col_count: int, title: str, subtitle: str, meta_line: str):
    last_col = get_column_letter(max(col_count, 3))
    ws.merge_cells(f"A1:{last_col}1")
    c1 = ws["A1"]
    c1.value = title
    c1.font = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
    c1.fill = PatternFill(start_color="8B1216", end_color="8B1216", fill_type="solid")
    c1.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 28

    ws.merge_cells(f"A2:{last_col}2")
    c2 = ws["A2"]
    c2.value = subtitle
    c2.font = Font(name="Calibri", size=11, bold=True, color="1E293B")
    c2.fill = PatternFill(start_color="FEF2F2", end_color="FEF2F2", fill_type="solid")
    c2.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[2].height = 22

    ws.merge_cells(f"A3:{last_col}3")
    c3 = ws["A3"]
    c3.value = meta_line
    c3.font = Font(name="Calibri", size=9, italic=True, color="475569")
    c3.fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    c3.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[3].height = 20
    ws.row_dimensions[4].height = 10


def _write_table_block(
    ws,
    start_row: int,
    headers: List[str],
    rows: List[List[Any]],
    currency_cols: Optional[set] = None,
    int_cols: Optional[set] = None,
    date_cols: Optional[set] = None,
    sum_cols: Optional[set] = None,
    total_label: str = "GRAND TOTAL",
    enable_autofilter: bool = True,
    empty_message: str = "No records found for the selected filters.",
    highlight_pending_cols: Optional[set] = None,
) -> int:
    currency_cols = currency_cols or set()
    int_cols = int_cols or set()
    date_cols = date_cols or set()
    sum_cols = sum_cols or set()
    highlight_pending_cols = highlight_pending_cols or set()

    header_fill = PatternFill(start_color="8B1216", end_color="8B1216", fill_type="solid")
    header_font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    alt_fill = PatternFill(start_color="FFF9F9", end_color="FFF9F9", fill_type="solid")
    total_fill = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
    pending_fill = PatternFill(start_color="FEF2F2", end_color="FEF2F2", fill_type="solid")
    total_font = Font(name="Calibri", size=10, bold=True, color="0F172A")
    neg_font = Font(name="Calibri", size=10, bold=True, color="B91C1C")
    border = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1"),
    )

    ws.row_dimensions[start_row].height = 26
    for col_idx, h in enumerate(headers, 1):
        c = ws.cell(row=start_row, column=col_idx, value=h)
        c.fill = header_fill
        c.font = header_font
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = border

    data_start = start_row + 1
    curr_row = data_start
    if not rows:
        ws.row_dimensions[curr_row].height = 22
        last_c = get_column_letter(max(len(headers), 1))
        if len(headers) > 1:
            ws.merge_cells(f"A{curr_row}:{last_c}{curr_row}")
        c_emp = ws.cell(row=curr_row, column=1, value=empty_message)
        c_emp.font = Font(name="Calibri", size=10, italic=True, color="64748B")
        c_emp.alignment = Alignment(horizontal="center", vertical="center")
        for col_idx in range(1, len(headers) + 1):
            ws.cell(row=curr_row, column=col_idx).border = border
        curr_row += 1
        data_end = data_start - 1
    else:
        for idx, row_vals in enumerate(rows):
            ws.row_dimensions[curr_row].height = 20
            for col_idx, val in enumerate(row_vals, 1):
                c = ws.cell(row=curr_row, column=col_idx, value=val)
                c.font = Font(name="Calibri", size=10, color="0F172A")
                c.border = border
                if idx % 2 == 1:
                    c.fill = alt_fill
                if col_idx in currency_cols:
                    num_v = float(money_dec(val)) if isinstance(val, (int, float, Decimal)) else val
                    c.value = num_v
                    c.alignment = Alignment(horizontal="right", vertical="center")
                    c.number_format = "₹#,##0.00;[Red]-₹#,##0.00"
                    if isinstance(num_v, (int, float)) and num_v < 0:
                        c.font = neg_font
                    elif col_idx in highlight_pending_cols and isinstance(num_v, (int, float)) and num_v > 0:
                        c.fill = pending_fill
                        c.font = Font(name="Calibri", size=10, bold=True, color="B91C1C")
                elif col_idx in int_cols:
                    c.alignment = Alignment(horizontal="right", vertical="center")
                    c.number_format = "#,##0"
                elif col_idx in date_cols:
                    c.alignment = Alignment(horizontal="center", vertical="center")
                    if val and val != "--":
                        try:
                            if isinstance(val, str) and len(val) == 10 and val[4] == "-":
                                c.value = datetime.strptime(val, "%Y-%m-%d")
                            c.number_format = "dd-mmm-yyyy"
                        except Exception:
                            pass
                else:
                    c.alignment = Alignment(horizontal="left", vertical="center")
            curr_row += 1
        data_end = curr_row - 1

    if enable_autofilter and len(headers) > 0 and data_end >= data_start:
        ws.auto_filter.ref = f"A{start_row}:{get_column_letter(len(headers))}{data_end}"

    if sum_cols:
        ws.row_dimensions[curr_row].height = 22
        for col_idx in range(1, len(headers) + 1):
            c = ws.cell(row=curr_row, column=col_idx)
            c.fill = total_fill
            c.font = total_font
            c.border = border
            if col_idx == 1:
                c.value = total_label
                c.alignment = Alignment(horizontal="left", vertical="center")
            elif col_idx in sum_cols:
                # Pre-computed exact Decimal total (visible even in Excel Protected View!)
                if col_idx in int_cols:
                    total_i = sum(
                        int(r[col_idx - 1])
                        for r in rows
                        if col_idx - 1 < len(r) and isinstance(r[col_idx - 1], (int, float, Decimal))
                    )
                    c.value = total_i
                    c.alignment = Alignment(horizontal="right", vertical="center")
                    c.number_format = "#,##0"
                else:
                    total_d = sum(
                        (
                            money_dec(r[col_idx - 1])
                            for r in rows
                            if col_idx - 1 < len(r) and isinstance(r[col_idx - 1], (int, float, Decimal))
                        ),
                        D0,
                    )
                    c.value = float(total_d)
                    c.alignment = Alignment(horizontal="right", vertical="center")
                    c.number_format = "₹#,##0.00;[Red]-₹#,##0.00"
                    if total_d < D0:
                        c.font = neg_font
        curr_row += 1

    return curr_row


def _autofit_sheet(ws, skip_rows: Optional[set] = None, currency_cols: Optional[set] = None):
    skip_rows = skip_rows or {1, 2, 3, 4}
    currency_cols = currency_cols or set()
    merged_rows = set()
    for rng in ws.merged_cells.ranges:
        for r in range(rng.min_row, rng.max_row + 1):
            merged_rows.add(r)

    for col in ws.columns:
        col_idx = col[0].column
        col_letter = get_column_letter(col_idx)
        max_len = 0
        for cell in col:
            if cell.row in skip_rows or cell.row in merged_rows:
                continue
            if col_idx == 1 and cell.value and not any(ws.cell(row=cell.row, column=c_i).value is not None for c_i in range(2, min(ws.max_column + 1, 6))):
                continue
            val = cell.value
            if val is not None:
                s = f"₹{val:,.2f}" if (col_idx in currency_cols and isinstance(val, (int, float))) else str(val)
                max_len = max(max_len, len(s))
        min_w = 18 if col_idx in currency_cols else 14
        ws.column_dimensions[col_letter].width = min(max(max_len + 4, min_w), 40)
    _configure_print_setup(ws)


def build_financial_excel_bytes(report_data: Dict[str, Any]) -> bytes:
    """
    Build styled, Protected-View-safe Excel workbooks with pre-computed exact
    totals strictly isolated per requested report_type:
      - student_fees        -> Student fees ONLY (no teacher/staff salary)
      - teacher_salary      -> Teacher salary ONLY (no student fee/staff salary)
      - staff_salary        -> Staff salary ONLY (no student fee/teacher salary)
      - consolidated / firm_wise -> Complete 24-row matrix, income/expense/surplus,
                                    transaction history & per-firm tabs
      - transaction_history -> Chronological financial transaction ledger
    """
    wb = openpyxl.Workbook()
    period_label = report_data["period_label"]
    year_label = report_data["year_label"]
    rpt_type = str(report_data.get("report_type") or "consolidated").strip().lower()
    period_type = str(report_data.get("period_type") or "monthly").strip().lower()
    is_monthly_period = (period_type == "monthly")
    is_student_only = (rpt_type == "student_fees")
    is_teacher_only = (rpt_type == "teacher_salary")
    is_staff_only = (rpt_type == "staff_salary")
    is_tx_only = (rpt_type == "transaction_history")
    is_combined = not (is_student_only or is_teacher_only or is_staff_only or is_tx_only)

    visible_firms = report_data.get("firms_meta") or []
    firm_order = [f["firm_code"] for f in visible_firms]
    num_firms = len(firm_order)
    is_single_firm = (num_firms == 1)
    scope_label = report_data.get("scope_branch") or "All Branches"
    scope_tag = (
        "ALL FOUR FIRMS" if num_firms == 4
        else (visible_firms[0]["display_name"] if is_single_firm else f"{scope_label.upper()} BRANCH")
    )

    af = report_data.get("applied_filters") or {}
    filter_parts = []
    if af.get("firm_code") and str(af["firm_code"]).upper() != "ALL":
        f_obj = FIRM_BY_CODE.get(str(af["firm_code"]).upper())
        filter_parts.append(f"Firm: {f_obj['display_name'] if f_obj else af['firm_code']}")
    if af.get("standard") and str(af["standard"]).upper() != "ALL":
        filter_parts.append(f"Std: {af['standard']}")
    if af.get("batch") and str(af["batch"]).upper() != "ALL":
        filter_parts.append(f"Batch: {af['batch']}")
    if af.get("payment_mode") and str(af["payment_mode"]).upper() != "ALL":
        filter_parts.append(f"Mode: {af['payment_mode']}")
    filter_str = f"  |  Filters: {', '.join(filter_parts)}" if filter_parts else ""
    meta_line = (
        f"Reporting Period: {period_label}  |  Yearly Window: {year_label}  |  Cutoff: {report_data.get('cutoff_date','')} (IST){filter_str}  |  "
        f"Generated By: {report_data['generated_by']} on {report_data['generated_at']}"
    )

    title_map = {
        "teacher_salary": f"TEACHER SALARY REPORT ({scope_tag})",
        "staff_salary": f"NON-TEACHING STAFF SALARY REPORT ({scope_tag})",
        "student_fees": f"STUDENT FEE COLLECTION REPORT ({scope_tag})",
        "consolidated": f"CONSOLIDATED FINANCIAL REPORT ({scope_tag})",
        "firm_wise": f"FIRM FINANCIAL AUDIT REPORT ({scope_tag})",
        "transaction_history": f"FINANCIAL TRANSACTION HISTORY ({scope_tag})",
    }

    yearly_by_firm = report_data.get("yearly_by_firm") or {}
    by_firm = report_data.get("by_firm") or {}
    s_data = report_data["summary"]

    bold_section = Font(name="Calibri", size=11, bold=True, color="8B1216")
    fee_highlight = PatternFill(start_color="EFF6FF", end_color="EFF6FF", fill_type="solid")
    summary_highlight = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
    net_highlight = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")
    selected_month_fill = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")

    def _add_sec(ws, r: int, txt: str) -> int:
        c = ws.cell(row=r, column=1, value=txt)
        c.font = bold_section
        ws.row_dimensions[r].height = 22
        return r + 1

    def _highlight_row(ws, row_idx: int, col_count: int, fill, color: str):
        for ci in range(1, col_count + 1):
            ws.cell(row=row_idx, column=ci).fill = fill
            ws.cell(row=row_idx, column=ci).font = Font(name="Calibri", size=10, bold=True, color=color)

    # Standalone Transaction History workbook
    if is_tx_only:
        ws_tx = wb.active
        ws_tx.title = "Transaction History"
        tx_headers = [
            "Date & Time (IST)", "Firm Name", "Branch", "Transaction Type",
            "Category", "Student / Employee Name", "ID", "Description",
            "Receipt / Ref", "Payment Mode", "Incoming (₹)", "Outgoing (₹)",
            "Status", "Processed By", "Cumulative Net Movement (₹)"
        ]
        _style_title_banner(
            ws_tx, len(tx_headers),
            visible_firms[0]["full_title"].upper() if is_single_firm else "SHUBHAM ACADEMY GROUP — KOLHAPUR",
            f"{title_map['transaction_history']} — {period_label.upper()}",
            meta_line,
        )
        tx_rows_data = [
            [
                t["datetime"], t["firm_name"], t["branch"], t["transaction_type"],
                t["category"], t["party_name"], t["party_id"], t["description"],
                t["reference"], t["payment_mode"], t["incoming_amount"], t["outgoing_amount"],
                t["status"], t["processed_by"], t["cumulative_net_movement"],
            ]
            for t in (report_data.get("transaction_history") or [])
        ]
        _write_table_block(
            ws_tx, 5, tx_headers, tx_rows_data,
            currency_cols={11, 12, 15}, sum_cols={11, 12},
            total_label="TOTAL INCOMING / OUTGOING",
            empty_message="No financial transactions found for the selected filters.",
        )
        ws_tx.freeze_panes = "C6"
        _autofit_sheet(ws_tx, currency_cols={11, 12, 15})
        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()

    # ---------------------------------------------------------
    # SHEET 1: Summary (Scoped strictly to rpt_type)
    # ---------------------------------------------------------
    ws_sum = wb.active
    if is_student_only:
        ws_sum.title = "Fee Collection Summary"
    elif is_teacher_only:
        ws_sum.title = "Teacher Salary Summary"
    elif is_staff_only:
        ws_sum.title = "Staff Salary Summary"
    else:
        ws_sum.title = "Consolidated Summary"

    if is_single_firm:
        vf = visible_firms[0]
        fc = vf["firm_code"]
        b = by_firm.get(fc, {})
        yb = yearly_by_firm.get(fc, b)
        hdrs = (
            ["Financial Category", f"Period ({period_label})", f"Yearly ({year_label})", "Notes"]
            if is_monthly_period
            else ["Financial Category", f"Yearly Total ({year_label})", "Notes"]
        )
        c_cols = {2, 3} if is_monthly_period else {2}

        def _r(lbl, mv, yv, note=""):
            return [lbl, mv, yv, note] if is_monthly_period else [lbl, yv, note]

        hi_list: List[Tuple[int, Any, str]] = []
        if is_student_only:
            s_rows = [
                _r("Registered Students", b.get("student_count", 0), yb.get("student_count", 0), "Active roster"),
                _r("Total Assigned Fees", b.get("total_assigned_fees", 0), yb.get("total_assigned_fees", 0), "Before discount"),
                _r("Approved Discounts", b.get("total_approved_discounts", 0), yb.get("total_approved_discounts", 0), "Approved concessions"),
                _r("Final Payable Fees", b.get("total_payable_fees", 0), yb.get("total_payable_fees", 0), "Assigned − Discount"),
                _r("Cash Fee Collection", b.get("fee_cash", 0), yb.get("fee_cash", 0), "Net actual cash"),
                _r("Online Fee Collection", b.get("fee_online", 0), yb.get("fee_online", 0), "UPI / NEFT / Card / Online"),
                _r("TOTAL FEES COLLECTED", b.get("fee_total", 0), yb.get("fee_total", 0), f"{b.get('fee_count',0)} receipt(s) in period"),
                _r("Pending Student Fees", b.get("student_pending_fees", 0), yb.get("student_pending_fees", 0), "Payable − Cumulative Paid"),
            ]
            hi_list = [(12, fee_highlight, "1E3A8A")]
            int_rows = {6}
        elif is_teacher_only:
            s_rows = [
                _r("Teacher Count", b.get("teacher_count", 0), yb.get("teacher_count", 0), "Unique teachers in scope"),
                _r("Teacher Salary Payable", b.get("teacher_salary_payable", 0), yb.get("teacher_salary_payable", 0), "Obligation for salary month"),
                _r("Teacher Salary Paid — Cash", b.get("teacher_salary_cash", 0), yb.get("teacher_salary_cash", 0), "Actual cash payout"),
                _r("Teacher Salary Paid — Online", b.get("teacher_salary_online", 0), yb.get("teacher_salary_online", 0), "Bank / NEFT / UPI payout"),
                _r("TOTAL TEACHER SALARY PAID", b.get("teacher_salary_total", 0), yb.get("teacher_salary_total", 0), f"{b.get('teacher_salary_count',0)} payout(s)"),
                _r("Pending Teacher Salary", b.get("teacher_salary_pending", 0), yb.get("teacher_salary_pending", 0), "Payable − Paid"),
            ]
            hi_list = [(10, summary_highlight, "7C2D12")]
            int_rows = {6}
        elif is_staff_only:
            s_rows = [
                _r("Staff Count", b.get("staff_count", 0), yb.get("staff_count", 0), "Non-teaching staff"),
                _r("Staff Salary Payable", b.get("staff_salary_payable", 0), yb.get("staff_salary_payable", 0), "Obligation for salary month"),
                _r("Staff Salary Paid — Cash", b.get("staff_salary_cash", 0), yb.get("staff_salary_cash", 0), "Actual cash payout"),
                _r("Staff Salary Paid — Online", b.get("staff_salary_online", 0), yb.get("staff_salary_online", 0), "Bank / NEFT / UPI payout"),
                _r("TOTAL STAFF SALARY PAID", b.get("staff_salary_total", 0), yb.get("staff_salary_total", 0), f"{b.get('staff_salary_count',0)} payout(s)"),
                _r("Pending Staff Salary", b.get("staff_salary_pending", 0), yb.get("staff_salary_pending", 0), "Payable − Paid"),
            ]
            hi_list = [(10, summary_highlight, "7C2D12")]
            int_rows = {6}
        else:
            s_rows = [
                _r(cr["category"], cr.get(fc, 0), _yearly_val_for_category(yb, cr["category"]), "")
                for cr in report_data["consolidated_rows"]
            ]
            int_rows = {6}
            hi_list = [
                (12, fee_highlight, "1E3A8A"),
                (24, summary_highlight, "7C2D12"),
                (28, net_highlight, "065F46"),
                (29, net_highlight, "065F46"),
            ]

        _style_title_banner(
            ws_sum, len(hdrs),
            vf["full_title"].upper(),
            f"{title_map.get(rpt_type, 'FIRM FINANCIAL REPORT')} — {period_label.upper()}",
            f"Firm Code: {fc}  |  Timing: {vf['timing']}  |  {meta_line}",
        )
        _write_table_block(ws_sum, 5, hdrs, s_rows, currency_cols=c_cols, enable_autofilter=False)
        for ri in int_rows:
            for ci in c_cols:
                ws_sum.cell(row=ri, column=ci).number_format = "#,##0"
        for ri, fl, clr in hi_list:
            if ri <= 5 + len(s_rows):
                _highlight_row(ws_sum, ri, len(hdrs), fl, clr)
        ws_sum.freeze_panes = "B6"
        _autofit_sheet(ws_sum, currency_cols=c_cols)
    else:
        combined_hdr = "Combined Total (All 4 Firms)" if num_firms == 4 else f"Combined Total ({scope_label})"
        matrix_hdrs = ["Financial Category"] + [f["display_name"] for f in visible_firms] + [combined_hdr]
        matrix_cols = len(matrix_hdrs)

        if is_student_only:
            specs = [
                ("Registered Students", "student_count", False),
                ("Total Assigned Fees", "total_assigned_fees", True),
                ("Approved Discounts", "total_approved_discounts", True),
                ("Final Payable Fees", "total_payable_fees", True),
                ("Cash Fee Collection", "fee_cash", True),
                ("Online Fee Collection", "fee_online", True),
                ("Total Fees Collected", "fee_total", True),
                ("Pending Student Fees", "student_pending_fees", True),
            ]
        elif is_teacher_only:
            specs = [
                ("Teacher Count", "teacher_count", False),
                ("Teacher Salary Payable", "teacher_salary_payable", True),
                ("Teacher Salary Paid – Cash", "teacher_salary_cash", True),
                ("Teacher Salary Paid – Online", "teacher_salary_online", True),
                ("Total Teacher Salary Paid", "teacher_salary_total", True),
                ("Pending Teacher Salary", "teacher_salary_pending", True),
            ]
        elif is_staff_only:
            specs = [
                ("Staff Count", "staff_count", False),
                ("Staff Salary Payable", "staff_salary_payable", True),
                ("Staff Salary Paid – Cash", "staff_salary_cash", True),
                ("Staff Salary Paid – Online", "staff_salary_online", True),
                ("Total Staff Salary Paid", "staff_salary_total", True),
                ("Pending Staff Salary", "staff_salary_pending", True),
            ]
        else:
            specs = [(cr["category"], None, cr.get("is_currency", True)) for cr in report_data["consolidated_rows"]]

        m_rows: List[List[Any]] = []
        int_row_nums = set()
        for idx, (lbl, fld, is_curr) in enumerate(specs):
            r_num = 6 + idx
            if not is_curr:
                int_row_nums.add(r_num)
            if fld is None:
                cr = report_data["consolidated_rows"][idx]
                vals = [cr.get(fc, 0) for fc in firm_order]
                comb = cr.get("combined_total", 0)
            else:
                vals = [by_firm.get(fc, {}).get(fld, 0) for fc in firm_order]
                comb = int(sum(vals)) if not is_curr else float(sum((money_dec(v) for v in vals), D0))
            m_rows.append([lbl] + vals + [comb])

        second_cols = 9 if is_combined else (8 if is_monthly_period else 5)
        banner_cols = max(matrix_cols, second_cols)
        _style_title_banner(
            ws_sum, banner_cols,
            "SHUBHAM ACADEMY GROUP — KOLHAPUR",
            f"{title_map.get(rpt_type, 'FINANCIAL REPORT')} — {period_label.upper()}",
            meta_line,
        )
        next_r = _write_table_block(
            ws_sum, 5, matrix_hdrs, m_rows,
            currency_cols=set(range(2, matrix_cols + 1)),
            enable_autofilter=False,
        )
        for ir in int_row_nums:
            for ci in range(2, matrix_cols + 1):
                ws_sum.cell(row=ir, column=ci).number_format = "#,##0"

        if is_student_only:
            _highlight_row(ws_sum, 12, matrix_cols, fee_highlight, "1E3A8A")
        elif is_teacher_only or is_staff_only:
            _highlight_row(ws_sum, 10, matrix_cols, summary_highlight, "7C2D12")
        else:
            _highlight_row(ws_sum, 12, matrix_cols, fee_highlight, "1E3A8A")
            _highlight_row(ws_sum, 24, matrix_cols, summary_highlight, "7C2D12")
            _highlight_row(ws_sum, 28, matrix_cols, net_highlight, "065F46")
            _highlight_row(ws_sum, 29, matrix_cols, net_highlight, "065F46")

        # Yearly / Monthly Comparison Table
        next_r += 2
        if is_student_only or is_teacher_only or is_staff_only:
            if is_student_only:
                ck, ok, tk, noun = "fee_cash", "fee_online", "fee_total", "Fee Collection"
            elif is_teacher_only:
                ck, ok, tk, noun = "teacher_salary_cash", "teacher_salary_online", "teacher_salary_total", "Teacher Salary"
            else:
                ck, ok, tk, noun = "staff_salary_cash", "staff_salary_online", "staff_salary_total", "Staff Salary"
            next_r = _add_sec(
                ws_sum, next_r,
                f"Firm-wise Monthly ({period_label}) vs Yearly ({year_label}) {noun}" if is_monthly_period else f"Firm-wise Yearly {noun} ({year_label})"
            )
            yf_rows = []
            for vf_i in visible_firms:
                fc_i = vf_i["firm_code"]
                pb = by_firm.get(fc_i, {})
                yb = yearly_by_firm.get(fc_i, {})
                if is_monthly_period:
                    yf_rows.append([
                        vf_i["display_name"], vf_i["branch"],
                        pb.get(ck, 0), pb.get(ok, 0), pb.get(tk, 0),
                        yb.get(ck, 0), yb.get(ok, 0), yb.get(tk, 0),
                    ])
                else:
                    yf_rows.append([
                        vf_i["display_name"], vf_i["branch"],
                        yb.get(ck, 0), yb.get(ok, 0), yb.get(tk, 0),
                    ])
            yf_hdrs = (
                ["Firm Name", "Branch", "Monthly Cash", "Monthly Online", "Monthly Total", "Yearly Cash", "Yearly Online", "Yearly Total"]
                if is_monthly_period
                else ["Firm Name", "Branch", "Yearly Cash", "Yearly Online", "Yearly Total"]
            )
            c_yf = {3, 4, 5, 6, 7, 8} if is_monthly_period else {3, 4, 5}
            _write_table_block(
                ws_sum, next_r, yf_hdrs, yf_rows,
                currency_cols=c_yf, sum_cols=c_yf,
                total_label=f"ALL FIRMS TOTAL ({year_label})",
                enable_autofilter=False,
            )
        else:
            next_r = _add_sec(ws_sum, next_r, f"Firm-wise Yearly Income, Expenses & Surplus ({year_label})")
            yf_rows = [
                [
                    vf_i["display_name"], vf_i["branch"],
                    yearly_by_firm.get(vf_i["firm_code"], {}).get("fee_cash", 0),
                    yearly_by_firm.get(vf_i["firm_code"], {}).get("fee_online", 0),
                    yearly_by_firm.get(vf_i["firm_code"], {}).get("fee_total", 0),
                    yearly_by_firm.get(vf_i["firm_code"], {}).get("teacher_salary_total", 0),
                    yearly_by_firm.get(vf_i["firm_code"], {}).get("staff_salary_total", 0),
                    yearly_by_firm.get(vf_i["firm_code"], {}).get("total_salary_expense", 0),
                    yearly_by_firm.get(vf_i["firm_code"], {}).get("net_surplus", 0),
                ]
                for vf_i in visible_firms
            ]
            _write_table_block(
                ws_sum, next_r,
                ["Firm Name", "Branch", "Yearly Cash Fee", "Yearly Online Fee", "Yearly Income", "Yearly Teacher Salary", "Yearly Staff Salary", "Yearly Expenses", "Yearly Net Surplus"],
                yf_rows,
                currency_cols={3, 4, 5, 6, 7, 8, 9},
                sum_cols={3, 4, 5, 6, 7, 8, 9},
                total_label=f"ALL FIRMS YEARLY TOTAL ({year_label})",
                enable_autofilter=False,
            )
        ws_sum.freeze_panes = "B6"
        _autofit_sheet(ws_sum, currency_cols=set(range(2, banner_cols + 1)))

    # ---------------------------------------------------------
    # SHEET 2: Monthly Breakdown (Pre-computed totals, scoped)
    # ---------------------------------------------------------
    mb = report_data.get("monthly_breakdown") or []
    if mb:
        ws_m = wb.create_sheet(title="Monthly Breakdown")
        if is_student_only:
            m_hdrs = ["Month", "Cash Fee", "Online Fee", "Total Fee Collected"]
            m_rows = [[m["month_label"], m["fee_cash"], m["fee_online"], m["fee_total"]] for m in mb]
            m_sub = f"MONTHLY STUDENT FEE COLLECTION BREAKDOWN ({year_label.upper()} • {scope_tag})"
            m_cc = {2, 3, 4}
        elif is_teacher_only:
            m_hdrs = ["Month", "Cash Salary", "Online Salary", "Total Teacher Salary Paid"]
            m_rows = [[m["month_label"], m["teacher_salary_cash"], m["teacher_salary_online"], m["teacher_salary_total"]] for m in mb]
            m_sub = f"MONTHLY TEACHER SALARY DISBURSEMENT ({year_label.upper()} • {scope_tag})"
            m_cc = {2, 3, 4}
        elif is_staff_only:
            m_hdrs = ["Month", "Cash Salary", "Online Salary", "Total Staff Salary Paid"]
            m_rows = [[m["month_label"], m["staff_salary_cash"], m["staff_salary_online"], m["staff_salary_total"]] for m in mb]
            m_sub = f"MONTHLY STAFF SALARY DISBURSEMENT ({year_label.upper()} • {scope_tag})"
            m_cc = {2, 3, 4}
        else:
            m_hdrs = ["Month", "Fee Cash", "Fee Online", "Total Income", "Teacher Salary", "Staff Salary", "Total Expenses", "Net Surplus"]
            m_rows = [[m["month_label"], m["fee_cash"], m["fee_online"], m["fee_total"], m["teacher_salary_total"], m["staff_salary_total"], m["total_salary_expense"], m["net_surplus"]] for m in mb]
            m_sub = f"MONTHLY FINANCIAL LEDGER ({year_label.upper()} • {scope_tag})"
            m_cc = {2, 3, 4, 5, 6, 7, 8}
        _style_title_banner(ws_m, len(m_hdrs), "SHUBHAM ACADEMY GROUP — KOLHAPUR" if not is_single_firm else visible_firms[0]["full_title"].upper(), m_sub, meta_line)
        _write_table_block(ws_m, 5, m_hdrs, m_rows, currency_cols=m_cc, sum_cols=m_cc, total_label=f"YEARLY TOTAL ({year_label})")
        for idx_m, m in enumerate(mb):
            if m.get("is_selected"):
                _highlight_row(ws_m, 6 + idx_m, len(m_hdrs), selected_month_fill, "8B1216")
        ws_m.freeze_panes = "B6"
        _autofit_sheet(ws_m, currency_cols=m_cc)

    # ---------------------------------------------------------
    # STUDENT FEE WORKSHEETS
    # ---------------------------------------------------------
    if is_student_only or is_combined:
        sw_list = report_data.get("student_fees", {}).get("student_wise") or []
        sw_hdrs = [
            "Sr. No.", "Student ID", "Student Name", "Admission Date", "Branch",
            "Firm Name", "Standard", "Batch", "Total Assigned Fees", "Approved Discount",
            "Final Payable Fees", "Cash Paid", "Online Paid", "Total Paid Fees",
            "Pending Fees", "Period Collection", "Last Payment Date", "Payment Status"
        ]

        def _to_sw_row(r):
            return [
                r["sr_no"], r["student_id"], r["student_name"], r["admission_date"],
                r["branch"], r["firm_name"], r["standard"], r["batch"],
                r["total_assigned_fees"], r["approved_discount"], r["final_payable_fees"],
                r["cash_paid"], r["online_paid"], r["total_paid_fees"],
                r["pending_fees"], r["period_collection"], r["last_payment_date"], r["payment_status"],
            ]

        ws_sw = wb.create_sheet(title="Student-Wise Fees")
        _style_title_banner(ws_sw, len(sw_hdrs), "SHUBHAM ACADEMY GROUP — KOLHAPUR", f"STUDENT-WISE FEE COLLECTION REPORT ({period_label.upper()} • {scope_tag})", meta_line)
        _write_table_block(
            ws_sw, 5, sw_hdrs, [_to_sw_row(r) for r in sw_list],
            currency_cols={9, 10, 11, 12, 13, 14, 15, 16},
            int_cols={1}, date_cols={4, 17},
            sum_cols={9, 10, 11, 12, 13, 14, 15, 16},
            highlight_pending_cols={15},
            total_label="TOTAL (ALL STUDENTS)",
            empty_message="No registered students found for the selected filters.",
        )
        ws_sw.freeze_panes = "D6"
        _autofit_sheet(ws_sw, currency_cols={9, 10, 11, 12, 13, 14, 15, 16})

        if is_student_only:
            for st_lbl, tab_nm in [("Pending", "Pending Student Fees"), ("Fully Paid", "Fully Paid Students"), ("Partially Paid", "Partially Paid Students"), ("Unpaid", "Unpaid Students")]:
                sub_rows = [r for r in sw_list if (r["pending_fees"] > 0 if st_lbl == "Pending" else r["payment_status"] == st_lbl)]
                ws_st = wb.create_sheet(title=tab_nm[:31])
                _style_title_banner(ws_st, len(sw_hdrs), "SHUBHAM ACADEMY GROUP — KOLHAPUR", f"{tab_nm.upper()} ({scope_tag})", meta_line)
                _write_table_block(
                    ws_st, 5, sw_hdrs, [_to_sw_row(r) for r in sub_rows],
                    currency_cols={9, 10, 11, 12, 13, 14, 15, 16},
                    int_cols={1}, date_cols={4, 17},
                    sum_cols={9, 10, 11, 12, 13, 14, 15, 16},
                    highlight_pending_cols={15},
                    total_label=f"TOTAL ({tab_nm.upper()})",
                    empty_message=f"No {tab_nm.lower()} for the selected filters.",
                )
                ws_st.freeze_panes = "D6"
                _autofit_sheet(ws_st, currency_cols={9, 10, 11, 12, 13, 14, 15, 16})

        # Detailed Payment Transactions
        f_hdrs = [
            "Receipt No", "Payment Date", "Student Name", "Student ID", "Parent Name",
            "Branch", "Receiving Firm", "Standard", "Batch", "Payment Mode",
            "Status", "Cash Paid By", "Cash Received By", "Transaction Ref",
            "Amount Collected", "Remarks"
        ]
        f_rows = report_data.get("student_fees", {}).get("rows") or []
        ws_ft = wb.create_sheet(title="Fee Transactions")
        _style_title_banner(ws_ft, len(f_hdrs), "SHUBHAM ACADEMY GROUP — KOLHAPUR", f"DETAILED FEE PAYMENT TRANSACTIONS ({period_label.upper()} • {scope_tag})", meta_line)
        _write_table_block(
            ws_ft, 5, f_hdrs,
            [[r["receipt_number"], r["payment_date"], r["student_name"], r["student_id"], r["parent_name"], r["branch"], r["firm_name"], r["standard"], r["batch"], r["payment_mode"], r.get("payment_status", "Success"), r.get("cash_paid_by", ""), r.get("cash_received_by", ""), r["transaction_ref"], r["amount_paid"], r["remarks"]] for r in f_rows],
            currency_cols={15}, date_cols={2}, sum_cols={15},
            total_label="TOTAL FEE COLLECTION",
            empty_message="No fee payment receipts found in the selected period.",
        )
        ws_ft.freeze_panes = "A6"
        _autofit_sheet(ws_ft, currency_cols={15})

    # ---------------------------------------------------------
    # TEACHER SALARY WORKSHEETS
    # ---------------------------------------------------------
    if is_teacher_only or is_combined:
        tw_list = report_data.get("teacher_salary", {}).get("teacher_wise") or []
        tw_hdrs = [
            "Sr. No.", "Employee ID", "Teacher Name", "Designation", "Branch",
            "Assigned Firm", "Paying Firm", "Salary Month", "Net Payable Salary",
            "Cash Salary Paid", "Online Salary Paid", "Total Salary Paid",
            "Pending Salary", "Payment Date", "Payment Status"
        ]
        ws_tw = wb.create_sheet(title="Teacher-Wise Salary")
        _style_title_banner(ws_tw, len(tw_hdrs), "SHUBHAM ACADEMY GROUP — KOLHAPUR", f"TEACHER-WISE SALARY REPORT ({period_label.upper()} • {scope_tag})", meta_line)
        _write_table_block(
            ws_tw, 5, tw_hdrs,
            [[r["sr_no"], r["employee_id"], r["teacher_name"], r["designation"], r["branch"], r["assigned_firm"], r["paying_firm"], r["salary_month"], r["net_payable"], r["cash_paid"], r["online_paid"], r["period_total"], r["pending_salary"], r["payment_date"], r["payment_status"]] for r in tw_list],
            currency_cols={9, 10, 11, 12, 13}, int_cols={1}, date_cols={14},
            sum_cols={9, 10, 11, 12, 13}, highlight_pending_cols={13},
            total_label="TOTAL TEACHER SALARY",
            empty_message="No teacher salary records found for the selected filters.",
        )
        ws_tw.freeze_panes = "D6"
        _autofit_sheet(ws_tw, currency_cols={9, 10, 11, 12, 13})

        t_rows = report_data.get("teacher_salary", {}).get("rows") or []
        t_hdrs = ["Payment Date", "Teacher Name", "Employee ID", "Branch", "Paying Firm", "Salary Month", "Payment Mode", "Status", "Cash Paid By", "Cash Received By", "Transaction Ref", "Remarks", "Salary Disbursed"]
        ws_tr = wb.create_sheet(title="Teacher Disbursements")
        _style_title_banner(ws_tr, len(t_hdrs), "SHUBHAM ACADEMY GROUP — KOLHAPUR", f"TEACHER SALARY DISBURSEMENTS ({period_label.upper()} • {scope_tag})", meta_line)
        _write_table_block(
            ws_tr, 5, t_hdrs,
            [[r["payment_date"], r["teacher_name"], r["employee_id"], r["branch"], r["paying_firm"], r["salary_month"], r["payment_mode"], r.get("payment_status", "Success"), r.get("cash_paid_by", ""), r.get("cash_received_by", ""), r["transaction_ref"], r["remarks"], r["salary_amount"]] for r in t_rows],
            currency_cols={13}, date_cols={1}, sum_cols={13},
            total_label="TOTAL TEACHER SALARY DISBURSED",
            empty_message="No teacher salary disbursements found in the selected period.",
        )
        ws_tr.freeze_panes = "A6"
        _autofit_sheet(ws_tr, currency_cols={13})

    # ---------------------------------------------------------
    # STAFF SALARY WORKSHEETS
    # ---------------------------------------------------------
    if is_staff_only or is_combined:
        stfw = report_data.get("staff_salary", {}).get("staff_wise") or []
        stfw_hdrs = [
            "Sr. No.", "Employee ID", "Staff Name", "Designation", "Branch",
            "Assigned Firm", "Paying Firm", "Salary Month", "Net Payable Salary",
            "Cash Salary Paid", "Online Salary Paid", "Total Salary Paid",
            "Pending Salary", "Payment Date", "Payment Status"
        ]
        ws_stw = wb.create_sheet(title="Staff-Wise Salary")
        _style_title_banner(ws_stw, len(stfw_hdrs), "SHUBHAM ACADEMY GROUP — KOLHAPUR", f"NON-TEACHING STAFF SALARY REPORT ({period_label.upper()} • {scope_tag})", meta_line)
        _write_table_block(
            ws_stw, 5, stfw_hdrs,
            [[r["sr_no"], r["employee_id"], r["staff_name"], r["designation"], r["branch"], r["assigned_firm"], r["paying_firm"], r["salary_month"], r["net_payable"], r["cash_paid"], r["online_paid"], r["period_total"], r["pending_salary"], r["payment_date"], r["payment_status"]] for r in stfw],
            currency_cols={9, 10, 11, 12, 13}, int_cols={1}, date_cols={14},
            sum_cols={9, 10, 11, 12, 13}, highlight_pending_cols={13},
            total_label="TOTAL STAFF SALARY",
            empty_message="No staff salary records found for the selected filters.",
        )
        ws_stw.freeze_panes = "D6"
        _autofit_sheet(ws_stw, currency_cols={9, 10, 11, 12, 13})

        s_rows = report_data.get("staff_salary", {}).get("rows") or []
        s_hdrs = ["Payment Date", "Staff Name", "Employee ID", "Designation", "Branch", "Paying Firm", "Salary Month", "Payment Mode", "Status", "Transaction Ref", "Remarks", "Salary Disbursed"]
        ws_sr = wb.create_sheet(title="Staff Disbursements")
        _style_title_banner(ws_sr, len(s_hdrs), "SHUBHAM ACADEMY GROUP — KOLHAPUR", f"STAFF SALARY DISBURSEMENTS ({period_label.upper()} • {scope_tag})", meta_line)
        _write_table_block(
            ws_sr, 5, s_hdrs,
            [[r["payment_date"], r["staff_name"], r["employee_id"], r["designation"], r["branch"], r["paying_firm"], r["salary_month"], r["payment_mode"], r.get("payment_status", "Success"), r["transaction_ref"], r["remarks"], r["salary_amount"]] for r in s_rows],
            currency_cols={12}, date_cols={1}, sum_cols={12},
            total_label="TOTAL STAFF SALARY DISBURSED",
            empty_message="No staff salary disbursements found in the selected period.",
        )
        ws_sr.freeze_panes = "A6"
        _autofit_sheet(ws_sr, currency_cols={12})

    # ---------------------------------------------------------
    # COMBINED: Cash/Online Breakdown + Financial Transaction History
    # ---------------------------------------------------------
    if is_combined:
        ws_co = wb.create_sheet(title="Cash & Online Breakdown")
        co_hdrs = ["Firm Name", "Branch", "Cash Income", "Online Income", "Cash Expenses", "Online Expenses", "Net Cash Movement", "Net Online Movement", "Total Net Surplus"]
        _style_title_banner(ws_co, len(co_hdrs), "SHUBHAM ACADEMY GROUP — KOLHAPUR", f"CASH & ONLINE FINANCIAL MOVEMENT ({period_label.upper()} • {scope_tag})", meta_line)
        co_rows = [
            [
                vf["display_name"], vf["branch"],
                by_firm[vf["firm_code"]]["fee_cash"],
                by_firm[vf["firm_code"]]["fee_online"],
                by_firm[vf["firm_code"]]["total_cash_expense"],
                by_firm[vf["firm_code"]]["total_online_expense"],
                by_firm[vf["firm_code"]]["net_cash_movement"],
                by_firm[vf["firm_code"]]["net_online_movement"],
                by_firm[vf["firm_code"]]["net_surplus"],
            ]
            for vf in visible_firms
        ]
        _write_table_block(ws_co, 5, co_hdrs, co_rows, currency_cols={3, 4, 5, 6, 7, 8, 9}, sum_cols={3, 4, 5, 6, 7, 8, 9}, total_label="COMBINED TOTAL")
        ws_co.freeze_panes = "B6"
        _autofit_sheet(ws_co, currency_cols={3, 4, 5, 6, 7, 8, 9})

        ws_tx = wb.create_sheet(title="Transaction History")
        tx_hdrs = ["Date & Time (IST)", "Firm Name", "Branch", "Transaction Type", "Category", "Party Name", "ID", "Description", "Ref", "Mode", "Incoming (₹)", "Outgoing (₹)", "Status", "Cumulative Net (₹)"]
        _style_title_banner(ws_tx, len(tx_hdrs), "SHUBHAM ACADEMY GROUP — KOLHAPUR", f"FINANCIAL TRANSACTION HISTORY ({period_label.upper()} • {scope_tag})", meta_line)
        tx_rows_data = [
            [t["datetime"], t["firm_name"], t["branch"], t["transaction_type"], t["category"], t["party_name"], t["party_id"], t["description"], t["reference"], t["payment_mode"], t["incoming_amount"], t["outgoing_amount"], t["status"], t["cumulative_net_movement"]]
            for t in (report_data.get("transaction_history") or [])
        ]
        _write_table_block(ws_tx, 5, tx_hdrs, tx_rows_data, currency_cols={11, 12, 14}, sum_cols={11, 12}, total_label="TOTAL INCOMING / OUTGOING", empty_message="No financial transactions found.")
        ws_tx.freeze_panes = "C6"
        _autofit_sheet(ws_tx, currency_cols={11, 12, 14})

    # ---------------------------------------------------------
    # PER-FIRM DEDICATED WORKSHEETS (MP - Shubham Tutorial, etc.)
    # ---------------------------------------------------------
    if not is_single_firm:
        for vf in visible_firms:
            fc = vf["firm_code"]
            ws = wb.create_sheet(title=EXCEL_TAB_NAMES.get(fc, vf["sheet_name"])[:31])
            fb = by_firm.get(fc, {})
            fyb = yearly_by_firm.get(fc, fb)
            _style_title_banner(ws, 14, vf["full_title"].upper(), f"{title_map.get(rpt_type, 'FIRM REPORT')} — {period_label}", f"Firm Code: {fc}  |  {meta_line}")
            curr = 5

            if is_student_only:
                f_ov = [
                    ["Registered Students", fb.get("student_count", 0), fyb.get("student_count", 0)],
                    ["Final Payable Fees", fb.get("total_payable_fees", 0), fyb.get("total_payable_fees", 0)],
                    ["Cash Fee Collection", fb.get("fee_cash", 0), fyb.get("fee_cash", 0)],
                    ["Online Fee Collection", fb.get("fee_online", 0), fyb.get("fee_online", 0)],
                    ["Total Fees Collected", fb.get("fee_total", 0), fyb.get("fee_total", 0)],
                    ["Pending Student Fees", fb.get("student_pending_fees", 0), fyb.get("student_pending_fees", 0)],
                ]
            elif is_teacher_only:
                f_ov = [
                    ["Teacher Salary Payable", fb.get("teacher_salary_payable", 0), fyb.get("teacher_salary_payable", 0)],
                    ["Teacher Salary Paid (Cash)", fb.get("teacher_salary_cash", 0), fyb.get("teacher_salary_cash", 0)],
                    ["Teacher Salary Paid (Online)", fb.get("teacher_salary_online", 0), fyb.get("teacher_salary_online", 0)],
                    ["Total Teacher Salary Paid", fb.get("teacher_salary_total", 0), fyb.get("teacher_salary_total", 0)],
                    ["Pending Teacher Salary", fb.get("teacher_salary_pending", 0), fyb.get("teacher_salary_pending", 0)],
                ]
            elif is_staff_only:
                f_ov = [
                    ["Staff Salary Payable", fb.get("staff_salary_payable", 0), fyb.get("staff_salary_payable", 0)],
                    ["Staff Salary Paid (Cash)", fb.get("staff_salary_cash", 0), fyb.get("staff_salary_cash", 0)],
                    ["Staff Salary Paid (Online)", fb.get("staff_salary_online", 0), fyb.get("staff_salary_online", 0)],
                    ["Total Staff Salary Paid", fb.get("staff_salary_total", 0), fyb.get("staff_salary_total", 0)],
                    ["Pending Staff Salary", fb.get("staff_salary_pending", 0), fyb.get("staff_salary_pending", 0)],
                ]
            else:
                f_ov = [
                    ["Total Income (Fee Collection)", fb.get("total_income", 0), fyb.get("total_income", 0)],
                    ["Pending Student Fees", fb.get("student_pending_fees", 0), fyb.get("student_pending_fees", 0)],
                    ["Total Teacher Salary Paid", fb.get("teacher_salary_total", 0), fyb.get("teacher_salary_total", 0)],
                    ["Total Staff Salary Paid", fb.get("staff_salary_total", 0), fyb.get("staff_salary_total", 0)],
                    ["Total Salary Expenses", fb.get("total_salary_expense", 0), fyb.get("total_salary_expense", 0)],
                    ["Total Pending Salary", fb.get("total_pending_salary", 0), fyb.get("total_pending_salary", 0)],
                    ["Net Financial Surplus", fb.get("net_surplus", 0), fyb.get("net_surplus", 0)],
                    ["Expected Surplus After Pending Salary", fb.get("expected_surplus_after_pending_salary", 0), fyb.get("expected_surplus_after_pending_salary", 0)],
                ]
            curr = _add_sec(ws, curr, f"Firm Summary ({period_label} vs {year_label})")
            curr = _write_table_block(ws, curr, ["Metric", f"Period ({period_label})", f"Yearly ({year_label})"], f_ov, currency_cols={2, 3}, enable_autofilter=False)
            if is_student_only:
                ws.cell(row=7, column=2).number_format = "#,##0"
                ws.cell(row=7, column=3).number_format = "#,##0"
            curr += 1

            if is_student_only or is_combined:
                f_stu = [r for r in report_data["student_fees"]["student_wise"] if r["firm_code"] == fc]
                curr = _add_sec(ws, curr, f"Student-Wise Fees — {vf['display_name']}")
                curr = _write_table_block(
                    ws, curr,
                    ["Student ID", "Student Name", "Std", "Batch", "Assigned", "Discount", "Payable", "Cash Paid", "Online Paid", "Total Paid", "Pending", "Period Col.", "Last Paid", "Status"],
                    [[r["student_id"], r["student_name"], r["standard"], r["batch"], r["total_assigned_fees"], r["approved_discount"], r["final_payable_fees"], r["cash_paid"], r["online_paid"], r["total_paid_fees"], r["pending_fees"], r["period_collection"], r["last_payment_date"], r["payment_status"]] for r in f_stu],
                    currency_cols={5, 6, 7, 8, 9, 10, 11, 12}, date_cols={13},
                    sum_cols={5, 6, 7, 8, 9, 10, 11, 12}, highlight_pending_cols={11},
                    total_label="FIRM STUDENT TOTAL", enable_autofilter=False,
                    empty_message="No registered students under this firm for the selected filters.",
                )
                curr += 1

            if is_teacher_only or is_combined:
                f_tch = [r for r in report_data["teacher_salary"]["teacher_wise"] if r["firm_code"] == fc or vf["display_name"] in (r.get("paying_firm") or "")]
                curr = _add_sec(ws, curr, f"Teacher Salary — {vf['display_name']}")
                curr = _write_table_block(
                    ws, curr,
                    ["Emp ID", "Teacher Name", "Salary Month", "Assigned Firm", "Paying Firm", "Payable", "Cash Paid", "Online Paid", "Paid", "Pending", "Payment Date", "Status"],
                    [[r["employee_id"], r["teacher_name"], r["salary_month"], r["assigned_firm"], r["paying_firm"], r["net_payable"], r["cash_paid"], r["online_paid"], r["period_total"], r["pending_salary"], r["payment_date"], r["payment_status"]] for r in f_tch],
                    currency_cols={6, 7, 8, 9, 10}, date_cols={11},
                    sum_cols={6, 7, 8, 9, 10}, highlight_pending_cols={10},
                    total_label="FIRM TEACHER TOTAL", enable_autofilter=False,
                    empty_message="No teacher salary records under this firm for the selected filters.",
                )
                curr += 1

            if is_staff_only or is_combined:
                f_stf = [r for r in report_data["staff_salary"]["staff_wise"] if r["firm_code"] == fc or vf["display_name"] in (r.get("paying_firm") or "")]
                curr = _add_sec(ws, curr, f"Staff Salary — {vf['display_name']}")
                _write_table_block(
                    ws, curr,
                    ["Emp ID", "Staff Name", "Designation", "Salary Month", "Paying Firm", "Payable", "Cash Paid", "Online Paid", "Paid", "Pending", "Payment Date", "Status"],
                    [[r["employee_id"], r["staff_name"], r["designation"], r["salary_month"], r["paying_firm"], r["net_payable"], r["cash_paid"], r["online_paid"], r["period_total"], r["pending_salary"], r["payment_date"], r["payment_status"]] for r in f_stf],
                    currency_cols={6, 7, 8, 9, 10}, date_cols={11},
                    sum_cols={6, 7, 8, 9, 10}, highlight_pending_cols={10},
                    total_label="FIRM STAFF TOTAL", enable_autofilter=False,
                    empty_message="No staff salary records under this firm for the selected filters.",
                )
            ws.freeze_panes = "A6"
            _autofit_sheet(ws, currency_cols={2, 3, 5, 6, 7, 8, 9, 10, 11, 12})

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _yearly_val_for_category(yb: Dict[str, Any], category: str) -> Any:
    mapping = {
        "Registered Students": yb.get("student_count", 0),
        "Total Assigned Fees": yb.get("total_assigned_fees", 0),
        "Approved Discounts": yb.get("total_approved_discounts", 0),
        "Final Payable Fees": yb.get("total_payable_fees", 0),
        "Cash Fee Collection": yb.get("fee_cash", 0),
        "Online Fee Collection": yb.get("fee_online", 0),
        "Total Fees Collected": yb.get("fee_total", 0),
        "Pending Student Fees": yb.get("student_pending_fees", 0),
        "Teacher Salary Payable": yb.get("teacher_salary_payable", 0),
        "Teacher Salary Paid – Cash": yb.get("teacher_salary_cash", 0),
        "Teacher Salary Paid – Online": yb.get("teacher_salary_online", 0),
        "Total Teacher Salary Paid": yb.get("teacher_salary_total", 0),
        "Pending Teacher Salary": yb.get("teacher_salary_pending", 0),
        "Staff Salary Payable": yb.get("staff_salary_payable", 0),
        "Staff Salary Paid – Cash": yb.get("staff_salary_cash", 0),
        "Staff Salary Paid – Online": yb.get("staff_salary_online", 0),
        "Total Staff Salary Paid": yb.get("staff_salary_total", 0),
        "Pending Staff Salary": yb.get("staff_salary_pending", 0),
        "Total Salary Expenses": yb.get("total_salary_expense", 0),
        "Total Pending Salary": yb.get("total_pending_salary", 0),
        "Total Income": yb.get("total_income", 0),
        "Total Actual Expenses": yb.get("total_actual_expenses", 0),
        "Net Financial Surplus": yb.get("net_surplus", 0),
        "Expected Surplus After Pending Salary": yb.get("expected_surplus_after_pending_salary", 0),
    }
    return mapping.get(category, 0)


# ---------------------------------------------------------
# Registered Students By Firm (Preserved API compatibility)
# ---------------------------------------------------------

async def generate_registered_students_firm_report_data(
    current_user: User,
    branch: Optional[str] = None,
    firm_code: Optional[str] = None,
    standard: Optional[str] = None,
    batch: Optional[str] = None,
    session: Optional[str] = None,
) -> Dict[str, Any]:
    data = await generate_financial_report_data(
        current_user=current_user,
        report_period="yearly",
        year=datetime.now().year,
        branch=branch,
        firm_code=firm_code,
        standard=standard,
        batch=batch,
        report_type="student_fees",
    )
    sw_rows = data["student_fees"]["student_wise"]
    if session and str(session).upper() not in ("ALL", ""):
        sw_rows = [r for r in sw_rows if str(session).lower() in str(r.get("session", "")).lower()]

    by_firm_list = []
    for f in data["firms_meta"]:
        fc = f["firm_code"]
        fb = data["by_firm"].get(fc, {})
        f_students = [r for r in sw_rows if r["firm_code"] == fc]
        by_firm_list.append({
            "firm_code": fc,
            "firm_name": f["firm_name"],
            "display_name": f["display_name"],
            "branch": f["branch"],
            "timing": f["timing"],
            "student_count": len(f_students),
            "fully_paid_count": sum(1 for r in f_students if r["payment_status"] == "Fully Paid"),
            "partially_paid_count": sum(1 for r in f_students if r["payment_status"] == "Partially Paid"),
            "unpaid_count": sum(1 for r in f_students if r["payment_status"] == "Unpaid"),
            "total_fees": float(sum((money_dec(r["final_payable_fees"]) for r in f_students), D0)),
            "paid_fees": float(sum((money_dec(r["total_paid_fees"]) for r in f_students), D0)),
            "pending_fees": float(sum((money_dec(r["pending_fees"]) for r in f_students), D0)),
            "discount_amount": float(sum((money_dec(r["approved_discount"]) for r in f_students), D0)),
            "books_fee_total": float(fb.get("books_fee_total", 0)),
            "books_fee_paid": float(fb.get("books_fee_paid", 0)),
            "books_fee_remaining": float(fb.get("books_fee_remaining", 0)),
        })

    return {
        "scope_branch": data["scope_branch"],
        "applied_filters": {
            "branch": branch or "ALL",
            "firm_code": firm_code or "ALL",
            "standard": standard or "ALL",
            "batch": batch or "ALL",
            "session": session or "ALL",
        },
        "generated_by": data["generated_by"],
        "generated_at": data["generated_at"],
        "firms_meta": data["firms_meta"],
        "summary": {
            "total_students": len(sw_rows),
            "total_fees": float(sum((money_dec(r["final_payable_fees"]) for r in sw_rows), D0)),
            "paid_fees": float(sum((money_dec(r["total_paid_fees"]) for r in sw_rows), D0)),
            "pending_fees": float(sum((money_dec(r["pending_fees"]) for r in sw_rows), D0)),
            "books_fee_total": float(sum((money_dec(x["books_fee_total"]) for x in by_firm_list), D0)),
            "books_fee_paid": float(sum((money_dec(x["books_fee_paid"]) for x in by_firm_list), D0)),
            "books_fee_remaining": float(sum((money_dec(x["books_fee_remaining"]) for x in by_firm_list), D0)),
        },
        "by_firm": by_firm_list,
        "students": sw_rows,
    }


def build_registered_students_firm_excel_bytes(report_data: Dict[str, Any]) -> bytes:
    """Build multi-sheet firm-wise registered students Excel with pre-computed totals."""
    wb = openpyxl.Workbook()
    firms_meta = report_data.get("firms_meta") or []
    by_firm = report_data.get("by_firm") or []
    students = report_data.get("students") or []
    is_single_firm = len(firms_meta) == 1
    meta_line = (
        f"Scope: {report_data['scope_branch']}  |  Total Students: {report_data['summary']['total_students']}  |  "
        f"Generated By: {report_data['generated_by']} on {report_data['generated_at']}"
    )

    stu_headers = [
        "Sr. No.", "Student ID", "Student Name", "Registered Firm", "Branch",
        "Standard", "Batch", "Session", "Admission Date", "Parent Mobile",
        "Total Assigned Fees", "Approved Discount", "Final Payable Fees",
        "Cash Paid", "Online Paid", "Total Paid Fees", "Pending Fees",
        "Books Paid", "Last Payment Date", "Payment Status"
    ]

    def _to_row(i: int, r: Dict[str, Any]) -> List[Any]:
        return [
            i, r["student_id"], r["student_name"], r["firm_name"], r["branch"],
            r["standard"], r["batch"], r.get("session", "--"), r.get("admission_date", ""),
            r.get("parent_mobile", ""), r.get("total_assigned_fees", r.get("total_fees", 0)),
            r.get("approved_discount", 0), r.get("final_payable_fees", r.get("total_fees", 0)),
            r.get("cash_paid", 0), r.get("online_paid", 0),
            r.get("total_paid_fees", r.get("paid_fees", 0)), r.get("pending_fees", 0),
            r.get("books_fee_paid", 0), r.get("last_payment_date", "--"),
            r.get("payment_status", r.get("fee_status", "")),
        ]

    ws_sum = wb.active
    ws_sum.title = "Firm Overview" if is_single_firm else "Firm-wise Summary"
    sum_hdrs = ["Firm Name", "Branch", "Timing", "Registered Students", "Fully Paid", "Partial", "Unpaid", "Net Tuition Fees", "Tuition Paid", "Tuition Pending", "Books Paid"]
    overview_banner_cols = max(len(sum_hdrs), 13)
    _style_title_banner(
        ws_sum, overview_banner_cols,
        firms_meta[0]["full_title"].upper() if is_single_firm else "SHUBHAM ACADEMY GROUP — KOLHAPUR",
        "FIRM-WISE REGISTERED STUDENTS & FEE SUMMARY",
        meta_line,
    )
    next_sum_r = _write_table_block(
        ws_sum, 5, sum_hdrs,
        [[fb["display_name"], fb["branch"], fb["timing"], fb["student_count"], fb.get("fully_paid_count", fb.get("confirmed_count", 0)), fb.get("partially_paid_count", 0), fb.get("unpaid_count", fb.get("pending_confirmation_count", 0)), fb["total_fees"], fb["paid_fees"], fb["pending_fees"], fb["books_fee_paid"]] for fb in by_firm],
        currency_cols={8, 9, 10, 11}, int_cols={4, 5, 6, 7},
        sum_cols={4, 5, 6, 7, 8, 9, 10, 11}, highlight_pending_cols={10},
        total_label=(f"{firms_meta[0]['firm_name'].upper()} TOTAL" if is_single_firm else "ALL FIRMS TOTAL"),
        enable_autofilter=False,
    )

    # Also list every registered student WITH Student Name directly on Sheet 1
    next_sum_r += 2
    sec_cell = ws_sum.cell(
        row=next_sum_r, column=1,
        value=f"Registered Students Details ({len(students)} Student{'s' if len(students) != 1 else ''})",
    )
    sec_cell.font = Font(name="Calibri", size=11, bold=True, color="8B1216")
    ws_sum.row_dimensions[next_sum_r].height = 22
    next_sum_r += 1

    quick_stu_headers = [
        "Sr. No.", "Student ID", "Student Name", "Firm Name", "Standard",
        "Batch", "Parent Mobile", "Net Tuition Fees", "Cash Paid",
        "Online Paid", "Total Paid Fees", "Pending Fees", "Payment Status"
    ]
    quick_stu_rows = [
        [
            i,
            r["student_id"],
            r["student_name"],
            r["firm_name"],
            r["standard"],
            r["batch"],
            r.get("parent_mobile", ""),
            r.get("final_payable_fees", r.get("total_fees", 0)),
            r.get("cash_paid", 0),
            r.get("online_paid", 0),
            r.get("total_paid_fees", r.get("paid_fees", 0)),
            r.get("pending_fees", 0),
            r.get("payment_status", r.get("fee_status", "")),
        ]
        for i, r in enumerate(students, 1)
    ]
    _write_table_block(
        ws_sum, next_sum_r, quick_stu_headers, quick_stu_rows,
        currency_cols={8, 9, 10, 11, 12}, int_cols={1},
        sum_cols={8, 9, 10, 11, 12}, highlight_pending_cols={12},
        total_label="TOTAL (REGISTERED STUDENTS)",
        enable_autofilter=True,
        empty_message="No registered students found for the selected filters.",
    )
    ws_sum.freeze_panes = "B6"
    _autofit_sheet(ws_sum, currency_cols={8, 9, 10, 11, 12})

    if is_single_firm:
        ws_stu = wb.create_sheet(title="Registered Students")
        _style_title_banner(ws_stu, len(stu_headers), firms_meta[0]["full_title"].upper(), f"REGISTERED STUDENTS — {firms_meta[0]['display_name'].upper()}", meta_line)
        _write_table_block(ws_stu, 5, stu_headers, [_to_row(i, r) for i, r in enumerate(students, 1)], currency_cols={11, 12, 13, 14, 15, 16, 17, 18}, int_cols={1}, date_cols={9, 19}, sum_cols={11, 12, 13, 14, 15, 16, 17, 18}, highlight_pending_cols={17}, total_label="FIRM TOTAL")
        ws_stu.freeze_panes = "D6"
        _autofit_sheet(ws_stu, currency_cols={11, 12, 13, 14, 15, 16, 17, 18})
    else:
        ws_all = wb.create_sheet(title="All Registered Students")
        _style_title_banner(ws_all, len(stu_headers), "SHUBHAM ACADEMY GROUP — KOLHAPUR", "ALL REGISTERED STUDENTS ACROSS FIRMS", meta_line)
        _write_table_block(ws_all, 5, stu_headers, [_to_row(i, r) for i, r in enumerate(students, 1)], currency_cols={11, 12, 13, 14, 15, 16, 17, 18}, int_cols={1}, date_cols={9, 19}, sum_cols={11, 12, 13, 14, 15, 16, 17, 18}, highlight_pending_cols={17}, total_label="GRAND TOTAL")
        ws_all.freeze_panes = "D6"
        _autofit_sheet(ws_all, currency_cols={11, 12, 13, 14, 15, 16, 17, 18})

        for firm in firms_meta:
            fc = firm["firm_code"]
            f_stu = [r for r in students if r["firm_code"] == fc]
            ws_f = wb.create_sheet(title=EXCEL_TAB_NAMES.get(fc, firm["sheet_name"])[:31])
            _style_title_banner(ws_f, len(stu_headers), firm["full_title"].upper(), f"REGISTERED STUDENTS — {firm['display_name'].upper()} ({len(f_stu)})", meta_line)
            _write_table_block(ws_f, 5, stu_headers, [_to_row(i, r) for i, r in enumerate(f_stu, 1)], currency_cols={11, 12, 13, 14, 15, 16, 17, 18}, int_cols={1}, date_cols={9, 19}, sum_cols={11, 12, 13, 14, 15, 16, 17, 18}, highlight_pending_cols={17}, total_label=f"TOTAL ({firm['firm_name'].upper()})", empty_message="No registered students in this firm.")
            ws_f.freeze_panes = "D6"
            _autofit_sheet(ws_f, currency_cols={11, 12, 13, 14, 15, 16, 17, 18})

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
