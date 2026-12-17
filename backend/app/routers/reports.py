from fastapi import APIRouter, Depends, HTTPException, status, Query, Response
from fastapi.responses import StreamingResponse
from typing import Optional
import io
from app.services.report_service import generate_dashboard_report, generate_excel_export
from app.services.financial_report_service import generate_financial_report_data, build_financial_excel_bytes
from app.core.firms import FIRMS
from app.services.auth_service import get_current_user
from app.routers.auth import oauth2_scheme
from app.models.user import User

router = APIRouter(prefix="/reports", tags=["Reports"])

def check_report_access(user: User):
    role_norm = (user.role or "").lower().replace("-", "_")
    if role_norm not in ["super_admin", "admin", "accounts_admin"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access Denied: The official Academy Report is accessible only to Super Admin, Admin, and Branch-level authorized users."
        )

@router.get("/firms")
async def list_firms_metadata(token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    check_report_access(current_user)
    return {"firms": FIRMS}

@router.get("/financial")
async def get_firm_financial_reports(
    report_period: str = Query("monthly", description="monthly or yearly"),
    month: Optional[str] = Query(None, description="Month number 1-12 or month name"),
    year: Optional[int] = Query(None, description="Year e.g. 2026"),
    year_mode: str = Query("calendar", description="calendar or financial"),
    financial_year: Optional[str] = Query(None, description="e.g. 2026-27"),
    branch: Optional[str] = Query(None, description="All, Mangalvar Peth, or Tarabai Park"),
    firm_code: Optional[str] = Query(None, description="ALL or specific firm code"),
    standard: Optional[str] = Query(None, description="All, 11th, or 12th"),
    batch: Optional[str] = Query(None, description="All, PCM, PCB, or PCMB"),
    payment_mode: Optional[str] = Query(None, description="All, Cash, or Online"),
    report_type: str = Query("consolidated", description="consolidated, firm_wise, teacher_salary, staff_salary, student_fees"),
    token: str = Depends(oauth2_scheme),
):
    current_user = await get_current_user(token)
    check_report_access(current_user)
    return await generate_financial_report_data(
        current_user=current_user,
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
    )

@router.get("/financial/export")
async def export_firm_financial_excel(
    report_period: str = Query("monthly", description="monthly or yearly"),
    month: Optional[str] = Query(None, description="Month number 1-12 or month name"),
    year: Optional[int] = Query(None, description="Year e.g. 2026"),
    year_mode: str = Query("calendar", description="calendar or financial"),
    financial_year: Optional[str] = Query(None, description="e.g. 2026-27"),
    branch: Optional[str] = Query(None, description="All, Mangalvar Peth, or Tarabai Park"),
    firm_code: Optional[str] = Query(None, description="ALL or specific firm code"),
    standard: Optional[str] = Query(None, description="All, 11th, or 12th"),
    batch: Optional[str] = Query(None, description="All, PCM, PCB, or PCMB"),
    payment_mode: Optional[str] = Query(None, description="All, Cash, or Online"),
    report_type: str = Query("consolidated", description="consolidated, firm_wise, teacher_salary, staff_salary, student_fees"),
    token: str = Depends(oauth2_scheme),
):
    current_user = await get_current_user(token)
    check_report_access(current_user)
    data = await generate_financial_report_data(
        current_user=current_user,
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
    )
    excel_bytes = build_financial_excel_bytes(data)
    safe_period_type = str(data.get("period_type") or report_period or "monthly").title()
    safe_period = str(data["period_label"]).replace(" ", "_")
    safe_type = str(report_type).replace(" ", "_").title()

    parts = []
    if firm_code and str(firm_code).upper() != "ALL" and len(data.get("firms_meta") or []) == 1:
        f_disp = str(data["firms_meta"][0]["display_name"]).replace("(", "").replace(")", "").replace(" ", "_")
        parts.append(f_disp)
    else:
        parts.append("Shubham")
        if branch and str(branch).upper() not in ["ALL", "BOTH"]:
            parts.append(str(branch).replace(" ", "_"))
    parts.append(safe_type)
    if standard and str(standard).upper() != "ALL":
        parts.append(str(standard).replace(" ", "_"))
    if batch and str(batch).upper() != "ALL":
        parts.append(str(batch).replace(" ", "_"))
    if payment_mode and str(payment_mode).upper() != "ALL":
        parts.append(str(payment_mode).replace(" ", "_"))
    parts.append(safe_period_type)
    parts.append(safe_period)

    filename = "_".join(parts) + ".xlsx"
    return StreamingResponse(
        io.BytesIO(excel_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )

@router.get("")
async def get_reports(
    branch: Optional[str] = Query(None, description="Optional branch filter for Super Admin"),
    token: str = Depends(oauth2_scheme)
):
    current_user = await get_current_user(token)
    check_report_access(current_user)
    return await generate_dashboard_report(current_user, branch_filter=branch)

@router.get("/export/excel")
async def export_excel_report(
    module: str = Query("students", description="Module to export: students, fees, salary"),
    branch: Optional[str] = Query(None, description="Branch scope for export"),
    token: str = Depends(oauth2_scheme)
):
    current_user = await get_current_user(token)
    check_report_access(current_user)
    
    excel_bytes = await generate_excel_export(module=module, current_user=current_user, branch_filter=branch)
    
    filename = f"Shubham_Classes_Kolhapur_{module.capitalize()}_Report.xlsx"
    return StreamingResponse(
        io.BytesIO(excel_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )
