from fastapi import APIRouter, Depends, HTTPException
from typing import List
from app.schemas.salary import SalaryPaymentResponse, SalaryUpdateRequest, SalaryDisburseRequest, FirmTeacherSalaryCreate
from app.services.salary_service import (
    get_all_salaries,
    update_salary,
    disburse_salary,
    generate_monthly_salaries,
    get_my_salaries,
    create_firm_teacher_salary_payment,
)
from app.services.auth_service import get_current_user
from app.routers.auth import oauth2_scheme

router = APIRouter(prefix="/salary", tags=["Salary"])

def _require_salary_admin(user):
    role_norm = (getattr(user, "role", "") or "").lower().replace("-", "_")
    if role_norm not in ["super_admin", "admin", "accounts_admin"]:
        raise HTTPException(status_code=403, detail="Access denied: Salary management is restricted to Admin and Super Admin.")

@router.get("", response_model=List[SalaryPaymentResponse])
async def list_salaries(branch: str = None, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    _require_salary_admin(current_user)
    return await get_all_salaries(branch=branch, current_user=current_user)

@router.get("/me", response_model=List[SalaryPaymentResponse])
async def list_my_salaries(token: str = Depends(oauth2_scheme)):
    user = await get_current_user(token)
    return await get_my_salaries(user.id)

@router.post("/firm-payment", response_model=SalaryPaymentResponse)
async def create_firm_salary_endpoint(req: FirmTeacherSalaryCreate, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    _require_salary_admin(current_user)
    return await create_firm_teacher_salary_payment(req, current_user=current_user)

@router.put("/{id}", response_model=SalaryPaymentResponse)
async def update_salary_endpoint(id: str, req: SalaryUpdateRequest, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    _require_salary_admin(current_user)
    return await update_salary(
        id,
        req.baseSalary,
        req.allowances,
        req.deductions,
        req.netPayable,
        recovery=req.recovery,
        yearly_salary=req.yearlySalary,
        account_type=req.accountType,
        payment_mode=req.paymentMode,
        working_hours=req.workingHours,
        hourly_rate=req.hourlyRate,
        firm_code=req.firmCode,
        firm_name=req.firmName,
        branch=req.branch,
        standard=req.standard,
        batch=req.batch,
        remarks=req.remarks
    )

@router.post("/disburse/{id}", response_model=SalaryPaymentResponse)
async def disburse_salary_endpoint(id: str, req: SalaryDisburseRequest = None, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    _require_salary_admin(current_user)
    amount = req.amount if req else None
    payment_mode = req.paymentMode if req and req.paymentMode else "Online"
    account_type = req.accountType if req else None
    return await disburse_salary(
        id,
        amount,
        payment_mode=payment_mode,
        account_type=account_type,
        firm_code=req.firmCode if req else None,
        firm_name=req.firmName if req else None,
        branch=req.branch if req else None,
        standard=req.standard if req else None,
        batch=req.batch if req else None,
        payment_date=req.paymentDate if req else None,
        transaction_ref=req.transactionRef if req else None,
        remarks=req.remarks if req else "",
        cash_paid_by=req.cashPaidBy if req else None,
        cash_received_by=req.cashReceivedBy if req else None,
        current_user=current_user,
    )

@router.post("/generate/{month}")
async def generate_salaries_endpoint(month: str, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    _require_salary_admin(current_user)
    await generate_monthly_salaries(month)
    return {"message": f"Drafts generated for {month}"}
