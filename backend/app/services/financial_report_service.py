"""
Firm-wise Financial Reporting & Multi-Sheet Excel Export Service.

Dynamically aggregates actual MongoDB records across all 4 independent firms:
  1. Shubham Tutorial (Mangalwar Peth)
  2. Shubham Academy (Mangalwar Peth)
  3. Shubham Coaching Classes (Tarabai Park)
  4. Shubham Academy (Tarabai Park)
"""

from typing import Optional, Dict, Any, List, Tuple
from datetime import datetime
import io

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
    parse_period_bounds,
    parse_salary_month_str,
)
from app.models.student import Student
from app.models.teacher import Teacher
from app.models.fees import FeePayment
from app.models.salary import SalaryPayment
from app.models.staff import StaffSalaryPayment
from app.models.user import User


def _naive_dt(dt: Optional[datetime]) -> Optional[datetime]:
    if not dt or not isinstance(dt, datetime):
        return None
    if dt.tzinfo is not None:
        return dt.replace(tzinfo=None)
    return dt


def _in_period(dt: Optional[datetime], start_dt: Optional[datetime], end_dt: Optional[datetime]) -> bool:
    if not start_dt or not end_dt:
        return True
    ndt = _naive_dt(dt)
    if not ndt:
        return False
    return start_dt <= ndt <= end_dt


def _init_month_slots(
    yr_start: Optional[datetime],
    yr_end: Optional[datetime],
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
            "fee_cash": 0.0,
            "fee_online": 0.0,
            "fee_total": 0.0,
            "teacher_salary_cash": 0.0,
            "teacher_salary_online": 0.0,
            "teacher_salary_total": 0.0,
            "staff_salary_cash": 0.0,
            "staff_salary_online": 0.0,
            "staff_salary_total": 0.0,
            "total_salary_expense": 0.0,
            "net_surplus": 0.0,
        }
    return slots


def _empty_firm_bucket(firm: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "firm_code": firm["firm_code"],
        "firm_name": firm["firm_name"],
        "display_name": firm["display_name"],
        "branch": firm["branch"],
        "timing": firm["timing"],
        "fee_total": 0.0,
        "fee_cash": 0.0,
        "fee_online": 0.0,
        "fee_count": 0,
        "teacher_salary_total": 0.0,
        "teacher_salary_cash": 0.0,
        "teacher_salary_online": 0.0,
        "teacher_salary_count": 0,
        "staff_salary_total": 0.0,
        "staff_salary_cash": 0.0,
        "staff_salary_online": 0.0,
        "staff_salary_count": 0,
        "total_salary_expense": 0.0,
    }


async def _load_teacher_lookup() -> Tuple[Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]]]:
    teachers = await Teacher.find_all().to_list()
    by_id: Dict[str, Dict[str, Any]] = {}
    for t in teachers:
        user_name = ""
        if isinstance(t.user, User):
            user_name = t.user.full_name or ""
        elif getattr(t, "user", None):
            try:
                u = await User.get(t.user.ref.id)
                user_name = (u.full_name if u else "") or ""
            except Exception:
                user_name = ""
        by_id[str(t.id)] = {
            "teacher_id": str(t.id),
            "name": user_name or getattr(t, "employee_id", None) or "Faculty",
            "employee_id": getattr(t, "employee_id", "") or "",
            "branch": getattr(t, "branch", "") or "",
            "assigned_batches": list(getattr(t, "assigned_batches", []) or []),
            "subjects": list(getattr(t, "subjects", []) or []),
        }
    return by_id, {}


async def _load_student_lookup() -> Dict[str, Dict[str, Any]]:
    students = await Student.find_all().to_list()
    by_id: Dict[str, Dict[str, Any]] = {}
    user_cache: Dict[str, str] = {}
    for s in students:
        s_name = getattr(s, "full_name", None) or ""
        if not s_name and getattr(s, "user", None):
            if isinstance(s.user, User):
                s_name = s.user.full_name or ""
            else:
                uid = str(s.user.ref.id)
                if uid in user_cache:
                    s_name = user_cache[uid]
                else:
                    try:
                        u = await User.get(s.user.ref.id)
                        s_name = (u.full_name if u else "") or ""
                        user_cache[uid] = s_name
                    except Exception:
                        s_name = ""
        by_id[str(s.id)] = {
            "id": str(s.id),
            "student_id": getattr(s, "student_id", "") or "",
            "name": s_name or "Student",
            "parent_name": getattr(s, "parent_name", "") or "",
            "branch": getattr(s, "branch", "") or "",
            "standard": getattr(s, "standard", "") or "",
            "batch": getattr(s, "academic_batch", None) or getattr(s, "batch", "") or "",
            "session": getattr(s, "session", "") or "",
            "center_type": getattr(s, "center_type", None) or getattr(s, "institution_name", "") or "",
            "total_fees": float(getattr(s, "total_fees", 0.0) or 0.0),
        }
    return by_id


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
    if standard_filter and str(standard_filter).upper() not in ["ALL", ""]:
        sf = normalize_standard_short(standard_filter)
        sv = normalize_standard_short(std_val, batch_val)
        if sf and sv != sf:
            return False
    if batch_filter and str(batch_filter).upper() not in ["ALL", ""]:
        bf = normalize_stream_batch(batch_filter)
        bv = normalize_stream_batch(batch_val)
        if bf and bv != bf:
            return False
    if mode_filter and str(mode_filter).upper() not in ["ALL", ""]:
        if mode_cat.lower() != str(mode_filter).strip().lower():
            return False
    return True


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
) -> Dict[str, Any]:
    role_norm = (getattr(current_user, "role", "") or "").lower().replace("-", "_")
    allowed_branch = None
    if role_norm == "admin":
        allowed_branch = normalize_branch_canonical(getattr(current_user, "branch", None)) or "Tarabai Park"

    start_dt, end_dt, period_label = parse_period_bounds(
        report_period=report_period,
        month=month,
        year=year,
        year_mode=year_mode,
        financial_year=financial_year,
    )
    # Yearly bounds alongside monthly for Teacher & Staff yearly total context
    yr_start, yr_end, yr_label = parse_period_bounds(
        report_period="yearly",
        month=month,
        year=year or (start_dt.year if start_dt else datetime.now().year),
        year_mode=year_mode,
        financial_year=financial_year,
    )

    branch_firms = [
        f for f in FIRMS
        if (not allowed_branch or normalize_branch_canonical(f["branch"]) == allowed_branch)
        and (not branch or str(branch).upper() in ["ALL", "BOTH"] or normalize_branch_canonical(f["branch"]) == normalize_branch_canonical(branch))
    ]
    if firm_code and str(firm_code).upper() not in ["ALL", ""]:
        firm_matched = [f for f in branch_firms if f["firm_code"] == firm_code]
        visible_firms = firm_matched if firm_matched else branch_firms
    else:
        visible_firms = branch_firms
    firm_buckets: Dict[str, Dict[str, Any]] = {f["firm_code"]: _empty_firm_bucket(f) for f in FIRMS}
    yearly_firm_buckets: Dict[str, Dict[str, Any]] = {f["firm_code"]: _empty_firm_bucket(f) for f in FIRMS}

    students_map = await _load_student_lookup()
    teachers_map, _ = await _load_teacher_lookup()

    monthly_map = _init_month_slots(yr_start, yr_end, start_dt, report_period)

    # ---------------------------------------------------------
    # 1. Student Fee Payments (No duplicate counting; partial installments supported)
    # ---------------------------------------------------------
    fee_payments = await FeePayment.find_all().to_list()
    seen_fee_ids = set()
    fee_rows: List[Dict[str, Any]] = []
    student_wise_totals: Dict[str, Dict[str, Any]] = {}
    student_yearly_totals: Dict[str, float] = {}
    std_batch_summary: Dict[str, Dict[str, Any]] = {}

    for p in fee_payments:
        pid = str(p.id)
        if pid in seen_fee_ids:
            continue
        seen_fee_ids.add(pid)

        amt = float(getattr(p, "amount_paid", 0.0) or 0.0)
        if amt <= 0:
            continue

        stu_ref_id = ""
        if isinstance(p.student, Student):
            stu_ref_id = str(p.student.id)
        elif getattr(p, "student", None) and getattr(p.student, "ref", None):
            stu_ref_id = str(p.student.ref.id)

        stu_info = students_map.get(stu_ref_id, {})
        stu_name = stu_info.get("name") or "Student"
        stu_roll = stu_info.get("student_id") or "N/A"
        parent_name = getattr(p, "parent_name", None) or stu_info.get("parent_name") or "--"
        std_raw = getattr(p, "standard", None) or stu_info.get("standard") or "11th"
        batch_raw = getattr(p, "batch", None) or stu_info.get("batch") or ""
        std_short = normalize_standard_short(std_raw, batch_raw) or std_raw
        batch_stream = normalize_stream_batch(batch_raw)
        total_fees = float(stu_info.get("total_fees", 0.0) or 0.0)

        firm_info = resolve_firm(
            firm_code=getattr(p, "firm_code", None),
            firm_name=getattr(p, "firm_name", None),
            branch=getattr(p, "branch", None) or stu_info.get("branch"),
            standard=std_short,
            session=stu_info.get("session"),
            account_type=stu_info.get("center_type"),
            allow_fallback=True,
        )
        if not firm_info:
            continue

        mode_raw = getattr(p, "payment_method", "Cash") or "Cash"
        mode_cat = normalize_payment_category(mode_raw)
        pay_dt = getattr(p, "payment_date", None)

        if not _filter_matches_scope(
            firm_info, std_short, batch_stream, mode_cat,
            allowed_branch, branch, firm_code, standard, batch, payment_mode
        ):
            continue

        sw_key = f"{firm_info['firm_code']}::{stu_roll}::{stu_name}"
        if _in_period(pay_dt, yr_start, yr_end):
            student_yearly_totals[sw_key] = student_yearly_totals.get(sw_key, 0.0) + amt
            yb = yearly_firm_buckets[firm_info["firm_code"]]
            yb["fee_total"] += amt
            yb["fee_count"] += 1
            if mode_cat == "Cash":
                yb["fee_cash"] += amt
            else:
                yb["fee_online"] += amt
            ndt_pay = _naive_dt(pay_dt)
            if ndt_pay:
                mk = f"{ndt_pay.year:04d}-{ndt_pay.month:02d}"
                if mk in monthly_map:
                    monthly_map[mk]["fee_total"] += amt
                    if mode_cat == "Cash":
                        monthly_map[mk]["fee_cash"] += amt
                    else:
                        monthly_map[mk]["fee_online"] += amt

        if not _in_period(pay_dt, start_dt, end_dt):
            continue

        bkt = firm_buckets[firm_info["firm_code"]]
        bkt["fee_total"] += amt
        bkt["fee_count"] += 1
        if mode_cat == "Cash":
            bkt["fee_cash"] += amt
        else:
            bkt["fee_online"] += amt

        receipt_no = getattr(p, "receipt_number", None) or f"REC-{pid[-6:].upper()}"
        dt_str = _naive_dt(pay_dt).strftime("%Y-%m-%d") if pay_dt else ""
        row = {
            "id": pid,
            "receipt_number": receipt_no,
            "student_name": stu_name,
            "student_id": stu_roll,
            "parent_name": parent_name,
            "branch": firm_info["branch"],
            "firm_code": firm_info["firm_code"],
            "firm_name": firm_info["display_name"],
            "standard": std_short,
            "batch": batch_stream,
            "total_fees": total_fees,
            "amount_paid": amt,
            "payment_date": dt_str,
            "payment_mode": mode_cat,
            "payment_method_detail": mode_raw,
            "cash_paid_by": getattr(p, "cash_paid_by", None) or "",
            "cash_received_by": getattr(p, "cash_received_by", None) or getattr(p, "collected_by", None) or "",
            "transaction_ref": getattr(p, "transaction_reference", None) or "--",
            "remarks": getattr(p, "remarks", None) or "",
        }
        fee_rows.append(row)

        sw_key = f"{firm_info['firm_code']}::{stu_roll}::{stu_name}"
        if sw_key not in student_wise_totals:
            student_wise_totals[sw_key] = {
                "student_name": stu_name,
                "student_id": stu_roll,
                "parent_name": parent_name,
                "firm_code": firm_info["firm_code"],
                "firm_name": firm_info["display_name"],
                "branch": firm_info["branch"],
                "standard": std_short,
                "batch": batch_stream,
                "total_fees": total_fees,
                "cash_paid": 0.0,
                "online_paid": 0.0,
                "total_paid": 0.0,
                "period_total": 0.0,
                "yearly_total": 0.0,
                "installments_count": 0,
            }
        sw = student_wise_totals[sw_key]
        sw["total_paid"] += amt
        sw["period_total"] = round(sw["total_paid"], 2)
        sw["installments_count"] += 1
        if mode_cat == "Cash":
            sw["cash_paid"] += amt
        else:
            sw["online_paid"] += amt

        sb_key = f"{firm_info['firm_code']}::{std_short}::{batch_stream}"
        if sb_key not in std_batch_summary:
            std_batch_summary[sb_key] = {
                "firm_code": firm_info["firm_code"],
                "firm_name": firm_info["display_name"],
                "branch": firm_info["branch"],
                "standard": std_short,
                "batch": batch_stream,
                "cash_total": 0.0,
                "online_total": 0.0,
                "total_collected": 0.0,
                "transactions_count": 0,
            }
        sb = std_batch_summary[sb_key]
        sb["total_collected"] += amt
        sb["transactions_count"] += 1
        if mode_cat == "Cash":
            sb["cash_total"] += amt
        else:
            sb["online_total"] += amt

    for sw_key, sw in student_wise_totals.items():
        sw["yearly_total"] = round(student_yearly_totals.get(sw_key, sw["total_paid"]), 2)

    # ---------------------------------------------------------
    # 2. Teacher Salaries (Installment-level granularity prevents duplicates)
    # ---------------------------------------------------------
    salary_docs = await SalaryPayment.find_all().to_list()
    teacher_rows: List[Dict[str, Any]] = []
    teacher_wise_summary: Dict[str, Dict[str, Any]] = {}
    teacher_yearly_totals: Dict[str, float] = {}

    for s in salary_docs:
        t_ref_id = ""
        if isinstance(s.teacher, Teacher):
            t_ref_id = str(s.teacher.id)
        elif getattr(s, "teacher", None) and getattr(s.teacher, "ref", None):
            t_ref_id = str(s.teacher.ref.id)

        t_info = teachers_map.get(t_ref_id, {})
        t_name = t_info.get("name") or "Faculty"
        emp_id = getattr(s, "employee_id", None) or t_info.get("employee_id") or "--"
        sal_month = getattr(s, "month_name", "") or ""
        insts = getattr(s, "installments", None) or []

        # Build canonical disbursement events without double counting
        events: List[Dict[str, Any]] = []
        if len(insts) > 0:
            for idx, inst in enumerate(insts):
                i_amt = float(getattr(inst, "amount", 0.0) or 0.0)
                if i_amt <= 0:
                    continue
                events.append({
                    "id": f"{s.id}-inst-{idx}",
                    "amount": i_amt,
                    "date": getattr(inst, "date", None) or getattr(s, "disbursed_date", None) or parse_salary_month_str(sal_month),
                    "mode": getattr(inst, "payment_mode", None) or getattr(s, "payment_mode", "Online"),
                    "cash_paid_by": getattr(inst, "cash_paid_by", None) or getattr(s, "cash_paid_by", None) or "",
                    "cash_received_by": getattr(inst, "cash_received_by", None) or getattr(s, "cash_received_by", None) or "",
                    "ref": getattr(inst, "transaction_ref", None) or getattr(s, "transaction_ref", "--"),
                    "firm_code": getattr(inst, "firm_code", None) or getattr(s, "firm_code", None),
                    "firm_name": getattr(inst, "firm_name", None) or getattr(s, "firm_name", None),
                    "branch": getattr(inst, "branch", None) or getattr(s, "branch", None) or t_info.get("branch"),
                    "standard": getattr(inst, "standard", None) or getattr(s, "standard", None) or "",
                    "batch": getattr(inst, "batch", None) or getattr(s, "batch", None) or "",
                    "remarks": getattr(inst, "remarks", None) or getattr(s, "remarks", "") or "",
                })
        elif float(getattr(s, "amount_paid", 0.0) or 0.0) > 0:
            events.append({
                "id": str(s.id),
                "amount": float(getattr(s, "amount_paid", 0.0) or 0.0),
                "date": getattr(s, "disbursed_date", None) or parse_salary_month_str(sal_month),
                "mode": getattr(s, "payment_mode", "Online"),
                "cash_paid_by": getattr(s, "cash_paid_by", None) or "",
                "cash_received_by": getattr(s, "cash_received_by", None) or "",
                "ref": getattr(s, "transaction_ref", "--"),
                "firm_code": getattr(s, "firm_code", None),
                "firm_name": getattr(s, "firm_name", None),
                "branch": getattr(s, "branch", None) or t_info.get("branch"),
                "standard": getattr(s, "standard", None) or "",
                "batch": getattr(s, "batch", None) or "",
                "remarks": getattr(s, "remarks", None) or "",
            })

        for ev in events:
            raw_ev_std = ev.get("standard") or ""
            raw_ev_batch = ev.get("batch") or ""
            if (not raw_ev_std or not raw_ev_batch) and len(t_info.get("assigned_batches") or []) == 1:
                only_b = t_info["assigned_batches"][0]
                if not raw_ev_std:
                    raw_ev_std = normalize_standard_short("", only_b)
                if not raw_ev_batch:
                    raw_ev_batch = normalize_stream_batch(only_b)

            firm_info = resolve_firm(
                firm_code=ev["firm_code"],
                firm_name=ev["firm_name"],
                branch=ev["branch"],
                standard=raw_ev_std,
                account_type=getattr(s, "account_type", None),
                allow_fallback=True,
            )
            if not firm_info:
                continue

            mode_cat = normalize_payment_category(ev["mode"])
            ev_dt = ev["date"]
            std_short = normalize_standard_short(raw_ev_std, raw_ev_batch) or raw_ev_std or "--"
            batch_stream = normalize_stream_batch(raw_ev_batch) if raw_ev_batch else "--"

            # Check filter matches excluding period for yearly accumulation
            if not _filter_matches_scope(
                firm_info,
                "" if std_short == "--" else std_short,
                "" if batch_stream == "--" else batch_stream,
                mode_cat,
                allowed_branch, branch, firm_code,
                standard if standard and standard != "ALL" else None,
                batch if batch and batch != "ALL" else None,
                payment_mode,
            ):
                continue

            tw_key = f"{firm_info['firm_code']}::{emp_id}::{t_name}"
            if _in_period(ev_dt, yr_start, yr_end):
                teacher_yearly_totals[tw_key] = teacher_yearly_totals.get(tw_key, 0.0) + ev["amount"]
                yb = yearly_firm_buckets[firm_info["firm_code"]]
                yb["teacher_salary_total"] += ev["amount"]
                yb["teacher_salary_count"] += 1
                if mode_cat == "Cash":
                    yb["teacher_salary_cash"] += ev["amount"]
                else:
                    yb["teacher_salary_online"] += ev["amount"]
                ndt_ev = _naive_dt(ev_dt)
                if ndt_ev:
                    mk = f"{ndt_ev.year:04d}-{ndt_ev.month:02d}"
                    if mk in monthly_map:
                        monthly_map[mk]["teacher_salary_total"] += ev["amount"]
                        if mode_cat == "Cash":
                            monthly_map[mk]["teacher_salary_cash"] += ev["amount"]
                        else:
                            monthly_map[mk]["teacher_salary_online"] += ev["amount"]

            if not _in_period(ev_dt, start_dt, end_dt):
                continue

            bkt = firm_buckets[firm_info["firm_code"]]
            bkt["teacher_salary_total"] += ev["amount"]
            bkt["teacher_salary_count"] += 1
            if mode_cat == "Cash":
                bkt["teacher_salary_cash"] += ev["amount"]
            else:
                bkt["teacher_salary_online"] += ev["amount"]

            dt_str = _naive_dt(ev_dt).strftime("%Y-%m-%d") if ev_dt else ""
            teacher_rows.append({
                "id": ev["id"],
                "teacher_name": t_name,
                "employee_id": emp_id,
                "branch": firm_info["branch"],
                "firm_code": firm_info["firm_code"],
                "firm_name": firm_info["display_name"],
                "standard": std_short,
                "batch": batch_stream,
                "salary_month": sal_month or (dt_str[:7] if dt_str else ""),
                "salary_amount": ev["amount"],
                "payment_date": dt_str,
                "payment_mode": mode_cat,
                "payment_mode_detail": ev["mode"] or mode_cat,
                "cash_paid_by": ev.get("cash_paid_by") or "",
                "cash_received_by": ev.get("cash_received_by") or "",
                "transaction_ref": ev["ref"] or "--",
                "remarks": ev["remarks"] or "",
            })

            if tw_key not in teacher_wise_summary:
                teacher_wise_summary[tw_key] = {
                    "teacher_name": t_name,
                    "employee_id": emp_id,
                    "firm_code": firm_info["firm_code"],
                    "firm_name": firm_info["display_name"],
                    "branch": firm_info["branch"],
                    "cash_paid": 0.0,
                    "online_paid": 0.0,
                    "period_total": 0.0,
                    "yearly_total": 0.0,
                    "transactions_count": 0,
                }
            tw = teacher_wise_summary[tw_key]
            tw["period_total"] += ev["amount"]
            tw["transactions_count"] += 1
            if mode_cat == "Cash":
                tw["cash_paid"] += ev["amount"]
            else:
                tw["online_paid"] += ev["amount"]

    for tw_key, tw in teacher_wise_summary.items():
        tw["yearly_total"] = round(teacher_yearly_totals.get(tw_key, tw["period_total"]), 2)

    # ---------------------------------------------------------
    # 3. Non-Teaching Staff Salaries (StaffSalaryPayment)
    # ---------------------------------------------------------
    staff_docs = await StaffSalaryPayment.find_all().to_list()
    staff_rows: List[Dict[str, Any]] = []
    staff_wise_summary: Dict[str, Dict[str, Any]] = {}
    staff_yearly_totals: Dict[str, float] = {}

    for st in staff_docs:
        amt = float(getattr(st, "salary_amount", 0.0) or 0.0)
        if amt <= 0:
            continue

        firm_info = resolve_firm(
            firm_code=getattr(st, "firm_code", None),
            firm_name=getattr(st, "firm_name", None),
            branch=getattr(st, "branch", None),
            allow_fallback=True,
        )
        if not firm_info:
            continue

        mode_raw = getattr(st, "payment_mode", "Cash") or "Cash"
        mode_cat = normalize_payment_category(mode_raw)
        pay_dt = getattr(st, "payment_date", None)

        # Standard/Batch filter only applies cleanly to student/teacher academic records;
        # staff salaries filter by branch, firm_code, payment_mode, period
        if not _filter_matches_scope(
            firm_info, "", "", mode_cat,
            allowed_branch, branch, firm_code,
            None, None, payment_mode,
        ):
            continue

        sw_key = f"{firm_info['firm_code']}::{st.employee_id}::{st.staff_name}"
        if _in_period(pay_dt, yr_start, yr_end):
            staff_yearly_totals[sw_key] = staff_yearly_totals.get(sw_key, 0.0) + amt
            yb = yearly_firm_buckets[firm_info["firm_code"]]
            yb["staff_salary_total"] += amt
            yb["staff_salary_count"] += 1
            if mode_cat == "Cash":
                yb["staff_salary_cash"] += amt
            else:
                yb["staff_salary_online"] += amt
            ndt_st = _naive_dt(pay_dt)
            if ndt_st:
                mk = f"{ndt_st.year:04d}-{ndt_st.month:02d}"
                if mk in monthly_map:
                    monthly_map[mk]["staff_salary_total"] += amt
                    if mode_cat == "Cash":
                        monthly_map[mk]["staff_salary_cash"] += amt
                    else:
                        monthly_map[mk]["staff_salary_online"] += amt

        if not _in_period(pay_dt, start_dt, end_dt):
            continue

        bkt = firm_buckets[firm_info["firm_code"]]
        bkt["staff_salary_total"] += amt
        bkt["staff_salary_count"] += 1
        if mode_cat == "Cash":
            bkt["staff_salary_cash"] += amt
        else:
            bkt["staff_salary_online"] += amt

        dt_str = _naive_dt(pay_dt).strftime("%Y-%m-%d") if pay_dt else ""
        staff_rows.append({
            "id": str(st.id),
            "staff_name": st.staff_name,
            "employee_id": st.employee_id,
            "designation": st.designation or "Office Staff",
            "branch": firm_info["branch"],
            "firm_code": firm_info["firm_code"],
            "firm_name": firm_info["display_name"],
            "salary_month": st.salary_month,
            "salary_amount": amt,
            "payment_date": dt_str,
            "payment_mode": mode_cat,
            "transaction_ref": st.transaction_ref or "--",
            "remarks": st.remarks or "",
        })

        if sw_key not in staff_wise_summary:
            staff_wise_summary[sw_key] = {
                "staff_name": st.staff_name,
                "employee_id": st.employee_id,
                "designation": st.designation or "Office Staff",
                "firm_code": firm_info["firm_code"],
                "firm_name": firm_info["display_name"],
                "branch": firm_info["branch"],
                "cash_paid": 0.0,
                "online_paid": 0.0,
                "period_total": 0.0,
                "yearly_total": 0.0,
                "transactions_count": 0,
            }
        sw = staff_wise_summary[sw_key]
        sw["period_total"] += amt
        sw["transactions_count"] += 1
        if mode_cat == "Cash":
            sw["cash_paid"] += amt
        else:
            sw["online_paid"] += amt

    for sw_key, sw in staff_wise_summary.items():
        sw["yearly_total"] = round(staff_yearly_totals.get(sw_key, sw["period_total"]), 2)

    # Finalize firm expense totals & overall combined summary
    total_fees_collected = 0.0
    total_cash_collection = 0.0
    total_online_collection = 0.0
    total_teacher_salary_paid = 0.0
    total_staff_salary_paid = 0.0

    for f in visible_firms:
        b = firm_buckets[f["firm_code"]]
        b["total_salary_expense"] = round(b["teacher_salary_total"] + b["staff_salary_total"], 2)
        yb = yearly_firm_buckets[f["firm_code"]]
        yb["total_salary_expense"] = round(yb["teacher_salary_total"] + yb["staff_salary_total"], 2)
        yb["net_surplus"] = round(yb["fee_total"] - yb["total_salary_expense"], 2)
        total_fees_collected += b["fee_total"]
        total_cash_collection += b["fee_cash"]
        total_online_collection += b["fee_online"]
        total_teacher_salary_paid += b["teacher_salary_total"]
        total_staff_salary_paid += b["staff_salary_total"]

    total_salary_expenses = round(total_teacher_salary_paid + total_staff_salary_paid, 2)

    consolidated_categories = [
        ("Student Fee Collection", "fee_total"),
        ("Cash Collection", "fee_cash"),
        ("Online Collection", "fee_online"),
        ("Teacher Salary", "teacher_salary_total"),
        ("Staff Salary", "staff_salary_total"),
        ("Total Salary Expense", "total_salary_expense"),
    ]
    consolidated_rows = []
    for cat_label, key in consolidated_categories:
        row_dict: Dict[str, Any] = {"category": cat_label, "combined_total": 0.0}
        combined = 0.0
        for f in visible_firms:
            val = round(float(firm_buckets[f["firm_code"]][key]), 2)
            row_dict[f["firm_code"]] = val
            combined += val
        row_dict["combined_total"] = round(combined, 2)
        consolidated_rows.append(row_dict)

    fee_rows.sort(key=lambda r: r.get("payment_date", ""), reverse=True)
    teacher_rows.sort(key=lambda r: r.get("payment_date", ""), reverse=True)
    staff_rows.sort(key=lambda r: r.get("payment_date", ""), reverse=True)

    scoped_by_firm = {f["firm_code"]: firm_buckets[f["firm_code"]] for f in visible_firms}
    scoped_yearly_by_firm = {f["firm_code"]: yearly_firm_buckets[f["firm_code"]] for f in visible_firms}

    monthly_breakdown = []
    for mk_row in monthly_map.values():
        for fld in [
            "fee_cash", "fee_online", "fee_total",
            "teacher_salary_cash", "teacher_salary_online", "teacher_salary_total",
            "staff_salary_cash", "staff_salary_online", "staff_salary_total",
        ]:
            mk_row[fld] = round(mk_row[fld], 2)
        mk_row["total_salary_expense"] = round(
            mk_row["teacher_salary_total"] + mk_row["staff_salary_total"], 2
        )
        mk_row["net_surplus"] = round(
            mk_row["fee_total"] - mk_row["total_salary_expense"], 2
        )
        monthly_breakdown.append(mk_row)

    return {
        "period_type": (report_period or "monthly").lower(),
        "period_label": period_label,
        "year_label": yr_label,
        "year_mode": year_mode,
        "report_type": report_type,
        "scope_branch": allowed_branch or branch or "All Branches",
        "applied_filters": {
            "branch": allowed_branch or branch or "ALL",
            "firm_code": firm_code or "ALL",
            "standard": standard or "ALL",
            "batch": batch or "ALL",
            "payment_mode": payment_mode or "ALL",
        },
        "generated_by": getattr(current_user, "full_name", None) or "Academy Admin",
        "generated_at": datetime.now().strftime("%d %b %Y, %I:%M %p"),
        "firms_meta": visible_firms,
        "visible_firm_codes": [f["firm_code"] for f in visible_firms],
        "summary": {
            "total_fees_collected": round(total_fees_collected, 2),
            "total_cash_collection": round(total_cash_collection, 2),
            "total_online_collection": round(total_online_collection, 2),
            "total_teacher_salary_paid": round(total_teacher_salary_paid, 2),
            "total_staff_salary_paid": round(total_staff_salary_paid, 2),
            "total_salary_expenses": total_salary_expenses,
            "net_surplus": round(total_fees_collected - total_salary_expenses, 2),
        },
        "by_firm": scoped_by_firm,
        "yearly_by_firm": scoped_yearly_by_firm,
        "consolidated_rows": consolidated_rows,
        "monthly_breakdown": monthly_breakdown,
        "student_fees": {
            "rows": fee_rows,
            "student_wise": list(student_wise_totals.values()),
            "standard_batch_summary": list(std_batch_summary.values()),
        },
        "teacher_salary": {
            "rows": teacher_rows,
            "teacher_wise": list(teacher_wise_summary.values()),
        },
        "staff_salary": {
            "rows": staff_rows,
            "staff_wise": list(staff_wise_summary.values()),
        },
    }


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
    date_cols: Optional[set] = None,
    sum_cols: Optional[set] = None,
    total_label: str = "GRAND TOTAL",
    enable_autofilter: bool = True,
    empty_message: str = "No records found for the selected filters.",
) -> int:
    currency_cols = currency_cols or set()
    date_cols = date_cols or set()
    sum_cols = sum_cols or set()

    header_fill = PatternFill(start_color="8B1216", end_color="8B1216", fill_type="solid")
    header_font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    alt_fill = PatternFill(start_color="FFF9F9", end_color="FFF9F9", fill_type="solid")
    total_fill = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
    total_font = Font(name="Calibri", size=10, bold=True, color="0F172A")
    border = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1"),
    )

    ws.row_dimensions[start_row].height = 25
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
                    c.alignment = Alignment(horizontal="right", vertical="center")
                    c.number_format = "₹#,##0.00"
                elif col_idx in date_cols:
                    c.alignment = Alignment(horizontal="center", vertical="center")
                    if val:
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
        last_col_letter = get_column_letter(len(headers))
        ws.auto_filter.ref = f"A{start_row}:{last_col_letter}{data_end}"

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
                col_l = get_column_letter(col_idx)
                c.value = f"=SUM({col_l}{data_start}:{col_l}{data_end})" if data_end >= data_start else 0.0
                c.alignment = Alignment(horizontal="right", vertical="center")
                c.number_format = "₹#,##0.00"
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
            # Skip standalone section header strings sitting solely in Col A
            if col_idx == 1 and cell.value and not any(ws.cell(row=cell.row, column=c_i).value is not None for c_i in range(2, min(ws.max_column + 1, 6))):
                continue
            val = cell.value
            if val is not None:
                s = str(val)
                if s.startswith("="):
                    s = "₹99,99,999.00"
                max_len = max(max_len, len(s))
        min_w = 17 if col_idx in currency_cols else 13
        ws.column_dimensions[col_letter].width = min(max(max_len + 4, min_w), 36)
    _configure_print_setup(ws)


def build_financial_excel_bytes(report_data: Dict[str, Any]) -> bytes:
    """
    Build a cleanly formatted, formula-driven Excel workbook.
    - Single-firm exports produce an executive firm-specific workbook (Summary,
      Monthly & Yearly Ledger, Fee Collected, Student Summary, Teacher Salary,
      Staff Salary) with exact banner alignment and zero duplicate columns.
    - Multi-firm exports produce a Consolidated Summary + Yearly Comparison +
      Monthly Breakdown + Category Sheets + Individual Per-Firm Sheets.
    """
    wb = openpyxl.Workbook()

    period_label = report_data["period_label"]
    year_label = report_data["year_label"]
    rpt_type = report_data.get("report_type", "consolidated")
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
        f"Reporting Period: {period_label}  |  Yearly Window: {year_label}{filter_str}  |  "
        f"Generated By: {report_data['generated_by']} on {report_data['generated_at']}"
    )

    visible_firms = report_data.get("firms_meta") or FIRMS
    firm_order = [f["firm_code"] for f in visible_firms]
    num_firms = len(firm_order)
    is_single_firm = (num_firms == 1)
    scope_label = report_data.get("scope_branch") or "All Branches"
    scope_tag = "ALL FOUR FIRMS" if num_firms == 4 else (visible_firms[0]["display_name"] if is_single_firm else f"{scope_label.upper()} BRANCH")

    title_map = {
        "teacher_salary": f"TEACHER SALARY REPORT ({scope_tag})",
        "staff_salary": f"NON-TEACHING STAFF SALARY REPORT ({scope_tag})",
        "student_fees": f"STUDENT FEE COLLECTION REPORT ({scope_tag})",
        "consolidated": f"CONSOLIDATED FINANCIAL SUMMARY ({scope_tag})",
        "firm_wise": f"FIRM FINANCIAL AUDIT REPORT ({scope_tag})",
    }

    s_data = report_data["summary"]
    yearly_by_firm = report_data.get("yearly_by_firm") or {}
    bold_section = Font(name="Calibri", size=11, bold=True, color="8B1216")
    bold_sub = Font(name="Calibri", size=10, bold=True, color="1E293B")
    selected_month_fill = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
    summary_highlight = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
    fee_highlight = PatternFill(start_color="EFF6FF", end_color="EFF6FF", fill_type="solid")
    net_highlight = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")

    def _add_sheet_section_label(target_ws, row_num: int, text: str) -> int:
        c = target_ws.cell(row=row_num, column=1, value=text)
        c.font = bold_section
        target_ws.row_dimensions[row_num].height = 22
        return row_num + 1

    # ---------------------------------------------------------
    # SHEET 1: Firm Executive Summary (single firm) OR Consolidated Summary (multi-firm)
    # ---------------------------------------------------------
    ws_summary = wb.active
    if is_single_firm:
        single_firm = visible_firms[0]
        fc_s = single_firm["firm_code"]
        b_s = report_data["by_firm"].get(fc_s, {})
        yb_s = yearly_by_firm.get(fc_s, b_s)
        ws_summary.title = "Firm Summary"
        _style_title_banner(
            ws_summary,
            col_count=4,
            title=single_firm["full_title"].upper(),
            subtitle=f"{title_map.get(rpt_type, 'FIRM FINANCIAL AUDIT')} — {period_label.upper()} vs YEARLY {year_label.upper()}",
            meta_line=f"Firm Code: {fc_s}  |  Batch Timing: {single_firm['timing']}  |  {meta_line}",
        )
        # Rows 6..14 (header at row 5)
        exec_rows = [
            ["Student Fees Collected — Cash", b_s.get("fee_cash", 0.0), yb_s.get("fee_cash", 0.0), f"{b_s.get('fee_count', 0)} receipt(s) in period"],
            ["Student Fees Collected — Online / UPI", b_s.get("fee_online", 0.0), yb_s.get("fee_online", 0.0), "UPI / NEFT / Card / Online"],
            ["TOTAL FEES COLLECTED IN FIRM", "=B6+B7", "=C6+C7", "Cash + Online Total"],
            ["Teacher Salary Disbursed — Cash", b_s.get("teacher_salary_cash", 0.0), yb_s.get("teacher_salary_cash", 0.0), f"{b_s.get('teacher_salary_count', 0)} payout(s) in period"],
            ["Teacher Salary Disbursed — Online", b_s.get("teacher_salary_online", 0.0), yb_s.get("teacher_salary_online", 0.0), "Bank / NEFT / UPI Payout"],
            ["Total Teacher Salary Disbursed from Firm", "=B9+B10", "=C9+C10", "Faculty Payroll Subtotal"],
            ["Non-Teaching Staff Salary Disbursed", b_s.get("staff_salary_total", 0.0), yb_s.get("staff_salary_total", 0.0), f"{b_s.get('staff_salary_count', 0)} payout(s) in period"],
            ["TOTAL SALARY DISBURSED FROM FIRM", "=B11+B12", "=C11+C12", "Teacher + Staff Salary"],
            ["NET SURPLUS / BALANCE (Collected - Disbursed)", "=B8-B13", "=C8-C13", '=IF(B14>=0,"Surplus","Deficit")'],
        ]
        _write_table_block(
            ws_summary,
            start_row=5,
            headers=["Financial Category / Metric", f"Period ({period_label})", f"Yearly Total ({year_label})", "Breakdown / Notes"],
            rows=exec_rows,
            currency_cols={2, 3},
            enable_autofilter=False,
        )
        for col_i in range(1, 5):
            ws_summary.cell(row=8, column=col_i).fill = fee_highlight
            ws_summary.cell(row=8, column=col_i).font = Font(name="Calibri", size=10, bold=True, color="1E3A8A")
            ws_summary.cell(row=13, column=col_i).fill = summary_highlight
            ws_summary.cell(row=13, column=col_i).font = Font(name="Calibri", size=10, bold=True, color="7C2D12")
            ws_summary.cell(row=14, column=col_i).fill = net_highlight
            ws_summary.cell(row=14, column=col_i).font = Font(name="Calibri", size=10, bold=True, color="065F46")
        ws_summary.freeze_panes = "B6"
        _autofit_sheet(ws_summary, currency_cols={2, 3})
    else:
        ws_summary.title = "Consolidated Summary"
        matrix_cols = 1 + num_firms + 1
        banner_cols = max(matrix_cols, 9 if yearly_by_firm else matrix_cols)
        last_firm_col_letter = get_column_letter(1 + num_firms)

        _style_title_banner(
            ws_summary,
            col_count=banner_cols,
            title="SHUBHAM ACADEMY GROUP — KOLHAPUR",
            subtitle=f"{title_map.get(rpt_type, 'FIRM-WISE FINANCIAL REPORT')} — {period_label.upper()}",
            meta_line=meta_line,
        )

        combined_header = "Combined Total (All 4 Firms)" if num_firms == 4 else f"Combined Total ({scope_label})"
        cons_headers = ["Financial Category"] + [f["display_name"] for f in visible_firms] + [combined_header]
        cons_matrix_rows = []
        for idx, cr in enumerate(report_data["consolidated_rows"]):
            excel_row = 6 + idx
            if cr["category"] == "Total Salary Expense":
                row_vals = [cr["category"]]
                for c_idx in range(2, 2 + num_firms):
                    col_l = get_column_letter(c_idx)
                    row_vals.append(f"={col_l}{excel_row - 2}+{col_l}{excel_row - 1}")
                row_vals.append(f"=SUM(B{excel_row}:{last_firm_col_letter}{excel_row})")
            else:
                row_vals = [cr["category"]] + [cr.get(fc, 0.0) for fc in firm_order] + [f"=SUM(B{excel_row}:{last_firm_col_letter}{excel_row})"]
            cons_matrix_rows.append(row_vals)

        net_row = 6 + len(cons_matrix_rows)
        cons_matrix_rows.append(
            ["Net Balance (Fee Collection - Total Salary Expense)"]
            + [f"={get_column_letter(c)}6-{get_column_letter(c)}11" for c in range(2, matrix_cols + 1)]
        )

        next_r = _write_table_block(
            ws_summary,
            start_row=5,
            headers=cons_headers,
            rows=cons_matrix_rows,
            currency_cols=set(range(2, matrix_cols + 1)),
            enable_autofilter=False,
        )
        for col_i in range(1, matrix_cols + 1):
            ws_summary.cell(row=6, column=col_i).fill = fee_highlight
            ws_summary.cell(row=6, column=col_i).font = Font(name="Calibri", size=10, bold=True, color="1E3A8A")
            ws_summary.cell(row=11, column=col_i).fill = summary_highlight
            ws_summary.cell(row=11, column=col_i).font = Font(name="Calibri", size=10, bold=True, color="7C2D12")
            ws_summary.cell(row=net_row, column=col_i).fill = net_highlight
            ws_summary.cell(row=net_row, column=col_i).font = Font(name="Calibri", size=10, bold=True, color="065F46")

        if yearly_by_firm:
            next_r += 2
            next_r = _add_sheet_section_label(
                ws_summary,
                next_r,
                f"Firm-wise Yearly Total Collected vs Salary Disbursed ({year_label})",
            )
            yf_rows = []
            for vf in visible_firms:
                fc_v = vf["firm_code"]
                yb = yearly_by_firm.get(fc_v, {})
                yf_rows.append([
                    vf["display_name"],
                    vf["branch"],
                    yb.get("fee_cash", 0.0),
                    yb.get("fee_online", 0.0),
                    yb.get("fee_total", 0.0),
                    yb.get("teacher_salary_total", 0.0),
                    yb.get("staff_salary_total", 0.0),
                    yb.get("total_salary_expense", 0.0),
                    yb.get("net_surplus", 0.0),
                ])
            _write_table_block(
                ws_summary,
                start_row=next_r,
                headers=[
                    "Firm Name", "Branch", "Yearly Cash Fee", "Yearly Online Fee",
                    "Yearly Fees Collected", "Yearly Teacher Salary", "Yearly Staff Salary",
                    "Yearly Total Salary Disbursed", "Yearly Net Surplus",
                ],
                rows=yf_rows,
                currency_cols={3, 4, 5, 6, 7, 8, 9},
                sum_cols={3, 4, 5, 6, 7, 8, 9},
                total_label=f"ALL FIRMS YEARLY TOTAL ({year_label})",
                enable_autofilter=False,
            )
        ws_summary.freeze_panes = "B6"
        _autofit_sheet(ws_summary, currency_cols=set(range(2, banner_cols + 1)))

    # ---------------------------------------------------------
    # SHEET 2: Monthly & Yearly Financial Breakdown (With Formulas)
    # ---------------------------------------------------------
    monthly_rows_data = report_data.get("monthly_breakdown") or []
    if monthly_rows_data:
        ws_monthly = wb.create_sheet(title="Monthly Breakdown")
        _style_title_banner(
            ws_monthly,
            col_count=8,
            title=visible_firms[0]["full_title"].upper() if is_single_firm else "SHUBHAM ACADEMY GROUP — KOLHAPUR",
            subtitle=f"MONTH-BY-MONTH FINANCIAL LEDGER ({year_label.upper()} • {scope_tag})",
            meta_line=meta_line,
        )
        m_headers = [
            "Month", "Fee Cash", "Fee Online", "Total Fee Collected",
            "Teacher Salary", "Staff Salary", "Total Salary Disbursed", "Net Surplus"
        ]
        m_table = []
        for idx_m, m in enumerate(monthly_rows_data):
            r_num = 6 + idx_m
            m_table.append([
                m["month_label"],
                m["fee_cash"],
                m["fee_online"],
                f"=B{r_num}+C{r_num}",
                m["teacher_salary_total"],
                m["staff_salary_total"],
                f"=E{r_num}+F{r_num}",
                f"=D{r_num}-G{r_num}",
            ])
        _write_table_block(
            ws_monthly,
            start_row=5,
            headers=m_headers,
            rows=m_table,
            currency_cols={2, 3, 4, 5, 6, 7, 8},
            sum_cols={2, 3, 4, 5, 6, 7, 8},
            total_label=f"YEARLY TOTAL ({year_label})",
            enable_autofilter=True,
        )
        for idx_m, m in enumerate(monthly_rows_data):
            if m.get("is_selected"):
                r_num = 6 + idx_m
                for col_i in range(1, 9):
                    c = ws_monthly.cell(row=r_num, column=col_i)
                    c.fill = selected_month_fill
                    c.font = Font(name="Calibri", size=10, bold=True, color="8B1216")
        ws_monthly.freeze_panes = "B6"
        _autofit_sheet(ws_monthly, currency_cols={2, 3, 4, 5, 6, 7, 8})

    # ---------------------------------------------------------
    # FEE COLLECTION SHEETS (Detailed Receipts + Student Summary)
    # ---------------------------------------------------------
    if rpt_type in ["consolidated", "firm_wise", "student_fees"]:
        ws_fee = wb.create_sheet(title="Fee Collected")
        f_headers = [
            "Receipt No", "Payment Date", "Student Name", "Student ID", "Parent Name",
            "Branch", "Receiving Firm", "Standard", "Batch", "Payment Mode",
            "Cash Paid By", "Cash Received By", "Transaction Ref", "Total Course Fee",
            "Amount Collected", "Remarks"
        ]
        _style_title_banner(
            ws_fee,
            col_count=len(f_headers),
            title=visible_firms[0]["full_title"].upper() if is_single_firm else "SHUBHAM ACADEMY GROUP — KOLHAPUR",
            subtitle=f"STUDENT FEE COLLECTION LEDGER ({period_label.upper()} • {scope_tag})",
            meta_line=meta_line,
        )
        f_rows = report_data.get("student_fees", {}).get("rows") or []
        f_table = [
            [
                r["receipt_number"], r["payment_date"], r["student_name"], r["student_id"],
                r["parent_name"], r["branch"], r["firm_name"], r["standard"], r["batch"],
                r["payment_mode"], r.get("cash_paid_by", ""), r.get("cash_received_by", ""),
                r["transaction_ref"], r["total_fees"], r["amount_paid"], r["remarks"],
            ]
            for r in f_rows
        ]
        curr_f = _write_table_block(
            ws_fee, 5, f_headers, f_table,
            currency_cols={14, 15}, date_cols={2}, sum_cols={15},
            total_label="GRAND TOTAL FEE COLLECTED", enable_autofilter=True,
            empty_message="No fee collection receipts found for the selected filters.",
        )
        ws_fee.cell(
            row=curr_f + 1, column=1,
            value=f"Period Fee Split — Cash: ₹{s_data['total_cash_collection']:,.2f}  |  Online: ₹{s_data['total_online_collection']:,.2f}  |  Total: ₹{s_data['total_fees_collected']:,.2f}"
        ).font = bold_sub
        ws_fee.freeze_panes = "A6"
        _autofit_sheet(ws_fee, currency_cols={14, 15})

        stu_wise_rows = report_data.get("student_fees", {}).get("student_wise") or []
        if stu_wise_rows:
            ws_stu_sum = wb.create_sheet(title="Student Fee Summary")
            sw_headers = [
                "Student Name", "Student ID", "Parent Name", "Receiving Firm", "Branch",
                "Standard", "Batch", "Total Fees", "Cash Paid", "Online Paid",
                "Period Paid", "Yearly Total"
            ]
            _style_title_banner(
                ws_stu_sum,
                col_count=len(sw_headers),
                title=visible_firms[0]["full_title"].upper() if is_single_firm else "SHUBHAM ACADEMY GROUP — KOLHAPUR",
                subtitle=f"STUDENT-WISE FEE SUMMARY ({period_label.upper()} vs {year_label.upper()})",
                meta_line=meta_line,
            )
            sw_table = [
                [
                    r["student_name"], r["student_id"], r["parent_name"], r["firm_name"],
                    r["branch"], r["standard"], r["batch"], r["total_fees"], r["cash_paid"],
                    r["online_paid"],
                    r.get("period_total") if r.get("period_total") is not None else r.get("total_paid", 0.0),
                    r.get("yearly_total") if r.get("yearly_total") is not None else r.get("total_paid", 0.0),
                ]
                for r in stu_wise_rows
            ]
            _write_table_block(
                ws_stu_sum, 5, sw_headers, sw_table,
                currency_cols={8, 9, 10, 11, 12}, sum_cols={9, 10, 11, 12},
                total_label="TOTAL (STUDENT-WISE)", enable_autofilter=True,
            )
            ws_stu_sum.freeze_panes = "A6"
            _autofit_sheet(ws_stu_sum, currency_cols={8, 9, 10, 11, 12})

    # ---------------------------------------------------------
    # TEACHER SALARY SHEETS (Disbursements + Teacher Summary)
    # ---------------------------------------------------------
    if rpt_type in ["consolidated", "firm_wise", "teacher_salary"]:
        ws_tch = wb.create_sheet(title="Teacher Salary")
        t_headers = [
            "Payment Date", "Teacher Name", "Employee ID", "Branch", "Paying Firm",
            "Batch", "Salary Month", "Payment Mode", "Cash Paid By", "Cash Received By",
            "Transaction Ref", "Remarks", "Salary Disbursed"
        ]
        _style_title_banner(
            ws_tch,
            col_count=len(t_headers),
            title=visible_firms[0]["full_title"].upper() if is_single_firm else "SHUBHAM ACADEMY GROUP — KOLHAPUR",
            subtitle=f"TEACHER SALARY DISBURSEMENT LEDGER ({period_label.upper()} • {scope_tag})",
            meta_line=meta_line,
        )
        t_rows = report_data.get("teacher_salary", {}).get("rows") or []
        t_table = [
            [
                r["payment_date"], r["teacher_name"], r["employee_id"], r["branch"],
                r["firm_name"], r["batch"], r["salary_month"], r["payment_mode"],
                r.get("cash_paid_by", ""), r.get("cash_received_by", ""),
                r["transaction_ref"], r["remarks"], r["salary_amount"],
            ]
            for r in t_rows
        ]
        curr_t = _write_table_block(
            ws_tch, 5, t_headers, t_table,
            currency_cols={13}, date_cols={1}, sum_cols={13},
            total_label="GRAND TOTAL TEACHER SALARY DISBURSED", enable_autofilter=True,
            empty_message="No teacher salary disbursements found for the selected filters.",
        )
        ws_tch.cell(
            row=curr_t + 1, column=1,
            value=f"Total Teacher Salary Disbursed: ₹{s_data['total_teacher_salary_paid']:,.2f}"
        ).font = bold_sub
        ws_tch.freeze_panes = "A6"
        _autofit_sheet(ws_tch, currency_cols={13})

        tw_rows = report_data.get("teacher_salary", {}).get("teacher_wise") or []
        if tw_rows:
            ws_tch_sum = wb.create_sheet(title="Teacher Summary")
            tw_headers = [
                "Teacher Name", "Employee ID", "Paying Firm", "Branch",
                "Cash Paid", "Online Paid", "Period Total", "Yearly Total"
            ]
            _style_title_banner(
                ws_tch_sum,
                col_count=len(tw_headers),
                title=visible_firms[0]["full_title"].upper() if is_single_firm else "SHUBHAM ACADEMY GROUP — KOLHAPUR",
                subtitle=f"TEACHER-WISE SALARY SUMMARY ({period_label.upper()} vs {year_label.upper()})",
                meta_line=meta_line,
            )
            tw_table = [
                [
                    r["teacher_name"], r["employee_id"], r["firm_name"], r["branch"],
                    r["cash_paid"], r["online_paid"], r["period_total"], r["yearly_total"],
                ]
                for r in tw_rows
            ]
            _write_table_block(
                ws_tch_sum, 5, tw_headers, tw_table,
                currency_cols={5, 6, 7, 8}, sum_cols={5, 6, 7, 8},
                total_label="TOTAL (TEACHER-WISE)", enable_autofilter=True,
            )
            ws_tch_sum.freeze_panes = "A6"
            _autofit_sheet(ws_tch_sum, currency_cols={5, 6, 7, 8})

    # ---------------------------------------------------------
    # STAFF SALARY SHEETS
    # ---------------------------------------------------------
    if rpt_type in ["consolidated", "firm_wise", "staff_salary"]:
        ws_stf = wb.create_sheet(title="Staff Salary")
        s_headers = [
            "Payment Date", "Staff Name", "Employee ID", "Designation", "Branch",
            "Paying Firm", "Salary Month", "Payment Mode", "Transaction Ref",
            "Remarks", "Salary Disbursed"
        ]
        _style_title_banner(
            ws_stf,
            col_count=len(s_headers),
            title=visible_firms[0]["full_title"].upper() if is_single_firm else "SHUBHAM ACADEMY GROUP — KOLHAPUR",
            subtitle=f"NON-TEACHING STAFF SALARY LEDGER ({period_label.upper()} • {scope_tag})",
            meta_line=meta_line,
        )
        s_rows = report_data.get("staff_salary", {}).get("rows") or []
        s_table = [
            [
                r["payment_date"], r["staff_name"], r["employee_id"], r["designation"],
                r["branch"], r["firm_name"], r["salary_month"], r["payment_mode"],
                r["transaction_ref"], r["remarks"], r["salary_amount"],
            ]
            for r in s_rows
        ]
        curr_s = _write_table_block(
            ws_stf, 5, s_headers, s_table,
            currency_cols={11}, date_cols={1}, sum_cols={11},
            total_label="GRAND TOTAL STAFF SALARY DISBURSED", enable_autofilter=True,
            empty_message="No non-teaching staff salary disbursements found for the selected filters.",
        )
        ws_stf.cell(
            row=curr_s + 1, column=1,
            value=f"Total Staff Salary Disbursed: ₹{s_data['total_staff_salary_paid']:,.2f}"
        ).font = bold_sub
        ws_stf.freeze_panes = "A6"
        _autofit_sheet(ws_stf, currency_cols={11})

    # ---------------------------------------------------------
    # PER-FIRM DEDICATED WORKSHEETS (Only added in multi-firm exports so single-firm has zero duplicates)
    # ---------------------------------------------------------
    if not is_single_firm:
        for firm in visible_firms:
            fc = firm["firm_code"]
            ws = wb.create_sheet(title=firm["sheet_name"][:31])

            firm_fees = [r for r in report_data["student_fees"]["rows"] if r["firm_code"] == fc]
            firm_teachers = [r for r in report_data["teacher_salary"]["rows"] if r["firm_code"] == fc]
            firm_staff = [r for r in report_data["staff_salary"]["rows"] if r["firm_code"] == fc]
            firm_bkt = report_data["by_firm"][fc]
            firm_yb = yearly_by_firm.get(fc, firm_bkt)

            col_count_banner = 16 if rpt_type in ["student_fees", "consolidated", "firm_wise"] else 13
            _style_title_banner(
                ws,
                col_count=col_count_banner,
                title=f"{firm['full_title'].upper()}",
                subtitle=f"{title_map.get(rpt_type, 'FIRM FINANCIAL LEDGER')} — {period_label} ({firm['timing']})",
                meta_line=f"Firm Code: {fc}  |  Branch: {firm['branch']}  |  {meta_line}",
            )

            curr = 5
            curr = _add_sheet_section_label(ws, curr, f"Firm Financial Overview ({period_label} vs Yearly {year_label})")
            curr = _write_table_block(
                ws,
                curr,
                ["Firm Financial Summary", f"Period ({period_label})", f"Yearly Total ({year_label})"],
                [
                    ["Fees Collected (Cash)", firm_bkt.get("fee_cash", 0.0), firm_yb.get("fee_cash", 0.0)],
                    ["Fees Collected (Online / UPI)", firm_bkt.get("fee_online", 0.0), firm_yb.get("fee_online", 0.0)],
                    ["Total Fees Collected", firm_bkt.get("fee_total", 0.0), firm_yb.get("fee_total", 0.0)],
                    ["Teacher Salary Disbursed", firm_bkt.get("teacher_salary_total", 0.0), firm_yb.get("teacher_salary_total", 0.0)],
                    ["Staff Salary Disbursed", firm_bkt.get("staff_salary_total", 0.0), firm_yb.get("staff_salary_total", 0.0)],
                    ["Total Salary Disbursed", firm_bkt.get("total_salary_expense", 0.0), firm_yb.get("total_salary_expense", 0.0)],
                    [
                        "Net Balance (Collected - Disbursed)",
                        round(firm_bkt.get("fee_total", 0.0) - firm_bkt.get("total_salary_expense", 0.0), 2),
                        round(firm_yb.get("fee_total", 0.0) - firm_yb.get("total_salary_expense", 0.0), 2),
                    ],
                ],
                currency_cols={2, 3},
                enable_autofilter=False,
            )
            curr += 1

            if rpt_type in ["student_fees", "consolidated", "firm_wise"]:
                curr = _add_sheet_section_label(ws, curr, f"Student Fee Collection — {firm['display_name']}")
                fee_headers = [
                    "Receipt No", "Payment Date", "Student Name", "Student ID", "Parent Name",
                    "Branch", "Receiving Firm", "Standard", "Batch", "Payment Mode",
                    "Cash Paid By", "Cash Received By", "Transaction Ref", "Total Course Fee",
                    "Amount Collected", "Remarks"
                ]
                fee_table = [
                    [
                        r["receipt_number"], r["payment_date"], r["student_name"], r["student_id"],
                        r["parent_name"], r["branch"], r["firm_name"], r["standard"], r["batch"],
                        r["payment_mode"], r.get("cash_paid_by", ""), r.get("cash_received_by", ""),
                        r["transaction_ref"], r["total_fees"], r["amount_paid"], r["remarks"],
                    ]
                    for r in firm_fees
                ]
                curr = _write_table_block(
                    ws, curr, fee_headers, fee_table,
                    currency_cols={14, 15}, date_cols={2}, sum_cols={15},
                    total_label="TOTAL STUDENT FEE COLLECTION",
                    enable_autofilter=False,
                    empty_message="No fee receipts recorded under this firm for the selected filters.",
                )
                curr += 1

            if rpt_type in ["teacher_salary", "consolidated", "firm_wise"]:
                curr = _add_sheet_section_label(ws, curr, f"Teacher Salary Disbursements — {firm['display_name']}")
                tch_headers = [
                    "Payment Date", "Teacher Name", "Employee ID", "Branch", "Paying Firm",
                    "Batch", "Salary Month", "Payment Mode", "Cash Paid By", "Cash Received By",
                    "Transaction Ref", "Remarks", "Salary Disbursed"
                ]
                tch_table = [
                    [
                        r["payment_date"], r["teacher_name"], r["employee_id"], r["branch"],
                        r["firm_name"], r["batch"], r["salary_month"], r["payment_mode"],
                        r.get("cash_paid_by", ""), r.get("cash_received_by", ""),
                        r["transaction_ref"], r["remarks"], r["salary_amount"],
                    ]
                    for r in firm_teachers
                ]
                curr = _write_table_block(
                    ws, curr, tch_headers, tch_table,
                    currency_cols={13}, date_cols={1}, sum_cols={13},
                    total_label="TOTAL TEACHER SALARY DISBURSED",
                    enable_autofilter=False,
                    empty_message="No teacher salary disbursements recorded under this firm for the selected filters.",
                )
                curr += 1

            if rpt_type in ["staff_salary", "consolidated", "firm_wise"]:
                curr = _add_sheet_section_label(ws, curr, f"Non-Teaching Staff Salary Disbursements — {firm['display_name']}")
                st_headers = [
                    "Payment Date", "Staff Name", "Employee ID", "Designation", "Branch",
                    "Paying Firm", "Salary Month", "Payment Mode", "Transaction Ref",
                    "Remarks", "Salary Disbursed"
                ]
                st_table = [
                    [
                        r["payment_date"], r["staff_name"], r["employee_id"], r["designation"],
                        r["branch"], r["firm_name"], r["salary_month"], r["payment_mode"],
                        r["transaction_ref"], r["remarks"], r["salary_amount"],
                    ]
                    for r in firm_staff
                ]
                curr = _write_table_block(
                    ws, curr, st_headers, st_table,
                    currency_cols={11}, date_cols={1}, sum_cols={11},
                    total_label="TOTAL STAFF SALARY DISBURSED",
                    enable_autofilter=False,
                    empty_message="No non-teaching staff salary disbursements recorded under this firm for the selected filters.",
                )

            ws.freeze_panes = "A6"
            _autofit_sheet(ws, currency_cols={2, 3, 11, 13, 14, 15})

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
