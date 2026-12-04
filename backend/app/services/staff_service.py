from typing import Optional, List
from datetime import datetime
from bson import ObjectId
from fastapi import HTTPException
import random

from app.models.staff import StaffMember, StaffSalaryPayment
from app.models.user import User
from app.schemas.staff import (
    StaffMemberCreate,
    StaffMemberUpdate,
    StaffSalaryPaymentCreate,
)
from app.core.firms import resolve_firm, normalize_branch_canonical, normalize_payment_category


def _format_staff_member(member: StaffMember) -> dict:
    return {
        "id": str(member.id),
        "staff_name": member.staff_name,
        "employee_id": member.employee_id,
        "designation": member.designation or "Office Staff",
        "branch": member.branch or "Tarabai Park",
        "default_firm_code": member.default_firm_code or "",
        "default_firm_name": member.default_firm_name or "",
        "mobile_number": member.mobile_number or "",
        "monthly_salary": float(member.monthly_salary or 0.0),
        "status": member.status or "Active",
        "joining_date": member.joining_date.strftime("%Y-%m-%d") if member.joining_date else "",
    }


def _format_staff_salary(p: StaffSalaryPayment) -> dict:
    return {
        "id": str(p.id),
        "staff_id": p.staff_id or "",
        "staff_name": p.staff_name,
        "employee_id": p.employee_id,
        "designation": p.designation or "Office Staff",
        "branch": p.branch,
        "firm_code": p.firm_code,
        "firm_name": p.firm_name,
        "salary_month": p.salary_month,
        "salary_amount": float(p.salary_amount or 0.0),
        "payment_date": p.payment_date.strftime("%Y-%m-%d") if p.payment_date else "",
        "payment_mode": p.payment_mode or "Cash",
        "transaction_ref": p.transaction_ref or "--",
        "remarks": p.remarks or "",
        "created_by": p.created_by or "Academy Admin",
    }


async def list_staff_members(branch: Optional[str] = None, current_user: Optional[User] = None) -> List[dict]:
    members = await StaffMember.find_all().sort("-joining_date").to_list()
    role_norm = (getattr(current_user, "role", "") or "").lower().replace("-", "_")
    target_branch = branch
    if role_norm == "admin" and getattr(current_user, "branch", None):
        target_branch = current_user.branch

    if target_branch and str(target_branch).upper() not in ["ALL", "BOTH"]:
        tb_canon = normalize_branch_canonical(target_branch)
        members = [m for m in members if normalize_branch_canonical(m.branch) == tb_canon]

    return [_format_staff_member(m) for m in members]


async def create_staff_member(req: StaffMemberCreate) -> dict:
    emp_id = (req.employee_id or "").strip()
    if not emp_id:
        emp_id = f"STF-{random.randint(1000, 9999)}"
        while await StaffMember.find_one(StaffMember.employee_id == emp_id):
            emp_id = f"STF-{random.randint(1000, 9999)}"
    else:
        existing = await StaffMember.find_one(StaffMember.employee_id == emp_id)
        if existing:
            raise HTTPException(status_code=400, detail=f"Employee ID '{emp_id}' is already registered.")

    firm_info = resolve_firm(firm_code=req.default_firm_code, branch=req.branch, allow_fallback=False) if req.default_firm_code else None
    branch_val = (firm_info["branch"] if firm_info else normalize_branch_canonical(req.branch)) or "Tarabai Park"

    member = StaffMember(
        staff_name=req.staff_name.strip(),
        employee_id=emp_id,
        designation=(req.designation or "Office Staff").strip(),
        branch=branch_val,
        default_firm_code=firm_info["firm_code"] if firm_info else None,
        default_firm_name=firm_info["display_name"] if firm_info else None,
        mobile_number=(req.mobile_number or "").strip() or None,
        monthly_salary=float(req.monthly_salary or 0.0),
        status=req.status or "Active",
    )
    await member.insert()
    return _format_staff_member(member)


async def update_staff_member(staff_id: str, req: StaffMemberUpdate) -> dict:
    if not ObjectId.is_valid(staff_id):
        raise HTTPException(status_code=404, detail="Staff member not found")
    member = await StaffMember.get(ObjectId(staff_id))
    if not member:
        raise HTTPException(status_code=404, detail="Staff member not found")

    if req.staff_name is not None:
        member.staff_name = req.staff_name.strip()
    if req.designation is not None:
        member.designation = req.designation.strip()
    if req.branch is not None:
        member.branch = normalize_branch_canonical(req.branch) or req.branch
    if req.default_firm_code is not None:
        firm_info = resolve_firm(firm_code=req.default_firm_code, allow_fallback=False)
        member.default_firm_code = firm_info["firm_code"] if firm_info else None
        member.default_firm_name = firm_info["display_name"] if firm_info else None
    if req.mobile_number is not None:
        member.mobile_number = req.mobile_number.strip() or None
    if req.monthly_salary is not None:
        member.monthly_salary = float(req.monthly_salary)
    if req.status is not None:
        member.status = req.status
    await member.save()
    return _format_staff_member(member)


async def delete_staff_member(staff_id: str) -> dict:
    if not ObjectId.is_valid(staff_id):
        raise HTTPException(status_code=404, detail="Staff member not found")
    member = await StaffMember.get(ObjectId(staff_id))
    if not member:
        raise HTTPException(status_code=404, detail="Staff member not found")
    await member.delete()
    return {"message": "Staff member deleted"}


async def list_staff_salaries(
    firm_code: Optional[str] = None,
    branch: Optional[str] = None,
    salary_month: Optional[str] = None,
    payment_mode: Optional[str] = None,
    current_user: Optional[User] = None,
) -> List[dict]:
    records = await StaffSalaryPayment.find_all().sort("-payment_date").to_list()
    role_norm = (getattr(current_user, "role", "") or "").lower().replace("-", "_")
    effective_branch = branch
    if role_norm == "admin" and getattr(current_user, "branch", None):
        effective_branch = current_user.branch

    res = []
    for r in records:
        if firm_code and str(firm_code).upper() != "ALL":
            if r.firm_code != str(firm_code).strip().upper():
                continue
        if effective_branch and str(effective_branch).upper() not in ["ALL", "BOTH"]:
            if normalize_branch_canonical(r.branch) != normalize_branch_canonical(effective_branch):
                continue
        if salary_month and str(salary_month).upper() != "ALL":
            if str(r.salary_month or "").strip().lower() != str(salary_month).strip().lower():
                continue
        if payment_mode and str(payment_mode).upper() != "ALL":
            if normalize_payment_category(r.payment_mode).lower() != str(payment_mode).strip().lower():
                continue
        res.append(_format_staff_salary(r))
    return res


async def create_staff_salary_payment(req: StaffSalaryPaymentCreate, current_user: Optional[User] = None) -> dict:
    # Mandatory firm validation
    firm_info = resolve_firm(
        firm_code=req.firm_code,
        firm_name=req.firm_name,
        branch=req.branch,
        allow_fallback=False,
    )
    if not firm_info:
        raise HTTPException(
            status_code=400,
            detail="A valid Firm must be selected for every non-teaching staff salary disbursement.",
        )

    amount = float(req.salary_amount or 0.0)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Salary amount must be greater than zero.")

    staff_obj = None
    if req.staff_id and ObjectId.is_valid(req.staff_id):
        staff_obj = await StaffMember.get(ObjectId(req.staff_id))
    elif req.employee_id:
        staff_obj = await StaffMember.find_one(StaffMember.employee_id == req.employee_id.strip())

    staff_name = (req.staff_name or (staff_obj.staff_name if staff_obj else "")).strip()
    emp_id = (req.employee_id or (staff_obj.employee_id if staff_obj else "")).strip()
    designation = (req.designation or (staff_obj.designation if staff_obj else "Office Staff")).strip()
    if not staff_name:
        raise HTTPException(status_code=400, detail="Staff name is required.")
    if not emp_id:
        emp_id = f"STF-{random.randint(1000, 9999)}"

    mode_cat = normalize_payment_category(req.payment_mode)
    raw_mode = (req.payment_mode or mode_cat).strip()
    txn_ref = (req.transaction_ref or "").strip()

    if mode_cat == "Online":
        if not txn_ref or txn_ref.lower() in ["--", "n/a", "cash", "online"]:
            raise HTTPException(
                status_code=400,
                detail="Transaction Reference Number is required for Online staff salary disbursements.",
            )
    else:
        if not txn_ref or txn_ref == "--":
            txn_ref = f"CASH-STF-{random.randint(100000, 999999)}"

    pay_dt = req.payment_date or datetime.utcnow()
    month_label = (req.salary_month or pay_dt.strftime("%B %Y")).strip()
    branch_val = normalize_branch_canonical(req.branch) or firm_info["branch"]

    # Prevent duplicate salary disbursements
    if mode_cat == "Online":
        dup_ref = await StaffSalaryPayment.find_one(StaffSalaryPayment.transaction_ref == txn_ref)
        if dup_ref:
            raise HTTPException(
                status_code=400,
                detail=f"Duplicate staff salary transaction detected: Reference '{txn_ref}' is already recorded.",
            )

    existing_same = await StaffSalaryPayment.find(
        StaffSalaryPayment.employee_id == emp_id,
        StaffSalaryPayment.firm_code == firm_info["firm_code"],
        StaffSalaryPayment.salary_month == month_label,
    ).to_list()
    for ex in existing_same:
        ex_date_str = ex.payment_date.strftime("%Y-%m-%d") if ex.payment_date else ""
        if ex_date_str == pay_dt.strftime("%Y-%m-%d") and abs(float(ex.salary_amount or 0) - amount) < 0.01:
            raise HTTPException(
                status_code=400,
                detail=f"Duplicate disbursement blocked: {staff_name} ({emp_id}) already has ₹{amount:,.0f} recorded on {ex_date_str} under {firm_info['display_name']}.",
            )

    record = StaffSalaryPayment(
        staff_id=str(staff_obj.id) if staff_obj else (req.staff_id or ""),
        staff_name=staff_name,
        employee_id=emp_id,
        designation=designation,
        branch=branch_val,
        firm_code=firm_info["firm_code"],
        firm_name=firm_info["display_name"],
        salary_month=month_label,
        salary_amount=amount,
        payment_date=pay_dt,
        payment_mode="Online" if mode_cat == "Online" else "Cash",
        transaction_ref=txn_ref,
        remarks=(req.remarks or "").strip() or f"{raw_mode} salary disbursed",
        created_by=(getattr(current_user, "full_name", None) or "Academy Admin") if current_user else "Academy Admin",
    )
    await record.insert()

    # Notify Super Admin when a non-teaching staff salary payment is recorded
    try:
        from app.models.notices import Notice
        super_user = (
            await User.find_one(User.role == "super_admin")
            or await User.find_one(User.role == "SUPER_ADMIN")
            or await User.find_one(User.role == "superadmin")
            or await User.find_one(User.role == "admin")
            or await User.find_one(User.role == "ADMIN")
        )
        if super_user:
            notice = Notice(
                title=f"💸 Staff Salary Paid: {staff_name} (₹{amount:,.2f}) • {month_label}",
                content=(
                    f"Non-teaching staff salary disbursement summary:\n"
                    f"• Salary Month: {month_label}\n"
                    f"• Staff Member: {staff_name} ({emp_id})\n"
                    f"• Designation: {designation}\n"
                    f"• Paying Firm: {firm_info['display_name']}\n"
                    f"• Payment Mode: {'Online' if mode_cat == 'Online' else 'Cash'}\n"
                    f"• Salary Paid: ₹{amount:,.2f}\n"
                    f"• Transaction Ref: {txn_ref}\n"
                    f"• Branch: {branch_val}"
                ),
                target_audiences=["SUPER_ADMIN", "ADMIN"],
                category="Salary & Accounts",
                priority="High",
                branch=branch_val,
                batch="Non-Teaching Staff",
                created_by=super_user,
            )
            await notice.insert()
    except Exception as notify_err:
        print("Staff salary notice dispatch warning:", notify_err)

    return _format_staff_salary(record)


async def delete_staff_salary_payment(payment_id: str) -> dict:
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(status_code=404, detail="Salary payment record not found")
    rec = await StaffSalaryPayment.get(ObjectId(payment_id))
    if not rec:
        raise HTTPException(status_code=404, detail="Salary payment record not found")
    await rec.delete()
    return {"message": "Staff salary payment deleted"}
