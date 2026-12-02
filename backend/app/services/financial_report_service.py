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

    visible_firms = [
        f for f in FIRMS
        if (not allowed_branch or normalize_branch_canonical(f["branch"]) == allowed_branch)
        and (not branch or str(branch).upper() in ["ALL", "BOTH"] or normalize_branch_canonical(f["branch"]) == normalize_branch_canonical(branch))
    ]
    firm_buckets: Dict[str, Dict[str, Any]] = {f["firm_code"]: _empty_firm_bucket(f) for f in FIRMS}

    students_map = await _load_student_lookup()
    teachers_map, _ = await _load_teacher_lookup()

    # ---------------------------------------------------------
    # 1. Student Fee Payments (No duplicate counting; partial installments supported)
    # ---------------------------------------------------------
    fee_payments = await FeePayment.find_all().to_list()
    seen_fee_ids = set()
    fee_rows: List[Dict[str, Any]] = []
    student_wise_totals: Dict[str, Dict[str, Any]] = {}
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

        if not _in_period(pay_dt, start_dt, end_dt):
            continue

        if not _filter_matches_scope(
            firm_info, std_short, batch_stream, mode_cat,
            allowed_branch, branch, firm_code, standard, batch, payment_mode
        ):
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
                "installments_count": 0,
            }
        sw = student_wise_totals[sw_key]
        sw["total_paid"] += amt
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
                "ref": getattr(s, "transaction_ref", "--"),
                "firm_code": getattr(s, "firm_code", None),
                "firm_name": getattr(s, "firm_name", None),
                "branch": getattr(s, "branch", None) or t_info.get("branch"),
                "standard": getattr(s, "standard", None) or "",
                "batch": getattr(s, "batch", None) or "",
                "remarks": getattr(s, "remarks", None) or "",
            })

        for ev in events:
            firm_info = resolve_firm(
                firm_code=ev["firm_code"],
                firm_name=ev["firm_name"],
                branch=ev["branch"],
                standard=ev["standard"],
                account_type=getattr(s, "account_type", None),
                allow_fallback=True,
            )
            if not firm_info:
                continue

            mode_cat = normalize_payment_category(ev["mode"])
            ev_dt = ev["date"]
            std_short = normalize_standard_short(ev["standard"], ev["batch"]) or ev["standard"] or "--"
            batch_stream = normalize_stream_batch(ev["batch"]) if ev["batch"] else "--"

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

    for f in FIRMS:
        b = firm_buckets[f["firm_code"]]
        b["total_salary_expense"] = round(b["teacher_salary_total"] + b["staff_salary_total"], 2)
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
        for f in FIRMS:
            val = round(float(firm_buckets[f["firm_code"]][key]), 2)
            row_dict[f["firm_code"]] = val
            combined += val
        row_dict["combined_total"] = round(combined, 2)
        consolidated_rows.append(row_dict)

    fee_rows.sort(key=lambda r: r.get("payment_date", ""), reverse=True)
    teacher_rows.sort(key=lambda r: r.get("payment_date", ""), reverse=True)
    staff_rows.sort(key=lambda r: r.get("payment_date", ""), reverse=True)

    return {
        "period_type": (report_period or "monthly").lower(),
        "period_label": period_label,
        "year_label": yr_label,
        "year_mode": year_mode,
        "report_type": report_type,
        "scope_branch": allowed_branch or branch or "All Branches",
        "generated_by": getattr(current_user, "full_name", None) or "Academy Admin",
        "generated_at": datetime.now().strftime("%d %b %Y, %I:%M %p"),
        "firms_meta": FIRMS,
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
        "by_firm": firm_buckets,
        "consolidated_rows": consolidated_rows,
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


def _style_title_banner(ws, col_count: int, title: str, subtitle: str, meta_line: str):
    last_col = get_column_letter(max(col_count, 4))
    ws.merge_cells(f"A1:{last_col}1")
    c1 = ws["A1"]
    c1.value = title
    c1.font = Font(name="Calibri", size=15, bold=True, color="FFFFFF")
    c1.fill = PatternFill(start_color="8B1216", end_color="8B1216", fill_type="solid")
    c1.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 30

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
    c3.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[3].height = 18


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

    ws.row_dimensions[start_row].height = 24
    for col_idx, h in enumerate(headers, 1):
        c = ws.cell(row=start_row, column=col_idx, value=h)
        c.fill = header_fill
        c.font = header_font
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = border

    data_start = start_row + 1
    curr_row = data_start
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
    if enable_autofilter and len(headers) > 0:
        last_col_letter = get_column_letter(len(headers))
        filter_end_row = max(start_row, data_end)
        ws.auto_filter.ref = f"A{start_row}:{last_col_letter}{filter_end_row}"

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


def _autofit_sheet(ws, skip_rows: Optional[set] = None):
    skip_rows = skip_rows or {1, 2, 3}
    for col in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col[0].column)
        for cell in col:
            if cell.row in skip_rows:
                continue
            val = cell.value
            if val is not None:
                s = str(val)
                if s.startswith("="):
                    s = "₹9,999,999.00"
                max_len = max(max_len, len(s))
        ws.column_dimensions[col_letter].width = min(max(max_len + 4, 14), 38)


def build_financial_excel_bytes(report_data: Dict[str, Any]) -> bytes:
    """
    Build a 5-worksheet Excel workbook matching specification:
      Sheet 1: Consolidated Summary
      Sheet 2: Shubham Tutorial
      Sheet 3: Shubham Academy (Mangalwar)
      Sheet 4: Shubham Coaching Classes
      Sheet 5: Shubham Academy (Tarabai)
    """
    wb = openpyxl.Workbook()
    ws_summary = wb.active
    ws_summary.title = "Consolidated Summary"

    period_label = report_data["period_label"]
    year_label = report_data["year_label"]
    rpt_type = report_data.get("report_type", "consolidated")
    meta_line = (
        f"Reporting Period: {period_label}  |  Yearly Window: {year_label}  |  "
        f"Generated By: {report_data['generated_by']} on {report_data['generated_at']}"
    )

    # ---------------------------------------------------------
    # SHEET 1: Consolidated Summary across all 4 firms
    # ---------------------------------------------------------
    title_map = {
        "teacher_salary": "FIRM-WISE TEACHER SALARY REPORT",
        "staff_salary": "FIRM-WISE NON-TEACHING STAFF SALARY REPORT",
        "student_fees": "FIRM-WISE STUDENT FEE COLLECTION REPORT",
        "consolidated": "CONSOLIDATED FINANCIAL SUMMARY (ALL FOUR FIRMS)",
        "firm_wise": "FIRM-WISE FINANCIAL REPORT (ALL FOUR FIRMS)",
    }
    _style_title_banner(
        ws_summary,
        col_count=6,
        title="SHUBHAM ACADEMY GROUP — KOLHAPUR",
        subtitle=f"{title_map.get(rpt_type, 'FIRM-WISE FINANCIAL REPORT')} ({period_label.upper()})",
        meta_line=meta_line,
    )

    cons_headers = [
        "Financial Category",
        "Shubham Tutorial (Mangalwar Peth)",
        "Shubham Academy (Mangalwar Peth)",
        "Shubham Coaching Classes (Tarabai Park)",
        "Shubham Academy (Tarabai Park)",
        "Combined Total (All 4 Firms)",
    ]
    cons_matrix_rows = []
    firm_order = [
        "SHUBHAM_TUTORIAL_MP",
        "SHUBHAM_ACADEMY_MP",
        "SHUBHAM_COACHING_TP",
        "SHUBHAM_ACADEMY_TP",
    ]
    # Data starts at row 6 (header row = 5)
    for idx, cr in enumerate(report_data["consolidated_rows"]):
        excel_row = 6 + idx
        if cr["category"] == "Total Salary Expense":
            # Dynamic formula summing Teacher Salary (row 9) + Staff Salary (row 10)
            row_vals = [cr["category"]]
            for c_idx in range(2, 6):
                col_l = get_column_letter(c_idx)
                row_vals.append(f"={col_l}{excel_row - 2}+{col_l}{excel_row - 1}")
            row_vals.append(f"=SUM(B{excel_row}:E{excel_row})")
        else:
            row_vals = [cr["category"]] + [cr[fc] for fc in firm_order] + [f"=SUM(B{excel_row}:E{excel_row})"]
        cons_matrix_rows.append(row_vals)

    # Add Net Surplus row (Student Fee Collection row 6 - Total Salary Expense row 11)
    net_row = 6 + len(cons_matrix_rows)
    cons_matrix_rows.append([
        "Net Balance (Fee Collection - Total Salary Expense)",
        f"=B6-B11", f"=C6-C11", f"=D6-D11", f"=E6-E11", f"=F6-F11"
    ])

    next_r = _write_table_block(
        ws_summary,
        start_row=5,
        headers=cons_headers,
        rows=cons_matrix_rows,
        currency_cols={2, 3, 4, 5, 6},
        sum_cols=set(),
        enable_autofilter=True,
    )

    # Highlight summary rows on Sheet 1 (Total Salary Expense row 11 & Net Balance row 12)
    summary_highlight = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
    net_highlight = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")
    for col_i in range(1, 7):
        c_exp = ws_summary.cell(row=11, column=col_i)
        c_exp.fill = summary_highlight
        c_exp.font = Font(name="Calibri", size=10, bold=True, color="7C2D12")
        c_net = ws_summary.cell(row=net_row, column=col_i)
        c_net.fill = net_highlight
        c_net.font = Font(name="Calibri", size=10, bold=True, color="065F46")

    # Quick Executive Summary Breakdown below Matrix
    next_r += 2
    s_data = report_data["summary"]
    kpi_rows = [
        ["Total Fees Collected", s_data["total_fees_collected"]],
        ["Total Cash Fee Collection", s_data["total_cash_collection"]],
        ["Total Online Fee Collection", s_data["total_online_collection"]],
        ["Total Teacher Salary Paid", s_data["total_teacher_salary_paid"]],
        ["Total Staff Salary Paid", s_data["total_staff_salary_paid"]],
        ["Total Salary Expenses", s_data["total_salary_expenses"]],
    ]
    _write_table_block(
        ws_summary,
        start_row=next_r,
        headers=["Key Financial Metric", "Amount (INR)"],
        rows=kpi_rows,
        currency_cols={2},
        enable_autofilter=False,
    )
    ws_summary.freeze_panes = "B6"
    _autofit_sheet(ws_summary)

    # ---------------------------------------------------------
    # SHEETS 2 - 5: One worksheet per firm
    # ---------------------------------------------------------
    for firm in FIRMS:
        fc = firm["firm_code"]
        ws = wb.create_sheet(title=firm["sheet_name"][:31])

        firm_fees = [r for r in report_data["student_fees"]["rows"] if r["firm_code"] == fc]
        firm_teachers = [r for r in report_data["teacher_salary"]["rows"] if r["firm_code"] == fc]
        firm_staff = [r for r in report_data["staff_salary"]["rows"] if r["firm_code"] == fc]
        firm_bkt = report_data["by_firm"][fc]

        col_count_banner = 11 if rpt_type in ["student_fees", "consolidated", "firm_wise"] else 10
        _style_title_banner(
            ws,
            col_count=col_count_banner,
            title=f"{firm['full_title'].upper()}",
            subtitle=f"{title_map.get(rpt_type, 'FIRM FINANCIAL LEDGER')} — {period_label} ({firm['timing']})",
            meta_line=f"Firm Code: {fc}  |  Branch: {firm['branch']}  |  {meta_line}",
        )

        curr = 5
        bold_section = Font(name="Calibri", size=11, bold=True, color="8B1216")
        bold_sub = Font(name="Calibri", size=10, bold=True, color="1E293B")

        def _add_section_label(row_num: int, text: str):
            c = ws.cell(row=row_num, column=1, value=text)
            c.font = bold_section
            ws.row_dimensions[row_num].height = 22
            return row_num + 1

        if rpt_type in ["student_fees", "consolidated", "firm_wise"]:
            curr = _add_section_label(curr, f"Student Fee Collection — {firm['display_name']}")
            fee_headers = [
                "Receipt No", "Student Name", "Student ID", "Parent Name", "Branch",
                "Firm Name", "Standard", "Batch", "Total Fees", "Amount Paid",
                "Payment Date", "Payment Mode", "Transaction Ref", "Remarks"
            ]
            fee_table = [
                [
                    r["receipt_number"], r["student_name"], r["student_id"], r["parent_name"],
                    r["branch"], r["firm_name"], r["standard"], r["batch"],
                    r["total_fees"], r["amount_paid"], r["payment_date"],
                    r["payment_mode"], r["transaction_ref"], r["remarks"],
                ]
                for r in firm_fees
            ]
            curr = _write_table_block(
                ws, curr, fee_headers, fee_table,
                currency_cols={9, 10}, date_cols={11}, sum_cols={10},
                total_label="TOTAL STUDENT FEE COLLECTION",
                enable_autofilter=(rpt_type == "student_fees"),
            )
            ws.cell(row=curr, column=1, value=f"Cash Collection: ₹{firm_bkt['fee_cash']:,.2f}  |  Online Collection: ₹{firm_bkt['fee_online']:,.2f}").font = bold_sub
            curr += 2

        if rpt_type in ["teacher_salary", "consolidated", "firm_wise"]:
            curr = _add_section_label(curr, f"Teacher Salary Disbursements — {firm['display_name']}")
            tch_headers = [
                "Teacher Name", "Employee ID", "Branch", "Firm Name", "Standard",
                "Batch", "Salary Month", "Payment Date", "Payment Mode",
                "Transaction Ref", "Remarks", "Salary Amount"
            ]
            tch_table = [
                [
                    r["teacher_name"], r["employee_id"], r["branch"], r["firm_name"],
                    r["standard"], r["batch"], r["salary_month"], r["payment_date"],
                    r["payment_mode"], r["transaction_ref"], r["remarks"], r["salary_amount"],
                ]
                for r in firm_teachers
            ]
            curr = _write_table_block(
                ws, curr, tch_headers, tch_table,
                currency_cols={12}, date_cols={8}, sum_cols={12},
                total_label="TOTAL TEACHER SALARY DISBURSED",
                enable_autofilter=(rpt_type == "teacher_salary"),
            )
            ws.cell(row=curr, column=1, value=f"Cash Paid: ₹{firm_bkt['teacher_salary_cash']:,.2f}  |  Online Paid: ₹{firm_bkt['teacher_salary_online']:,.2f}").font = bold_sub
            curr += 2

        if rpt_type in ["staff_salary", "consolidated", "firm_wise"]:
            curr = _add_section_label(curr, f"Non-Teaching Staff Salary Disbursements — {firm['display_name']}")
            st_headers = [
                "Staff Name", "Employee ID", "Designation", "Branch", "Firm Name",
                "Salary Month", "Payment Date", "Payment Mode", "Transaction Ref",
                "Remarks", "Salary Amount"
            ]
            st_table = [
                [
                    r["staff_name"], r["employee_id"], r["designation"], r["branch"],
                    r["firm_name"], r["salary_month"], r["payment_date"],
                    r["payment_mode"], r["transaction_ref"], r["remarks"], r["salary_amount"],
                ]
                for r in firm_staff
            ]
            curr = _write_table_block(
                ws, curr, st_headers, st_table,
                currency_cols={11}, date_cols={7}, sum_cols={11},
                total_label="TOTAL STAFF SALARY DISBURSED",
                enable_autofilter=(rpt_type == "staff_salary"),
            )
            ws.cell(row=curr, column=1, value=f"Cash Paid: ₹{firm_bkt['staff_salary_cash']:,.2f}  |  Online Paid: ₹{firm_bkt['staff_salary_online']:,.2f}").font = bold_sub
            curr += 2

        ws.freeze_panes = "A6"
        _autofit_sheet(ws)

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
