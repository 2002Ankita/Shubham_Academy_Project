from fastapi import APIRouter, Depends, HTTPException
from typing import List, Union, Optional
from app.schemas.student import StudentCreate, StudentAdminCreate, StudentResponse
from app.services.student_service import create_student, get_students, get_student_by_id, update_student, delete_student
from app.services.auth_service import get_current_user
from app.routers.auth import oauth2_scheme

router = APIRouter(prefix="/students", tags=["Students"])

@router.post("", response_model=StudentResponse)
async def add_student(
    student_in: StudentAdminCreate, 
    token: str = Depends(oauth2_scheme)
):
    current_user = await get_current_user(token)
    user_role = getattr(current_user, "role", "").upper().replace("-", "_")
    if user_role not in ["ADMIN", "SUPER_ADMIN"]:
        raise HTTPException(status_code=403, detail="Only Admins can register new students")
    return await create_student(student_in, current_user)

@router.get("/next-roll-number")
async def get_next_roll_number_endpoint(
    branch: Optional[str] = None,
    academic_batch: Optional[str] = None,
    standard: Optional[str] = None,
    token: str = Depends(oauth2_scheme)
):
    await get_current_user(token)
    from app.services.student_service import get_next_roll_number
    next_roll = await get_next_roll_number(branch=branch, academic_batch=academic_batch, standard=standard)
    return {"next_roll_number": next_roll}

@router.get("/discounts/approvals")
async def list_discount_approvals(status: Optional[str] = None, branch: Optional[str] = None, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    user_role = getattr(current_user, "role", "").upper().replace("-", "_")
    if user_role not in ["ADMIN", "SUPER_ADMIN"]:
        raise HTTPException(status_code=403, detail="Access denied: Discount approvals are restricted to Admin and Super Admin.")
    user_branch = getattr(current_user, "branch", None)
    if user_role == "ADMIN" and user_branch:
        branch = user_branch
    from app.services.student_service import get_discount_approvals
    return await get_discount_approvals(status=status, branch=branch)

@router.get("", response_model=List[StudentResponse])
async def list_students(
    branch: Optional[str] = None,
    standard: Optional[str] = None,
    academic_batch: Optional[str] = None,
    batch: Optional[str] = None,
    session: Optional[str] = None,
    search: Optional[str] = None,
    token: str = Depends(oauth2_scheme)
):
    current_user = await get_current_user(token)
    user_role = getattr(current_user, "role", "").upper().replace("-", "_")
    if user_role not in ["ADMIN", "SUPER_ADMIN", "TEACHER"]:
        raise HTTPException(status_code=403, detail="Access denied: Students directory is restricted to staff.")
    user_branch = getattr(current_user, "branch", None)
    if user_role == "ADMIN" and user_branch:
        branch = user_branch
    return await get_students(
        branch=branch,
        standard=standard,
        academic_batch=academic_batch,
        batch=batch,
        session=session,
        search=search
    )

@router.get("/{id}", response_model=StudentResponse)
async def get_student_endpoint(id: str, token: str = Depends(oauth2_scheme)):
    await get_current_user(token)
    student = await get_student_by_id(id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    return student

@router.put("/{id}", response_model=StudentResponse)
async def update_student_endpoint(id: str, student_in: dict, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    return await update_student(id, student_in, current_user=current_user)

@router.delete("/{id}")
async def delete_student_endpoint(id: str, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    user_role = getattr(current_user, "role", "").upper()
    if user_role not in ["ADMIN", "SUPER_ADMIN"]:
        raise HTTPException(status_code=403, detail="Only Admins can delete students")
    await delete_student(id)
    return {"message": "Student deleted successfully"}

@router.post("/{id}/convert-to-two-year", response_model=StudentResponse)
async def convert_to_two_year_endpoint(id: str, payload: dict, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    from app.services.student_service import convert_student_to_two_year
    return await convert_student_to_two_year(id, payload, current_user)

@router.post("/{id}/offer-discount", response_model=StudentResponse)
async def offer_discount_endpoint(id: str, payload: dict, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    from app.services.student_service import offer_student_discount
    return await offer_student_discount(id, payload, current_user)

@router.post("/{id}/approve-discount", response_model=StudentResponse)
async def approve_discount_endpoint(id: str, payload: dict = None, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    from app.services.student_service import approve_student_discount
    return await approve_student_discount(id, current_user, payload)

@router.post("/{id}/reject-discount", response_model=StudentResponse)
async def reject_discount_endpoint(id: str, payload: dict = None, token: str = Depends(oauth2_scheme)):
    current_user = await get_current_user(token)
    reason = (payload or {}).get("reason", "Rejected by Superadmin")
    from app.services.student_service import reject_student_discount
    return await reject_student_discount(id, reason, current_user)


@router.get("/admission-confirmation/{token_or_id}")
async def get_admission_confirmation_endpoint(token_or_id: str):
    """Public endpoint for parents to view full inquiry/admission details and Terms & Conditions."""
    from app.services.student_service import get_admission_confirmation_details
    return await get_admission_confirmation_details(token_or_id)


@router.post("/admission-confirmation/{token_or_id}/accept")
async def accept_admission_confirmation_endpoint(token_or_id: str, payload: dict = None):
    """Public endpoint for parents to accept Terms & Conditions and confirm admission."""
    body = payload or {}
    from app.services.student_service import accept_admission_confirmation
    return await accept_admission_confirmation(
        token_or_id=token_or_id,
        terms_accepted=bool(body.get("terms_accepted", False)),
        accepted_by=body.get("accepted_by") or "Parent",
        remarks=body.get("remarks"),
    )
