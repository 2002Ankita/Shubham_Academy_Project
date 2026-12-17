from app.models.salary import SalaryPayment, Installment
from app.models.teacher import Teacher
from app.models.user import User
from fastapi import HTTPException
from datetime import datetime
from bson import ObjectId
import random

def _month_sort_key(month_str: str) -> tuple:
    """Helper to convert month strings like 'November 2026' into a sortable (year, month) tuple."""
    try:
        dt = datetime.strptime(str(month_str).strip(), "%B %Y")
        return (dt.year, dt.month)
    except Exception:
        try:
            dt = datetime.strptime(str(month_str).strip(), "%b %Y")
            return (dt.year, dt.month)
        except Exception:
            return (0, 0)

async def _format_salary(s: SalaryPayment) -> dict:
    teacher_obj = None
    if isinstance(s.teacher, Teacher):
        teacher_obj = s.teacher
    elif getattr(s, 'teacher', None):
        try:
            teacher_obj = await Teacher.get(s.teacher.ref.id)
            s.teacher = teacher_obj
        except Exception:
            pass
        
    user_name = ""
    if teacher_obj and getattr(teacher_obj, "user", None):
        try:
            user_obj = teacher_obj.user if isinstance(teacher_obj.user, User) else await User.get(teacher_obj.user.ref.id)
            if user_obj:
                user_name = user_obj.full_name
        except Exception:
            pass

    if not user_name and teacher_obj:
        user_name = getattr(teacher_obj, "employee_id", "Academy Faculty")

    subjects = ", ".join(teacher_obj.subjects) if teacher_obj and getattr(teacher_obj, 'subjects', None) else "General"

    raw_status = s.status or "Processing"
    is_disbursed = raw_status in ["Disbursed", "Fully Paid"]
    
    inst_list = getattr(s, 'installments', []) or []
    inst_total = sum(float(inst.amount or 0.0) for inst in inst_list) if inst_list else 0.0

    current_paid = float(getattr(s, 'amount_paid', 0.0) or 0.0)
    if inst_total > current_paid:
        current_paid = inst_total

    if is_disbursed:
        if current_paid <= 0.0 and s.net_payable > 0.0:
            current_paid = float(s.net_payable)
        amount_pending = 0.0
        final_status = "Disbursed"
    elif current_paid >= float(s.net_payable) and float(s.net_payable) > 0.0:
        amount_pending = 0.0
        final_status = "Disbursed"
    elif current_paid > 0.0:
        amount_pending = max(0.0, float(s.net_payable) - current_paid)
        final_status = "Partially Paid"
    else:
        amount_pending = max(0.0, float(s.net_payable))
        final_status = raw_status

    recovery_val = getattr(s, 'recovery', None)
    if recovery_val is None:
        recovery_val = float(s.deductions or 0.0)
    yearly_val = getattr(s, 'yearly_salary', None)
    if yearly_val is None:
        yearly_val = round(float(s.net_payable or s.base_salary or 0.0) * 12.0, 2)
    account_type_val = getattr(s, 'account_type', None) or "Academy"
    payment_mode_val = getattr(s, 'payment_mode', None)
    if not payment_mode_val:
        payment_mode_val = "Cash" if str(s.transaction_ref or "").upper().startswith("CASH") else "NEFT"

    rate_val = float(getattr(s, 'hourly_rate', 0.0) or (getattr(teacher_obj, 'hourly_rate', 0.0) if teacher_obj else 0.0) or 500.0)
    if rate_val <= 1.0:
        rate_val = 500.0
    working_hours_val = float(getattr(s, 'working_hours', 0.0) or 0.0)
    calculated_sal_val = round(working_hours_val * rate_val, 2)

    emp_id_val = getattr(s, 'employee_id', None) or (getattr(teacher_obj, 'employee_id', '') if teacher_obj else '') or ''
    t_branch_val = getattr(s, 'branch', None) or (getattr(teacher_obj, 'branch', '') if teacher_obj else '') or ''
    firm_code_val = getattr(s, 'firm_code', None) or ''
    firm_name_val = getattr(s, 'firm_name', None) or ''
    std_val = getattr(s, 'standard', None) or ''
    batch_val = getattr(s, 'batch', None) or ''
    remarks_val = getattr(s, 'remarks', None) or ''

    return {
        "id": str(s.id),
        "teacherId": str(teacher_obj.id) if teacher_obj else "",
        "employeeId": emp_id_val,
        "teacherName": user_name,
        "subject": subjects,
        "branch": t_branch_val,
        "firmCode": firm_code_val,
        "firmName": firm_name_val,
        "standard": std_val,
        "batch": batch_val,
        "remarks": remarks_val,
        "month": s.month_name,
        "baseSalary": s.base_salary,
        "allowances": s.allowances,
        "deductions": s.deductions,
        "recovery": recovery_val,
        "yearlySalary": yearly_val,
        "accountType": account_type_val,
        "paymentMode": payment_mode_val,
        "cashPaidBy": getattr(s, 'cash_paid_by', None) or "",
        "cashReceivedBy": getattr(s, 'cash_received_by', None) or "",
        "netPayable": s.net_payable,
        "workingHours": working_hours_val,
        "hourlyRate": rate_val,
        "calculatedSalary": calculated_sal_val,
        "amountPaid": current_paid,
        "amountPending": amount_pending,
        "status": final_status,
        "disbursedDate": s.disbursed_date.strftime("%Y-%m-%d") if s.disbursed_date else "--",
        "transactionRef": s.transaction_ref,
        "installments": [
            {
                "amount": inst.amount,
                "date": inst.date.strftime("%Y-%m-%d %H:%M") if inst.date else "",
                "transactionRef": inst.transaction_ref,
                "paymentMode": getattr(inst, "payment_mode", None) or payment_mode_val,
                "cashPaidBy": getattr(inst, "cash_paid_by", None) or "",
                "cashReceivedBy": getattr(inst, "cash_received_by", None) or "",
                "firmCode": getattr(inst, "firm_code", None) or firm_code_val,
                "firmName": getattr(inst, "firm_name", None) or firm_name_val,
                "branch": getattr(inst, "branch", None) or t_branch_val,
                "standard": getattr(inst, "standard", None) or std_val,
                "batch": getattr(inst, "batch", None) or batch_val,
                "remarks": getattr(inst, "remarks", None) or "",
            }
            for inst in inst_list
        ]
    }

async def ensure_current_month_salaries(target_month: str = None) -> None:
    """
    Ensures that when a new month starts, salary payment draft records
    are automatically generated for all faculty members and immediately visible,
    with hours and compensation strictly calculated based on check-in and check-out attendance.
    """
    if not target_month:
        target_month = datetime.now().strftime("%B %Y")

    teachers = await Teacher.find_all().to_list()
    if not teachers:
        return

    # Check which teachers already have a salary record for this month
    existing_salaries = await SalaryPayment.find(SalaryPayment.month_name == target_month).to_list()
    existing_teacher_ids = set()
    for s in existing_salaries:
        if s.teacher:
            if hasattr(s.teacher, "id"):
                existing_teacher_ids.add(str(s.teacher.id))
            elif hasattr(s.teacher, "ref") and hasattr(s.teacher.ref, "id"):
                existing_teacher_ids.add(str(s.teacher.ref.id))

    # Check attendance check-in/out hours for this month
    faculty_hours_map = {}
    try:
        from app.services.attendance_service import get_teachers_monthly_hours_summary
        summary = await get_teachers_monthly_hours_summary(target_month)
        for f in summary.get("faculty_records", []):
            tid = f.get("teacher_id")
            if tid:
                faculty_hours_map[tid] = f
            tname = f.get("teacher_name")
            if tname:
                faculty_hours_map[tname.lower()] = f
    except Exception as e:
        print("Error fetching attendance hours summary:", e)

    for t in teachers:
        t_id_str = str(t.id)
        if t_id_str in existing_teacher_ids:
            continue

        user_obj = None
        if isinstance(t.user, User):
            user_obj = t.user
        elif getattr(t, 'user', None):
            try:
                user_obj = await User.get(t.user.ref.id)
            except Exception:
                pass
        t_name = (user_obj.full_name if user_obj else "").lower()

        # Check if attendance hours give a calculated salary
        att_data = faculty_hours_map.get(t_id_str) or (faculty_hours_map.get(t_name) if t_name else {})
        working_hours = float(att_data.get("total_hours", 0.0) or 0.0)
        rate = float(getattr(t, "hourly_rate", 0.0) or att_data.get("hourly_rate", 500.0) or 500.0)
        if rate <= 1.0:
            rate = 500.0
        calc_salary = round(working_hours * rate, 2)

        new_record = SalaryPayment(
            teacher=t,
            month_name=target_month,
            base_salary=calc_salary,
            allowances=0.0,
            deductions=0.0,
            net_payable=calc_salary,
            amount_paid=0.0,
            amount_pending=calc_salary,
            working_hours=working_hours,
            hourly_rate=rate,
            status="Processing",
            transaction_ref="--",
            installments=[]
        )
        await new_record.insert()

async def get_all_salaries(branch: str = None, current_user: User = None) -> list[dict]:
    try:
        await ensure_current_month_salaries()
    except Exception as e:
        print("Auto-ensure current month salary error:", e)

    salaries = await SalaryPayment.find_all().to_list()

    # Cache monthly attendance summaries by month_name to calculate hours from check-in/out
    month_summaries = {}
    from app.services.attendance_service import get_teachers_monthly_hours_summary

    distinct_months = set(s.month_name for s in salaries if s.month_name)
    for m in distinct_months:
        try:
            summary = await get_teachers_monthly_hours_summary(m)
            fac_map = {}
            for f in summary.get("faculty_records", []):
                if f.get("teacher_id"):
                    fac_map[str(f["teacher_id"])] = f
                if f.get("teacher_name"):
                    fac_map[f["teacher_name"].lower()] = f
            month_summaries[m] = fac_map
        except Exception as ex:
            print(f"Error fetching monthly hours for {m}:", ex)

    # Dynamically sync calculated hours & salary for each salary record
    for s in salaries:
        t_id_str = None
        t_name = ""
        teacher_obj = None
        if isinstance(s.teacher, Teacher):
            teacher_obj = s.teacher
        elif getattr(s, 'teacher', None):
            try:
                teacher_obj = await Teacher.get(s.teacher.ref.id)
            except Exception:
                pass
        if teacher_obj:
            t_id_str = str(teacher_obj.id)
            if getattr(teacher_obj, "user", None):
                try:
                    u = teacher_obj.user if isinstance(teacher_obj.user, User) else await User.get(teacher_obj.user.ref.id)
                    if u:
                        t_name = u.full_name.lower()
                except Exception:
                    pass

        fac_map = month_summaries.get(s.month_name, {})
        att_data = fac_map.get(t_id_str) or (fac_map.get(t_name) if t_name else None)
        if att_data:
            hrs = float(att_data.get("total_hours", 0.0) or 0.0)
            rate = float(getattr(s, "hourly_rate", 0.0) or (getattr(teacher_obj, "hourly_rate", 0.0) if teacher_obj else 0.0) or att_data.get("hourly_rate", 500.0) or 500.0)
            if rate <= 1.0:
                rate = 500.0
            calc_sal = round(hrs * rate, 2)
            s.working_hours = hrs
            s.hourly_rate = rate

            if s.status not in ["Disbursed", "Fully Paid"]:
                s.base_salary = calc_sal
                s.allowances = 0.0
                s.net_payable = max(0.0, calc_sal - float(s.recovery or s.deductions or 0.0))
                s.amount_pending = max(0.0, s.net_payable - float(s.amount_paid or 0.0))
            await s.save()

    formatted = [await _format_salary(s) for s in salaries]

    from app.core.firms import FIRM_BY_CODE, normalize_branch_canonical
    role_norm = (getattr(current_user, "role", "") or "").lower().replace("-", "_") if current_user else ""
    target_branch = branch
    if role_norm == "admin" and getattr(current_user, "branch", None):
        target_branch = current_user.branch

    if target_branch and str(target_branch).upper() not in ["ALL", "BOTH"]:
        tb_canon = normalize_branch_canonical(target_branch)
        scoped = []
        for item in formatted:
            fc = item.get("firmCode")
            if fc and fc in FIRM_BY_CODE:
                item_branch = normalize_branch_canonical(FIRM_BY_CODE[fc]["branch"])
            else:
                item_branch = normalize_branch_canonical(item.get("branch"))
            if item_branch == tb_canon:
                scoped.append(item)
        formatted = scoped

    # Sort chronologically descending so the new / current month is at the top
    formatted.sort(key=lambda x: (_month_sort_key(x.get("month", "")), x.get("teacherName", "")), reverse=True)
    return formatted

async def get_my_salaries(user_id: ObjectId) -> list[dict]:
    try:
        await ensure_current_month_salaries()
    except Exception as e:
        print("Auto-ensure current month salary error:", e)

    teacher = await Teacher.find_one(Teacher.user.id == user_id)
    if not teacher:
        return []
    salaries = await SalaryPayment.find(SalaryPayment.teacher.id == teacher.id).to_list()

    from app.services.attendance_service import get_teachers_monthly_hours_summary
    for s in salaries:
        try:
            summary = await get_teachers_monthly_hours_summary(s.month_name)
            for f in summary.get("faculty_records", []):
                if str(f.get("teacher_id")) == str(teacher.id) or f.get("teacher_name", "").lower() == (teacher.employee_id or "").lower():
                    hrs = float(f.get("total_hours", 0.0) or 0.0)
                    rate = float(getattr(s, "hourly_rate", 0.0) or getattr(teacher, "hourly_rate", 0.0) or f.get("hourly_rate", 500.0) or 500.0)
                    if rate <= 1.0:
                        rate = 500.0
                    calc_sal = round(hrs * rate, 2)
                    s.working_hours = hrs
                    s.hourly_rate = rate
                    if s.status not in ["Disbursed", "Fully Paid"]:
                        s.base_salary = calc_sal
                        s.allowances = 0.0
                        s.net_payable = max(0.0, calc_sal - float(s.recovery or s.deductions or 0.0))
                        s.amount_pending = max(0.0, s.net_payable - float(s.amount_paid or 0.0))
                    await s.save()
                    break
        except Exception:
            pass

    formatted = [await _format_salary(s) for s in salaries]
    formatted.sort(key=lambda x: _month_sort_key(x.get("month", "")), reverse=True)
    return formatted

async def update_salary(
    id: str,
    base_salary: float,
    allowances: float,
    deductions: float,
    net_payable: float,
    recovery: float = None,
    yearly_salary: float = None,
    account_type: str = None,
    payment_mode: str = None,
    working_hours: float = None,
    hourly_rate: float = None,
    firm_code: str = None,
    firm_name: str = None,
    branch: str = None,
    standard: str = None,
    batch: str = None,
    remarks: str = None
) -> dict:
    try:
        from app.core.firms import resolve_firm, normalize_branch_canonical
        s = await SalaryPayment.get(ObjectId(id))
        if not s:
            raise HTTPException(status_code=404, detail="Salary not found")
        s.base_salary = base_salary
        s.allowances = allowances
        s.deductions = deductions
        s.net_payable = net_payable
        if recovery is not None:
            s.recovery = float(recovery)
        else:
            s.recovery = float(deductions or 0.0)
        if yearly_salary is not None:
            s.yearly_salary = float(yearly_salary)
        else:
            s.yearly_salary = round(float(net_payable or base_salary or 0.0) * 12.0, 2)
        if firm_code or firm_name:
            f_info = resolve_firm(firm_code=firm_code, firm_name=firm_name, branch=branch, standard=standard, account_type=account_type, allow_fallback=False)
            if f_info:
                s.firm_code = f_info["firm_code"]
                s.firm_name = f_info["display_name"]
                s.branch = normalize_branch_canonical(branch) or f_info["branch"]
                s.account_type = f_info["firm_name"]
        if branch and not (firm_code or firm_name):
            s.branch = normalize_branch_canonical(branch) or branch
        if standard is not None:
            s.standard = standard
        if batch is not None:
            s.batch = batch
        if remarks is not None:
            s.remarks = remarks
        if account_type and not (firm_code or firm_name):
            s.account_type = account_type
        if payment_mode:
            s.payment_mode = payment_mode
        if working_hours is not None:
            s.working_hours = float(working_hours)
        if hourly_rate is not None:
            s.hourly_rate = float(hourly_rate)
        current_paid = float(getattr(s, 'amount_paid', 0.0) or 0.0)
        if s.status in ["Disbursed", "Fully Paid"]:
            s.amount_paid = net_payable
            s.amount_pending = 0.0
        else:
            s.amount_pending = max(0.0, net_payable - current_paid)
            if s.amount_pending == 0.0 and current_paid > 0:
                s.status = "Disbursed"
        await s.save()
        return await _format_salary(s)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=404, detail="Salary not found")

async def disburse_salary(
    id: str,
    amount: float = None,
    payment_mode: str = "Online",
    account_type: str = None,
    firm_code: str = None,
    firm_name: str = None,
    branch: str = None,
    standard: str = None,
    batch: str = None,
    payment_date: datetime = None,
    transaction_ref: str = None,
    remarks: str = "",
    cash_paid_by: str = None,
    cash_received_by: str = None,
    current_user: User = None,
) -> dict:
    try:
        from app.core.firms import resolve_firm, normalize_branch_canonical, normalize_payment_category
        s = await SalaryPayment.get(ObjectId(id))
        if not s:
            raise HTTPException(status_code=404, detail="Salary not found")

        # Validate paying firm (allow lookup from firm_code, firm_name+branch, or existing firm on record)
        eff_firm_code = firm_code or getattr(s, "firm_code", None)
        eff_firm_name = firm_name or getattr(s, "firm_name", None)
        eff_branch = branch or getattr(s, "branch", None)
        firm_info = resolve_firm(
            firm_code=eff_firm_code,
            firm_name=eff_firm_name,
            branch=eff_branch,
            standard=standard or getattr(s, "standard", None),
            account_type=account_type or getattr(s, "account_type", None),
            allow_fallback=not bool(firm_code),
        )
        if firm_code and not resolve_firm(firm_code=firm_code, allow_fallback=False):
            raise HTTPException(status_code=400, detail=f"Invalid paying firm selected: {firm_code}")

        current_paid = getattr(s, 'amount_paid', 0.0) or 0.0

        if amount is not None:
            if float(amount) <= 0:
                raise HTTPException(status_code=400, detail="Disbursement amount must be greater than zero.")
            s.amount_paid = current_paid + float(amount)
            payment_amount = float(amount)
        else:
            s.amount_paid = s.net_payable
            payment_amount = s.net_payable - current_paid

        if payment_amount <= 0:
            raise HTTPException(status_code=400, detail="No pending payable balance remains for this salary record.")

        s.amount_pending = s.net_payable - s.amount_paid

        if s.amount_pending <= 0:
            if s.amount_paid > s.net_payable:
                s.net_payable = s.amount_paid
                s.base_salary = max(getattr(s, 'base_salary', 0.0), s.amount_paid)
            s.amount_pending = 0.0
            s.status = "Disbursed"
        else:
            s.status = "Partially Paid"

        mode_cat = normalize_payment_category(payment_mode)
        mode_clean = "Cash" if mode_cat == "Cash" else "Online"
        s.payment_mode = mode_clean
        paid_by_clean = (cash_paid_by or "").strip() if mode_clean == "Cash" else None
        received_by_clean = (cash_received_by or "").strip() if mode_clean == "Cash" else None
        if mode_clean == "Cash":
            if paid_by_clean:
                s.cash_paid_by = paid_by_clean
            if received_by_clean:
                s.cash_received_by = received_by_clean

        resolved_branch = (
            (firm_info["branch"] if firm_info else None)
            or normalize_branch_canonical(branch)
            or getattr(s, "branch", None)
            or "Tarabai Park"
        )
        resolved_std = standard or getattr(s, "standard", None) or ""
        resolved_batch = batch or getattr(s, "batch", None) or ""

        if firm_info:
            s.firm_code = firm_info["firm_code"]
            s.firm_name = firm_info["display_name"]
            s.account_type = firm_info["firm_name"]
        elif account_type:
            s.account_type = account_type
        s.branch = resolved_branch
        if resolved_std:
            s.standard = resolved_std
        if resolved_batch:
            s.batch = resolved_batch
        if remarks:
            s.remarks = remarks

        pay_dt = payment_date or datetime.utcnow()
        s.disbursed_date = pay_dt

        raw_ref = (transaction_ref or "").strip()
        if raw_ref and raw_ref.upper() not in ["N/A", "--", "CASH", "ONLINE"]:
            # Duplicate transaction reference prevention across all salary installments
            all_sal = await SalaryPayment.find_all().to_list()
            for other in all_sal:
                for inst in (getattr(other, "installments", None) or []):
                    if str(getattr(inst, "transaction_ref", "") or "").strip().lower() == raw_ref.lower():
                        raise HTTPException(
                            status_code=400,
                            detail=f"Duplicate salary transaction reference detected: '{raw_ref}' was already recorded."
                        )
            txn_ref = raw_ref
        else:
            prefix = "CASH" if mode_clean == "Cash" else "ONL"
            txn_ref = f"{prefix}-{random.randint(1000000, 9999999)}"

        if s.transaction_ref == "--" or not s.transaction_ref:
            s.transaction_ref = txn_ref

        if not hasattr(s, 'installments') or s.installments is None:
            s.installments = []

        s.installments.append(Installment(
            amount=payment_amount,
            date=pay_dt,
            transaction_ref=txn_ref,
            payment_mode=mode_clean,
            cash_paid_by=paid_by_clean,
            cash_received_by=received_by_clean,
            firm_code=firm_info["firm_code"] if firm_info else getattr(s, "firm_code", None),
            firm_name=firm_info["display_name"] if firm_info else getattr(s, "firm_name", None),
            branch=resolved_branch,
            standard=resolved_std,
            batch=resolved_batch,
            remarks=remarks or "",
        ))
        await s.save()

        # Automatic Salary Disbursement Notification dispatched directly to Super Admin
        try:
            from app.models.notices import Notice

            t_obj = None
            teacher_name = "Teacher"
            teacher_branch = resolved_branch or "Academy"
            if isinstance(s.teacher, Teacher):
                t_obj = s.teacher
            elif getattr(s, "teacher", None):
                try:
                    t_ref_id = getattr(getattr(s.teacher, "ref", None), "id", None) or getattr(s.teacher, "id", None)
                    t_obj = await Teacher.get(t_ref_id) if t_ref_id else await s.teacher.fetch()
                except Exception:
                    t_obj = None
            if t_obj:
                teacher_branch = resolved_branch or getattr(t_obj, 'branch', 'Academy') or 'Academy'
                u_obj = None
                if isinstance(getattr(t_obj, 'user', None), User):
                    u_obj = t_obj.user
                elif getattr(t_obj, 'user', None):
                    try:
                        u_ref_id = getattr(getattr(t_obj.user, "ref", None), "id", None) or getattr(t_obj.user, "id", None)
                        u_obj = await User.get(u_ref_id) if u_ref_id else await t_obj.user.fetch()
                    except Exception:
                        u_obj = None
                if u_obj:
                    teacher_name = getattr(u_obj, 'full_name', None) or getattr(u_obj, 'name', 'Teacher')
                if teacher_name == "Teacher":
                    teacher_name = getattr(t_obj, 'employee_id', None) or 'Faculty'

            teacher_subj = (getattr(t_obj, 'subject', None) or getattr(t_obj, 'department', '')) if t_obj else ''
            if not teacher_subj and t_obj and getattr(t_obj, 'subjects', None):
                teacher_subj = ", ".join(t_obj.subjects)
            if not teacher_subj:
                teacher_subj = "General"
            teacher_batch = resolved_batch or (getattr(t_obj, 'batch', None) or getattr(t_obj, 'assigned_batch', '') or teacher_subj if t_obj else '')

            hrs_val = float(getattr(s, 'working_hours', 0.0) or 0.0)
            firm_label = getattr(s, 'firm_name', None) or getattr(s, 'account_type', 'Academy') or 'Academy'
            net_val = float(getattr(s, 'net_payable', 0.0) or 0.0)
            pending_val = float(getattr(s, 'amount_pending', 0.0) or 0.0)
            total_paid_val = float(getattr(s, 'amount_paid', 0.0) or 0.0)
            inst_num = len(s.installments or [])
            status_val = "Fully Paid" if s.status in ["Disbursed", "Fully Paid"] or pending_val <= 0 else s.status
            disbursed_by_name = (
                getattr(current_user, "full_name", None)
                or getattr(current_user, "name", None)
                or paid_by_clean
                or "Academy Admin"
            )

            super_user = (
                await User.find_one(User.role == "super_admin")
                or await User.find_one(User.role == "SUPER_ADMIN")
                or await User.find_one(User.role == "superadmin")
                or await User.find_one(User.role == "admin")
                or await User.find_one(User.role == "ADMIN")
            )
            cash_line = ""
            if mode_clean == "Cash" and (paid_by_clean or received_by_clean):
                cash_line = f"• Cash Handover: Paid by {paid_by_clean or disbursed_by_name} → Received by {received_by_clean or teacher_name}\n"

            notice = Notice(
                title=f"💸 Salary Installment #{inst_num} Paid: {teacher_name} (₹{payment_amount:,.2f}) • {s.month_name}",
                content=(
                    f"Faculty salary installment disbursement summary:\n"
                    f"• Salary Month: {s.month_name}\n"
                    f"• Faculty: {teacher_name}\n"
                    f"• Subject Domain: {teacher_subj}\n"
                    f"• Paying Firm: {firm_label}\n"
                    f"• Payment Mode: {mode_clean} (Installment #{inst_num})\n"
                    f"{cash_line}"
                    f"• Working Hours: {hrs_val} hrs (Monthly Logged)\n"
                    f"• Installment Disbursed: ₹{payment_amount:,.2f}\n"
                    f"• Net Payable: ₹{net_val:,.2f} (Total Disbursed: ₹{total_paid_val:,.2f})\n"
                    f"• Pending Balance: ₹{pending_val:,.2f}\n"
                    f"• Payment Status: {status_val}\n"
                    f"• Transaction Ref: {txn_ref}\n"
                    f"• Disbursed By: {disbursed_by_name}\n"
                    f"• Branch: {teacher_branch}"
                ),
                target_audiences=["SUPER_ADMIN", "ADMIN"],
                category="Salary & Accounts",
                priority="High",
                branch=teacher_branch,
                batch=teacher_batch,
                created_by=current_user or super_user,
                created_at=datetime.utcnow(),
            )
            await notice.insert()
            print(f"[Salary Notification] Successfully notified Super Admin of ₹{payment_amount} installment #{inst_num} for {teacher_name} ({teacher_branch})")
        except Exception as notify_err:
            print("Salary disbursement notice dispatch warning:", notify_err)

        return await _format_salary(s)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=404, detail="Salary not found")


async def create_firm_teacher_salary_payment(req, current_user: User = None) -> dict:
    """
    Create a dedicated firm-wise teacher salary disbursement record.
    Supports paying the same teacher separately from multiple firms without overwriting
    existing firm transactions, and enforces duplicate protection.
    """
    from app.core.firms import resolve_firm, normalize_branch_canonical, normalize_payment_category
    firm_info = resolve_firm(firm_code=req.firmCode, branch=req.branch, standard=req.standard, allow_fallback=False)
    if not firm_info:
        raise HTTPException(
            status_code=400,
            detail="Firm selection is mandatory. Please select one of the four Academy firms."
        )

    if not ObjectId.is_valid(req.teacherId):
        raise HTTPException(status_code=404, detail="Teacher not found")
    teacher_obj = await Teacher.get(ObjectId(req.teacherId))
    if not teacher_obj:
        raise HTTPException(status_code=404, detail="Teacher not found")

    amount = float(req.salaryAmount or 0.0)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Salary amount must be greater than zero.")

    mode_cat = normalize_payment_category(req.paymentMode)
    mode_clean = "Cash" if mode_cat == "Cash" else "Online"
    paid_by_clean = (getattr(req, "cashPaidBy", None) or "").strip() if mode_clean == "Cash" else None
    received_by_clean = (getattr(req, "cashReceivedBy", None) or "").strip() if mode_clean == "Cash" else None
    raw_ref = (req.transactionRef or "").strip()

    if mode_clean == "Online":
        if not raw_ref or raw_ref.upper() in ["--", "N/A", "ONLINE", "CASH"]:
            raise HTTPException(
                status_code=400,
                detail="Transaction ID / Reference Number is required for Online teacher salary disbursements."
            )
        # Prevent duplicate transaction reference across salary records
        all_sal = await SalaryPayment.find_all().to_list()
        for existing_s in all_sal:
            if str(getattr(existing_s, "transaction_ref", "") or "").strip().lower() == raw_ref.lower():
                raise HTTPException(
                    status_code=400,
                    detail=f"Duplicate transaction reference detected: '{raw_ref}' already exists."
                )
            for inst in (getattr(existing_s, "installments", None) or []):
                if str(getattr(inst, "transaction_ref", "") or "").strip().lower() == raw_ref.lower():
                    raise HTTPException(
                        status_code=400,
                        detail=f"Duplicate transaction reference detected: '{raw_ref}' already exists."
                    )
        txn_ref = raw_ref
    else:
        txn_ref = raw_ref if (raw_ref and raw_ref != "--") else f"CASH-{random.randint(1000000, 9999999)}"

    pay_dt = req.paymentDate or datetime.utcnow()
    month_label = (req.salaryMonth or pay_dt.strftime("%B %Y")).strip()
    branch_val = normalize_branch_canonical(req.branch) or firm_info["branch"]
    emp_id = getattr(teacher_obj, "employee_id", "") or ""
    std_val = (req.standard or "").strip()
    batch_val = (req.batch or "").strip()

    # Check duplicate same teacher + firm + month + date + amount
    same_firm_recs = await SalaryPayment.find(
        SalaryPayment.teacher.id == teacher_obj.id,
        SalaryPayment.month_name == month_label,
        SalaryPayment.firm_code == firm_info["firm_code"],
    ).to_list()
    for ex in same_firm_recs:
        for inst in (getattr(ex, "installments", None) or []):
            inst_dt_str = inst.date.strftime("%Y-%m-%d") if inst.date else ""
            if inst_dt_str == pay_dt.strftime("%Y-%m-%d") and abs(float(inst.amount or 0) - amount) < 0.01:
                raise HTTPException(
                    status_code=400,
                    detail=f"Duplicate teacher salary disbursement blocked: ₹{amount:,.0f} on {inst_dt_str} for {month_label} under {firm_info['display_name']} already exists."
                )

    new_sal = SalaryPayment(
        teacher=teacher_obj,
        employee_id=emp_id,
        month_name=month_label,
        base_salary=amount,
        allowances=0.0,
        deductions=0.0,
        recovery=0.0,
        yearly_salary=round(amount * 12.0, 2),
        account_type=firm_info["firm_name"],
        firm_code=firm_info["firm_code"],
        firm_name=firm_info["display_name"],
        branch=branch_val,
        standard=std_val,
        batch=batch_val,
        payment_mode=mode_clean,
        cash_paid_by=paid_by_clean,
        cash_received_by=received_by_clean,
        net_payable=amount,
        amount_paid=amount,
        amount_pending=0.0,
        working_hours=0.0,
        hourly_rate=float(getattr(teacher_obj, "hourly_rate", 500.0) or 500.0),
        status="Disbursed",
        transaction_ref=txn_ref,
        remarks=(req.remarks or "").strip() or f"Firm-wise {mode_clean} salary paid via {firm_info['display_name']}",
        disbursed_date=pay_dt,
        installments=[
            Installment(
                amount=amount,
                date=pay_dt,
                transaction_ref=txn_ref,
                payment_mode=mode_clean,
                cash_paid_by=paid_by_clean,
                cash_received_by=received_by_clean,
                firm_code=firm_info["firm_code"],
                firm_name=firm_info["display_name"],
                branch=branch_val,
                standard=std_val,
                batch=batch_val,
                remarks=(req.remarks or "").strip(),
            )
        ],
    )
    await new_sal.insert()

    # Notify Super Admin when a firm-wise teacher salary payment is recorded
    try:
        from app.models.notices import Notice
        teacher_name = "Faculty"
        teacher_subj = ", ".join(getattr(teacher_obj, "subjects", []) or []) or "General"
        if getattr(teacher_obj, "user", None):
            u_obj = teacher_obj.user if isinstance(teacher_obj.user, User) else await User.get(teacher_obj.user.ref.id)
            if u_obj and getattr(u_obj, "full_name", None):
                teacher_name = u_obj.full_name
        super_user = (
            await User.find_one(User.role == "super_admin")
            or await User.find_one(User.role == "SUPER_ADMIN")
            or await User.find_one(User.role == "superadmin")
            or await User.find_one(User.role == "admin")
            or await User.find_one(User.role == "ADMIN")
        )
        disbursed_by_name = (
            getattr(current_user, "full_name", None)
            or getattr(current_user, "name", None)
            or paid_by_clean
            or "Academy Admin"
        )
        cash_line = ""
        if mode_clean == "Cash" and (paid_by_clean or received_by_clean):
            cash_line = f"• Cash Handover: Paid by {paid_by_clean or disbursed_by_name} → Received by {received_by_clean or teacher_name}\n"
        notice = Notice(
            title=f"💸 Salary Disbursed: {teacher_name} (₹{amount:,.2f}) • {month_label}",
            content=(
                f"Firm-wise teacher salary disbursement summary:\n"
                f"• Salary Month: {month_label}\n"
                f"• Faculty: {teacher_name} ({emp_id or 'N/A'})\n"
                f"• Subject Domain: {teacher_subj}\n"
                f"• Paying Firm: {firm_info['display_name']}\n"
                f"• Payment Mode: {mode_clean}\n"
                f"{cash_line}"
                f"• Disbursed Amount: ₹{amount:,.2f}\n"
                f"• Batch: {batch_val or '--'}\n"
                f"• Transaction Ref: {txn_ref}\n"
                f"• Disbursed By: {disbursed_by_name}\n"
                f"• Branch: {branch_val}"
            ),
            target_audiences=["SUPER_ADMIN", "ADMIN"],
            category="Salary & Accounts",
            priority="High",
            branch=branch_val,
            batch=batch_val or "All Batches",
            created_by=current_user or super_user,
            created_at=datetime.utcnow(),
        )
        await notice.insert()
    except Exception as notify_err:
        print("Firm teacher salary notice dispatch warning:", notify_err)

    return await _format_salary(new_sal)

from app.models.attendance import Attendance
from datetime import timedelta

async def generate_monthly_salaries(month_name: str):
    await ensure_current_month_salaries(month_name)
    from app.services.attendance_service import get_teachers_monthly_hours_summary
    summary = await get_teachers_monthly_hours_summary(month_name)
    teachers = await Teacher.find_all().to_list()
    teacher_by_id = {str(t.id): t for t in teachers}

    month_label = summary.get("month_label") or month_name

    for f in summary.get("faculty_records", []):
        tid = f.get("teacher_id")
        t = teacher_by_id.get(tid)
        if not t:
            continue
        working_hours = float(f.get("total_hours", 0.0) or 0.0)
        rate = float(f.get("hourly_rate", 500.0) or getattr(t, "hourly_rate", 500.0) or 500.0)
        if rate <= 1.0:
            rate = 500.0
        base = round(working_hours * rate, 2)

        existing = await SalaryPayment.find_one(SalaryPayment.teacher.id == t.id, SalaryPayment.month_name == month_label)
        
        if not existing:
            new_s = SalaryPayment(
                teacher=t,
                month_name=month_label,
                base_salary=base,
                allowances=0.0,
                deductions=0.0,
                net_payable=base,
                amount_paid=0.0,
                amount_pending=base,
                working_hours=working_hours,
                hourly_rate=rate,
                status="Processing",
                transaction_ref="--"
            )
            await new_s.insert()
        elif existing.status in ["Processing", "Partially Paid"]:
            existing.base_salary = base
            existing.allowances = 0.0
            existing.hourly_rate = rate
            existing.net_payable = max(0.0, base - (existing.recovery or existing.deductions or 0.0))
            existing.amount_pending = max(0.0, existing.net_payable - (getattr(existing, 'amount_paid', 0.0) or 0.0))
            existing.working_hours = working_hours
            await existing.save()
