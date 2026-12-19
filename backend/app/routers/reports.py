from fastapi import APIRouter, Depends, HTTPException, status, Query, Response, Body
from fastapi.responses import StreamingResponse
from typing import Optional, Dict, Any
from datetime import datetime, timedelta
import io
import secrets
import zipfile
from app.services.report_service import generate_dashboard_report, generate_excel_export
from app.services.financial_report_service import (
    generate_financial_report_data,
    build_financial_excel_bytes,
    generate_registered_students_firm_report_data,
    build_registered_students_firm_excel_bytes,
)
from app.core.firms import FIRMS, normalize_branch_canonical
from app.services.auth_service import get_current_user
from app.routers.auth import oauth2_scheme
from app.models.user import User

router = APIRouter(prefix="/reports", tags=["Reports"])

# Short-lived download tickets so browsers initiate genuine native
# Content-Disposition: attachment downloads (no blob: URLs, no JWT in URL).
_DOWNLOAD_TICKETS: Dict[str, Dict[str, Any]] = {}
_TICKET_TTL_SECONDS = 120


def _prune_tickets():
    now = datetime.utcnow()
    expired = [k for k, v in _DOWNLOAD_TICKETS.items() if v["expires_at"] < now]
    for k in expired:
        _DOWNLOAD_TICKETS.pop(k, None)
    while len(_DOWNLOAD_TICKETS) > 60:
        oldest_key = min(_DOWNLOAD_TICKETS.keys(), key=lambda k: _DOWNLOAD_TICKETS[k]["expires_at"])
        _DOWNLOAD_TICKETS.pop(oldest_key, None)


def _store_ticket(content: bytes, media_type: str, filename: str) -> str:
    _prune_tickets()
    ticket = secrets.token_urlsafe(32)
    _DOWNLOAD_TICKETS[ticket] = {
        "content": content,
        "media_type": media_type,
        "filename": filename,
        "expires_at": datetime.utcnow() + timedelta(seconds=_TICKET_TTL_SECONDS),
    }
    return ticket


def _safe_filename_part(val: Any) -> str:
    txt = str(val or "").replace("(", "").replace(")", "").replace(" ", "_")
    return "".join(ch for ch in txt if ch.isalnum() or ch in "_-").strip("_")


def _build_financial_filename(data: Dict[str, Any], report_type: str, branch: Optional[str], firm_code: Optional[str], standard: Optional[str], batch: Optional[str], payment_mode: Optional[str]) -> str:
    safe_period_type = str(data.get("period_type") or "monthly").title()
    safe_period = _safe_filename_part(data.get("period_label") or "Period")
    safe_type = _safe_filename_part(str(report_type).title())
    parts = []
    if firm_code and str(firm_code).upper() != "ALL" and len(data.get("firms_meta") or []) == 1:
        parts.append(_safe_filename_part(data["firms_meta"][0]["display_name"]))
    else:
        parts.append("Shubham")
        if branch and str(branch).upper() not in ["ALL", "BOTH", ""]:
            parts.append(_safe_filename_part(branch))
    parts.append(safe_type)
    if standard and str(standard).upper() != "ALL":
        parts.append(_safe_filename_part(standard))
    if batch and str(batch).upper() != "ALL":
        parts.append(_safe_filename_part(batch))
    if payment_mode and str(payment_mode).upper() != "ALL":
        parts.append(_safe_filename_part(payment_mode))
    parts.append(safe_period_type)
    parts.append(safe_period)
    return "_".join(p for p in parts if p) + ".xlsx"


def _build_students_firm_filename(data: Dict[str, Any], branch: Optional[str], firm_code: Optional[str], standard: Optional[str], batch: Optional[str], session: Optional[str]) -> str:
    parts = []
    if firm_code and str(firm_code).upper() != "ALL" and len(data.get("firms_meta") or []) == 1:
        parts.append(_safe_filename_part(data["firms_meta"][0]["display_name"]))
    else:
        parts.append("Shubham")
        if branch and str(branch).upper() not in ["ALL", "BOTH", ""]:
            parts.append(_safe_filename_part(branch))
    parts.append("Registered_Students")
    if standard and str(standard).upper() != "ALL":
        parts.append(_safe_filename_part(standard))
    if batch and str(batch).upper() != "ALL":
        parts.append(_safe_filename_part(batch))
    if session and str(session).upper() != "ALL":
        parts.append(_safe_filename_part(session))
    return "_".join(p for p in parts if p) + ".xlsx"


def _target_firms_for_user(current_user: User, branch: Optional[str], firm_code: Optional[str]):
    role_norm = (getattr(current_user, "role", "") or "").lower().replace("-", "_")
    allowed_branch = normalize_branch_canonical(getattr(current_user, "branch", None)) if role_norm == "admin" else None
    firms = [
        f for f in FIRMS
        if (not allowed_branch or normalize_branch_canonical(f["branch"]) == allowed_branch)
        and (
            not branch
            or str(branch).upper() in ["ALL", "BOTH", ""]
            or normalize_branch_canonical(f["branch"]) == normalize_branch_canonical(branch)
        )
    ]
    if firm_code and str(firm_code).upper() not in ["ALL", ""]:
        firms = [f for f in firms if f["firm_code"] == str(firm_code).strip().upper()]
    return firms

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
    report_type: str = Query("consolidated", description="consolidated, firm_wise, teacher_salary, staff_salary, student_fees, transaction_history"),
    student_fee_status: Optional[str] = Query(None, description="ALL, Fully Paid, Partially Paid, Unpaid"),
    teacher_salary_status: Optional[str] = Query(None, description="ALL, Fully Paid, Partially Paid, Unpaid"),
    staff_salary_status: Optional[str] = Query(None, description="ALL, Fully Paid, Partially Paid, Unpaid"),
    search: Optional[str] = Query(None, description="Search student name, student ID, receipt number, or employee"),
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
        student_fee_status=student_fee_status,
        teacher_salary_status=teacher_salary_status,
        staff_salary_status=staff_salary_status,
        search=search,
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
    report_type: str = Query("consolidated", description="consolidated, firm_wise, teacher_salary, staff_salary, student_fees, transaction_history"),
    student_fee_status: Optional[str] = Query(None),
    teacher_salary_status: Optional[str] = Query(None),
    staff_salary_status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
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
        student_fee_status=student_fee_status,
        teacher_salary_status=teacher_salary_status,
        staff_salary_status=staff_salary_status,
        search=search,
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

@router.get("/students-by-firm")
async def get_registered_students_by_firm(
    branch: Optional[str] = Query(None, description="All, Mangalvar Peth, or Tarabai Park"),
    firm_code: Optional[str] = Query(None, description="ALL or specific firm code"),
    standard: Optional[str] = Query(None, description="All, 11th, or 12th"),
    batch: Optional[str] = Query(None, description="All, PCM, PCB, or PCMB"),
    session: Optional[str] = Query(None, description="All, Morning, or Afternoon"),
    token: str = Depends(oauth2_scheme),
):
    current_user = await get_current_user(token)
    check_report_access(current_user)
    return await generate_registered_students_firm_report_data(
        current_user=current_user,
        branch=branch,
        firm_code=firm_code,
        standard=standard,
        batch=batch,
        session=session,
    )

@router.get("/students-by-firm/export")
async def export_registered_students_by_firm_excel(
    branch: Optional[str] = Query(None, description="All, Mangalvar Peth, or Tarabai Park"),
    firm_code: Optional[str] = Query(None, description="ALL or specific firm code"),
    standard: Optional[str] = Query(None, description="All, 11th, or 12th"),
    batch: Optional[str] = Query(None, description="All, PCM, PCB, or PCMB"),
    session: Optional[str] = Query(None, description="All, Morning, or Afternoon"),
    token: str = Depends(oauth2_scheme),
):
    current_user = await get_current_user(token)
    check_report_access(current_user)
    data = await generate_registered_students_firm_report_data(
        current_user=current_user,
        branch=branch,
        firm_code=firm_code,
        standard=standard,
        batch=batch,
        session=session,
    )
    excel_bytes = build_registered_students_firm_excel_bytes(data)

    parts = []
    if firm_code and str(firm_code).upper() != "ALL" and len(data.get("firms_meta") or []) == 1:
        f_disp = str(data["firms_meta"][0]["display_name"]).replace("(", "").replace(")", "").replace(" ", "_")
        parts.append(f_disp)
    else:
        parts.append("Shubham")
        if branch and str(branch).upper() not in ["ALL", "BOTH", ""]:
            parts.append(str(branch).replace(" ", "_"))
    parts.append("Registered_Students")
    if standard and str(standard).upper() != "ALL":
        parts.append(str(standard).replace(" ", "_"))
    if batch and str(batch).upper() != "ALL":
        parts.append(str(batch).replace(" ", "_"))
    if session and str(session).upper() != "ALL":
        parts.append(str(session).replace(" ", "_"))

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
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )


@router.post("/export-ticket")
async def create_report_export_ticket(
    payload: Dict[str, Any] = Body(...),
    token: str = Depends(oauth2_scheme),
):
    """
    Create a short-lived native download ticket for Excel (.xlsx) or multi-firm
    ZIP (.zip containing separate .xlsx files per firm) downloads.
    """
    current_user = await get_current_user(token)
    check_report_access(current_user)

    kind = str(payload.get("kind") or "financial").strip().lower()
    p = payload.get("params") or {}
    xlsx_mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    if kind == "financial":
        data = await generate_financial_report_data(
            current_user=current_user,
            report_period=p.get("report_period") or "monthly",
            month=p.get("month"),
            year=int(p["year"]) if p.get("year") else None,
            year_mode=p.get("year_mode") or "calendar",
            financial_year=p.get("financial_year"),
            branch=p.get("branch"),
            firm_code=p.get("firm_code"),
            standard=p.get("standard"),
            batch=p.get("batch"),
            payment_mode=p.get("payment_mode"),
            report_type=p.get("report_type") or "consolidated",
            student_fee_status=p.get("student_fee_status"),
            teacher_salary_status=p.get("teacher_salary_status"),
            staff_salary_status=p.get("staff_salary_status"),
            search=p.get("search"),
        )
        content = build_financial_excel_bytes(data)
        filename = _build_financial_filename(
            data, p.get("report_type") or "consolidated",
            p.get("branch"), p.get("firm_code"), p.get("standard"), p.get("batch"), p.get("payment_mode"),
        )
        media_type = xlsx_mime

    elif kind == "students_by_firm":
        data = await generate_registered_students_firm_report_data(
            current_user=current_user,
            branch=p.get("branch"),
            firm_code=p.get("firm_code"),
            standard=p.get("standard"),
            batch=p.get("batch"),
            session=p.get("session"),
        )
        content = build_registered_students_firm_excel_bytes(data)
        filename = _build_students_firm_filename(
            data, p.get("branch"), p.get("firm_code"), p.get("standard"), p.get("batch"), p.get("session"),
        )
        media_type = xlsx_mime

    elif kind == "students_by_firm_zip":
        firms = _target_firms_for_user(current_user, p.get("branch"), p.get("firm_code"))
        zbuf = io.BytesIO()
        with zipfile.ZipFile(zbuf, "w", zipfile.ZIP_DEFLATED) as zf:
            for f in firms:
                data = await generate_registered_students_firm_report_data(
                    current_user=current_user,
                    branch=f["branch"],
                    firm_code=f["firm_code"],
                    standard=p.get("standard"),
                    batch=p.get("batch"),
                    session=p.get("session"),
                )
                fname = _build_students_firm_filename(data, f["branch"], f["firm_code"], p.get("standard"), p.get("batch"), p.get("session"))
                zf.writestr(fname, build_registered_students_firm_excel_bytes(data))
        content = zbuf.getvalue()
        scope_part = _safe_filename_part(p.get("branch")) if p.get("branch") and str(p.get("branch")).upper() not in ["ALL", "BOTH"] else "All_Branches"
        filename = f"Shubham_Registered_Students_Separate_Firms_{scope_part}.zip"
        media_type = "application/zip"

    elif kind == "financial_zip":
        firms = _target_firms_for_user(current_user, p.get("branch"), p.get("firm_code"))
        zbuf = io.BytesIO()
        rpt_period = p.get("report_period") or "monthly"
        rpt_type = p.get("report_type") or "firm_wise"
        with zipfile.ZipFile(zbuf, "w", zipfile.ZIP_DEFLATED) as zf:
            for f in firms:
                data = await generate_financial_report_data(
                    current_user=current_user,
                    report_period=rpt_period,
                    month=p.get("month"),
                    year=int(p["year"]) if p.get("year") else None,
                    year_mode=p.get("year_mode") or "calendar",
                    financial_year=p.get("financial_year"),
                    branch=f["branch"],
                    firm_code=f["firm_code"],
                    standard=p.get("standard"),
                    batch=p.get("batch"),
                    payment_mode=p.get("payment_mode"),
                    report_type=rpt_type,
                )
                fname = _build_financial_filename(data, rpt_type, f["branch"], f["firm_code"], p.get("standard"), p.get("batch"), p.get("payment_mode"))
                zf.writestr(fname, build_financial_excel_bytes(data))
        content = zbuf.getvalue()
        scope_part = _safe_filename_part(p.get("branch")) if p.get("branch") and str(p.get("branch")).upper() not in ["ALL", "BOTH"] else "All_Branches"
        filename = f"Shubham_Financial_Reports_Separate_Firms_{scope_part}_{rpt_period.title()}.zip"
        media_type = "application/zip"

    else:
        raise HTTPException(status_code=400, detail=f"Unsupported export kind: {kind}")

    ticket = _store_ticket(content, media_type, filename)
    return {
        "ticket": ticket,
        "filename": filename,
        "size_bytes": len(content),
        "media_type": media_type,
        "download_path": f"/reports/download/{ticket}",
    }


@router.api_route("/download/{ticket}", methods=["GET", "HEAD"])
async def download_report_by_ticket(ticket: str):
    _prune_tickets()
    entry = _DOWNLOAD_TICKETS.get(ticket)
    if not entry:
        raise HTTPException(status_code=404, detail="Download link expired or invalid. Please click Download again.")
    headers = {
        "Content-Disposition": f'attachment; filename="{entry["filename"]}"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Length": str(len(entry["content"])),
    }
    return Response(content=entry["content"], media_type=entry["media_type"], headers=headers)
