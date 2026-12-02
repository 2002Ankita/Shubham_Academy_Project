from fastapi import APIRouter, Depends, HTTPException, Query
from typing import List, Optional

from app.schemas.staff import (
    StaffMemberCreate,
    StaffMemberUpdate,
    StaffMemberResponse,
    StaffSalaryPaymentCreate,
    StaffSalaryPaymentResponse,
)
from app.services.staff_service import (
    list_staff_members,
    create_staff_member,
    update_staff_member,
    delete_staff_member,
    list_staff_salaries,
    create_staff_salary_payment,
    delete_staff_salary_payment,
)
from app.services.auth_service import get_current_user
from app.routers.auth import oauth2_scheme
from app.models.user import User

router = APIRouter(prefix="/staff", tags=["Non-Teaching Staff & Salaries"])


def _require_admin_or_super(user: User):
    role_norm = (getattr(user, "role", "") or "").lower().replace("-", "_")
    if role_norm not in ["admin", "super_admin", "accounts_admin"]:
        raise HTTPException(status_code=403, detail="Only Admin / Super Admin can manage non-teaching staff payroll.")


@router.get("", response_model=List[StaffMemberResponse])
async def get_staff_directory(
    branch: Optional[str] = Query(None),
    token: str = Depends(oauth2_scheme),
):
    current_user = await get_current_user(token)
    _require_admin_or_super(current_user)
    return await list_staff_members(branch=branch, current_user=current_user)


@router.post("", response_model=StaffMemberResponse)
async def add_staff_member(req: StaffMemberCreate, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    _require_admin_or_super(current_user)
    return await create_staff_member(req)


@router.put("/{staff_id}", response_model=StaffMemberResponse)
async def edit_staff_member(staff_id: str, req: StaffMemberUpdate, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    _require_admin_or_super(current_user)
    return await update_staff_member(staff_id, req)


@router.delete("/{staff_id}")
async def remove_staff_member(staff_id: str, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    _require_admin_or_super(current_user)
    return await delete_staff_member(staff_id)


@router.get("/salaries", response_model=List[StaffSalaryPaymentResponse])
async def get_staff_salaries(
    firm_code: Optional[str] = Query(None),
    branch: Optional[str] = Query(None),
    salary_month: Optional[str] = Query(None),
    payment_mode: Optional[str] = Query(None),
    token: str = Depends(oauth2_scheme),
):
    current_user = await get_current_user(token)
    _require_admin_or_super(current_user)
    return await list_staff_salaries(
        firm_code=firm_code,
        branch=branch,
        salary_month=salary_month,
        payment_mode=payment_mode,
        current_user=current_user,
    )


@router.post("/salaries", response_model=StaffSalaryPaymentResponse)
async def record_staff_salary(req: StaffSalaryPaymentCreate, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    _require_admin_or_super(current_user)
    return await create_staff_salary_payment(req, current_user=current_user)


@router.delete("/salaries/{payment_id}")
async def remove_staff_salary(payment_id: str, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    _require_admin_or_super(current_user)
    return await delete_staff_salary_payment(payment_id)
