from app.models.student import Student
from app.models.user import User
from app.models.fees import FeePayment, FeeStructure, BooksFeePayment
from app.models.admission import Admission, AdmissionRecord
from app.core.security import get_password_hash, verify_password
from bson import ObjectId
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError
import uuid
import re
from typing import Optional, Any, List
from datetime import datetime

from app.models.discount import DiscountApproval
from app.core.firms import resolve_firm
from app.core.branch_config import (
    parse_student_branch_batch,
    validate_branch_batch_selection,
    student_matches_filters,
    BRANCH_TARABAI,
    BRANCH_MANGALWAR,
    BRANCHES,
    ACADEMIC_BATCHES,
    SESSIONS,
    normalize_center_type,
    get_center_types_for_branch,
)

async def get_fee_for_standard_and_stream(branch: Optional[str], standard: Optional[str], academic_batch: Optional[str]) -> float:
    from app.services.fee_service import DEFAULT_CAMPUS_STRUCTURES
    structures = await FeeStructure.find_all().to_list()
    if not structures:
        structures = [FeeStructure(**s) for s in DEFAULT_CAMPUS_STRUCTURES]

    b_target = (branch or "").lower().strip()
    is_mangal = "mangal" in b_target
    std_clean = (standard or "").lower().strip()
    is_12th = "12" in std_clean or "12th" in (academic_batch or "").lower()
    
    stream = ""
    batch_lower = (academic_batch or "").lower().strip()
    if "pcmb" in batch_lower:
        stream = "pcmb"
    elif "pcb" in batch_lower:
        stream = "pcb"
    elif "pcm" in batch_lower:
        stream = "pcm"

    for s in structures:
        s_branch = (s.branch or "").lower()
        s_batch = (s.batch or "").lower()
        s_std = (s.standard or "").lower()
        branch_matches = "mangal" in s_branch if is_mangal else ("tarabai" in s_branch or "mangal" not in s_branch)
        std_matches = ("12" in s_std) if is_12th else ("11" in s_std)
        if branch_matches and std_matches:
            if stream == "pcmb" and "pcmb" in s_batch:
                return float(s.total_fee)
            elif stream == "pcm" and "pcm" in s_batch and "pcmb" not in s_batch:
                return float(s.total_fee)
            elif stream == "pcb" and "pcb" in s_batch and "pcmb" not in s_batch:
                return float(s.total_fee)

    for s in structures:
        s_branch = (s.branch or "").lower()
        s_std = (s.standard or "").lower()
        branch_matches = "mangal" in s_branch if is_mangal else ("tarabai" in s_branch or "mangal" not in s_branch)
        std_matches = ("12" in s_std) if is_12th else ("11" in s_std)
        if branch_matches and std_matches:
            return float(s.total_fee)

    return 65000.0 if is_12th else 55000.0

async def _format_student(student: Student) -> dict:
    user_obj = None
    if isinstance(student.user, User):
        user_obj = student.user
    elif student.user:
        user_obj = await User.get(student.user.ref.id)
        student.user = user_obj

    # Calculate actual paid fees from FeePayment entries or stored field
    payments = await FeePayment.find(FeePayment.student.id == student.id).to_list()
    actual_paid = sum(p.amount_paid for p in payments) if payments else float(getattr(student, "paid_fees", 0.0) or 0.0)
    total_fees = float(getattr(student, "total_fees", 0.0) or 0.0)
    remaining_fees = max(0.0, total_fees - actual_paid)
    initial_fee_receipt_no = (
        (getattr(payments[0], "receipt_number", None) or f"REC-{str(payments[0].id)[-6:].upper()}")
        if payments
        else None
    )
    initial_fee_firm_name = getattr(payments[0], "firm_name", None) if payments else None
    initial_fee_payment_method = getattr(payments[0], "payment_method", None) if payments else None
    initial_fee_cash_paid_by = getattr(payments[0], "cash_paid_by", None) if payments else None
    initial_fee_cash_received_by = getattr(payments[0], "cash_received_by", None) if payments else None

    # Calculate separate Books Fee – Abhishek Traders
    books_payments = await BooksFeePayment.find(BooksFeePayment.student.id == student.id).to_list()
    books_paid = sum(float(p.amount_paid or 0.0) for p in books_payments) if books_payments else float(getattr(student, "books_fee_paid", 0.0) or 0.0)
    books_total = float(getattr(student, "books_fee_total", 0.0) or 0.0)
    if books_total <= 0 and books_paid > 0:
        books_total = books_paid
    books_remaining = max(0.0, books_total - books_paid)
    books_receipt_no = books_payments[-1].receipt_number if books_payments else None

    student_name = getattr(student, "full_name", None) or (user_obj.full_name if user_obj else None) or ""
    student_email = getattr(student, "email", None) or (user_obj.email if user_obj else None) or ""

    if user_obj and student_name and user_obj.full_name != student_name:
        user_obj.full_name = student_name
        try:
            await user_obj.save()
        except Exception:
            pass

    raw_br = getattr(student, "branch", None)
    raw_ba = getattr(student, "batch", None)
    raw_ab = getattr(student, "academic_batch", None)
    raw_se = getattr(student, "session", None)
    norm_br, norm_ab, norm_se, norm_std = parse_student_branch_batch(raw_br, raw_ba, raw_ab, raw_se)

    initial_fee_firm_code = getattr(payments[0], "firm_code", None) if payments else None
    center_type_val = getattr(student, "center_type", None) or getattr(student, "institution_name", None) or normalize_center_type(None, norm_br)
    firm_info = resolve_firm(
        firm_code=initial_fee_firm_code,
        firm_name=center_type_val or initial_fee_firm_name,
        branch=norm_br,
        standard=norm_std,
        session=norm_se,
        account_type=center_type_val,
        allow_fallback=True,
    )

    return {
        "id": str(student.id),
        "student_id": student.student_id,
        "full_name": student_name,
        "email": student_email,
        "mobile_number": getattr(student, "mobile_number", "") or "",
        "phone": getattr(student, "mobile_number", "") or "",
        "parent_mobile": getattr(student, "parent_mobile", "") or getattr(student, "father_mobile", "") or getattr(student, "mother_mobile", "") or "",
        "parentPhone": getattr(student, "parent_mobile", "") or getattr(student, "father_mobile", "") or getattr(student, "mother_mobile", "") or "",
        "father_mobile": getattr(student, "father_mobile", "") or getattr(student, "parent_mobile", "") or "",
        "fatherPhone": getattr(student, "father_mobile", "") or getattr(student, "parent_mobile", "") or "",
        "mother_mobile": getattr(student, "mother_mobile", "") or "",
        "motherPhone": getattr(student, "mother_mobile", "") or "",
        "date_of_birth": student.date_of_birth,
        "gender": student.gender or "",
        "address": student.address or "",
        "city": getattr(student, "city", None) or "",
        "state": getattr(student, "state", None) or "",
        "pincode": getattr(student, "pincode", None) or "",
        "parent_name": student.parent_name or "",
        "relation": getattr(student, "relation", None) or "Father",
        "parent_email": getattr(student, "parent_email", None) or "",
        "parent_occupation": getattr(student, "parent_occupation", None) or "",
        "standard": getattr(student, "standard", None) or norm_std,
        "batch": norm_ab,
        "academic_batch": norm_ab,
        "academicBatch": norm_ab,
        "session": norm_se,
        "branch": norm_br,
        "firm_code": firm_info["firm_code"] if firm_info else None,
        "firm_name": firm_info["display_name"] if firm_info else center_type_val,
        "center_type": center_type_val,
        "institution_name": getattr(student, "institution_name", None) or center_type_val,
        "sub_branch": getattr(student, "sub_branch", None) or center_type_val,
        "academic_year": student.academic_year or "2025-2026",
        "previous_school": getattr(student, "previous_school", None) or "",
        "rfid_tag": student.rfid_tag or "",
        "total_fees": total_fees,
        "paid_fees": actual_paid,
        "remaining_fees": remaining_fees,
        "initial_fee_receipt_number": initial_fee_receipt_no,
        "initial_fee_firm_name": initial_fee_firm_name,
        "initial_fee_payment_method": initial_fee_payment_method,
        "initial_fee_cash_paid_by": initial_fee_cash_paid_by,
        "initial_fee_cash_received_by": initial_fee_cash_received_by,
        "books_fee_total": books_total,
        "books_fee_paid": books_paid,
        "books_fee_remaining": books_remaining,
        "books_fee_vendor": getattr(student, "books_fee_vendor", None) or "Abhishek Traders",
        "books_fee_receipt_number": books_receipt_no,
        "profile_completed": bool(getattr(student, "profile_completed", False)),
        "avatar": getattr(student, "avatar", None) or "",
        "admission_date": student.admission_date,
        "original_fees": getattr(student, "original_fees", student.total_fees) or student.total_fees,
        "discount_amount": getattr(student, "discount_amount", 0.0) or 0.0,
        "discount_requested_amount": getattr(student, "discount_requested_amount", getattr(student, "discount_amount", 0.0)) or getattr(student, "discount_amount", 0.0),
        "discount_reason": getattr(student, "discount_reason", None),
        "discount_status": getattr(student, "discount_status", "NONE") or "NONE",
        "discount_offered_by": getattr(student, "discount_offered_by", None),
        "discount_recommended_by": getattr(student, "discount_recommended_by", None) or getattr(student, "discount_offered_by", None),
        "discount_offered_at": getattr(student, "discount_offered_at", None),
        "discount_approved_by": getattr(student, "discount_approved_by", None),
        "discount_approved_at": getattr(student, "discount_approved_at", None),
        "discount_rejection_reason": getattr(student, "discount_rejection_reason", None),
        "admission_type": getattr(student, "admission_type", "11th Standard Only") or "11th Standard Only",
        "admissions": [
            a.dict() if hasattr(a, "dict") else (a if isinstance(a, dict) else vars(a))
            for a in (getattr(student, "admissions", None) or [])
        ] if getattr(student, "admissions", None) else [
            {
                "admission_id": f"ADM-{str(student.id)[-6:].upper()}",
                "standard": getattr(student, "standard", norm_std) or norm_std,
                "academic_year": student.academic_year or "2025-2026",
                "batch": norm_ab,
                "academic_batch": norm_ab,
                "session": norm_se,
                "branch": norm_br,
                "original_fees": getattr(student, "original_fees", student.total_fees) or student.total_fees,
                "concession_amount": getattr(student, "discount_amount", 0.0) or 0.0,
                "final_fees": total_fees,
                "paid_fees": actual_paid,
                "remaining_fees": remaining_fees,
                "status": "Active",
                "admission_date": student.admission_date,
                "created_at": student.admission_date
            }
        ],
        "concession_type": getattr(student, "concession_type", "fixed") or "fixed",
        "concession_value": getattr(student, "concession_value", getattr(student, "discount_amount", 0.0)) or 0.0,
        "concession_approved_by": getattr(student, "concession_approved_by", getattr(student, "discount_approved_by", None)),
        "concession_approved_at": getattr(student, "concession_approved_at", getattr(student, "discount_approved_at", None)),
        "admission_confirmation_status": getattr(student, "admission_confirmation_status", None) or ("CONFIRMED" if not getattr(student, "admission_confirmation_token", None) else "PENDING"),
        "admission_confirmation_token": getattr(student, "admission_confirmation_token", None),
        "admission_confirmation_sent_at": getattr(student, "admission_confirmation_sent_at", None),
        "parent_confirmed_at": getattr(student, "parent_confirmed_at", None),
        "parent_confirmed_by": getattr(student, "parent_confirmed_by", None),
        "terms_accepted": bool(getattr(student, "terms_accepted", False)),
        "terms_accepted_at": getattr(student, "terms_accepted_at", None),
        "inquiry_details": getattr(student, "inquiry_details", None),
    }

def is_superadmin_user(user: User) -> bool:
    if not user:
        return False
    role_clean = (user.role or "").lower().replace("-", "_").strip()
    return role_clean in ["super_admin", "superadmin"]

def is_test_student_record(s: Any) -> bool:
    """Helper to detect automated test fixtures so they don't corrupt real roll numbers."""
    name = (getattr(s, "full_name", None) or (s.get("full_name") if isinstance(s, dict) else "") or "").strip().lower()
    email = (getattr(s, "email", None) or (s.get("email") if isinstance(s, dict) else "") or "").strip().lower()
    sid = str(getattr(s, "student_id", None) or (s.get("student_id") if isinstance(s, dict) else "") or "").strip()
    if name.startswith("test ") or "test student" in name or name.startswith("combined student"):
        return True
    if "test" in email or "example.com" in email:
        return True
    if re.search(r"1794\d{6}", name) or re.search(r"1794\d{6}", sid):
        return True
    return False

def parse_student_roll_id(roll_str: Optional[str]):
    """Parses roll number string into type, prefix, numeric value, and zero-padding."""
    if not roll_str:
        return None
    clean = str(roll_str).strip()
    # Skip random hex identifiers (like STU-0D3510)
    if re.match(r"^STU-[0-9A-Fa-f]{6}$", clean, re.IGNORECASE):
        return None
    # Pure numeric (e.g. "10", "5", "01")
    if clean.isdigit():
        return {
            "type": "numeric",
            "prefix": "",
            "num": int(clean),
            "pad": len(clean) if clean.startswith("0") and len(clean) > 1 else 0
        }
    # Alphanumeric with digits at the end (e.g. "STD-110", "MP-01")
    m = re.match(r"^(.*?)(\d+)$", clean)
    if m:
        prefix = m.group(1)
        num_str = m.group(2)
        return {
            "type": "prefixed",
            "prefix": prefix,
            "num": int(num_str),
            "pad": len(num_str) if num_str.startswith("0") and len(num_str) > 1 else 0
        }
    return None

async def get_next_roll_number(
    branch: Optional[str] = None,
    academic_batch: Optional[str] = None,
    standard: Optional[str] = None
) -> str:
    """
    Computes the next sequential roll number based on the previous student registered.
    Finds the most recent student in the specified branch, extracts their roll number,
    and increments to the next sequential number (preserving padding or prefixes).
    Guarantees that the returned roll number is completely unique in the database.
    """
    students = await Student.find_all().to_list()
    # Sort newest to oldest using document id
    students.sort(
        key=lambda s: str(getattr(s, "id", "")),
        reverse=True
    )

    valid_students = []
    for s in students:
        if is_test_student_record(s):
            continue
        p = parse_student_roll_id(s.student_id)
        if p:
            valid_students.append((s, p))

    # Filter pool by branch if specified
    branch_pool = []
    if branch:
        b_target = branch.strip().lower()
        is_mp = "mangal" in b_target
        branch_pool = [
            (s, p) for s, p in valid_students
            if ("mangal" in (s.branch or "").lower()) == is_mp
        ]

    pool = branch_pool if branch_pool else valid_students

    if pool:
        # The previous registered student in this pool
        prev_student, prev_parsed = pool[0]
        prefix = prev_parsed["prefix"]
        pad = prev_parsed["pad"]
        next_num = prev_parsed["num"] + 1

        # Safeguard: ensure we also advance past any higher number with the same prefix in this pool
        max_num_same_prefix = max(
            p["num"] for _, p in pool if p["prefix"] == prefix
        )
        candidate_num = max(next_num, max_num_same_prefix + 1)
    else:
        prefix = ""
        pad = 0
        candidate_num = 1

    # Format candidate
    if pad > 0:
        candidate = f"{prefix}{candidate_num:0{pad}d}"
    else:
        candidate = f"{prefix}{candidate_num}"

    # Ensure candidate does not already exist anywhere in the database
    while await Student.find_one({"student_id": candidate}):
        candidate_num += 1
        if pad > 0:
            candidate = f"{prefix}{candidate_num:0{pad}d}"
        else:
            candidate = f"{prefix}{candidate_num}"

    return candidate

async def create_student(student_in: Any, current_user: Optional[User] = None) -> dict:
    if hasattr(student_in, "dict"):
        data = student_in.dict()
    elif isinstance(student_in, dict):
        data = student_in.copy()
    else:
        data = vars(student_in)

    full_name = (data.get("full_name") or data.get("name") or data.get("fullName") or "").strip()
    raw_mobile = str(data.get("mobile_number") or data.get("phone") or data.get("mobileNumber") or "").strip()
    raw_parent_mobile = str(data.get("parent_mobile") or data.get("parentPhone") or data.get("parentMobile") or "").strip()

    if not full_name:
        raise HTTPException(status_code=400, detail="Student full name is required")

    clean_mobile = re.sub(r'\D', '', raw_mobile)
    raw_father_mobile = str(data.get("father_mobile") or data.get("fatherMobile") or data.get("fatherPhone") or data.get("parent_mobile") or data.get("parentPhone") or data.get("parentMobile") or "").strip()
    raw_mother_mobile = str(data.get("mother_mobile") or data.get("motherMobile") or data.get("motherPhone") or "").strip()

    clean_father_mobile = re.sub(r'\D', '', raw_father_mobile) if raw_father_mobile else ""
    clean_mother_mobile = re.sub(r'\D', '', raw_mother_mobile) if raw_mother_mobile else ""
    clean_parent_mobile = clean_father_mobile or clean_mother_mobile or re.sub(r'\D', '', raw_parent_mobile)

    if len(clean_mobile) < 10:
        raise HTTPException(status_code=400, detail="Student mobile number must be at least 10 digits")
    if not clean_parent_mobile or len(clean_parent_mobile) < 10:
        raise HTTPException(status_code=400, detail="Father or Parent mobile number must be at least 10 digits")
    if clean_mobile == clean_parent_mobile or (clean_father_mobile and clean_mobile == clean_father_mobile):
        raise HTTPException(status_code=400, detail="Student and father/parent mobile numbers must be different")
    if clean_mother_mobile:
        if len(clean_mother_mobile) < 10:
            raise HTTPException(status_code=400, detail="Mother mobile number must be at least 10 digits")
        if clean_mobile == clean_mother_mobile:
            raise HTTPException(status_code=400, detail="Student and mother mobile numbers must be different")

    raw_roll = str(data.get("rollNumber") or data.get("student_id") or data.get("roll_number") or "").strip()
    if raw_roll and not (raw_roll.startswith("STU-") and len(raw_roll) == 10 and re.match(r"^STU-[0-9A-Fa-f]{6}$", raw_roll)):
        student_id = raw_roll
        # Pre-validate unique roll number against database
        existing_with_roll = await Student.find_one({"student_id": student_id})
        if existing_with_roll:
            next_suggested = await get_next_roll_number(
                branch=data.get("branch"),
                academic_batch=data.get("academic_batch") or data.get("academicBatch"),
                standard=data.get("standard")
            )
            assigned_name = existing_with_roll.full_name or "another student"
            raise HTTPException(
                status_code=400,
                detail=f"Roll Number / Student ID '{student_id}' is already assigned to {assigned_name}. Please choose a unique Roll Number (e.g. {next_suggested})."
            )
    else:
        student_id = await get_next_roll_number(
            branch=data.get("branch"),
            academic_batch=data.get("academic_batch") or data.get("academicBatch"),
            standard=data.get("standard")
        )

    # Admission Type Parsing: 11th Standard Only, 12th Standard Only, 11th + 12th Standard (Two-Year Admission)
    raw_adm_type = str(data.get("admission_type") or data.get("admissionType") or "11th Standard Only").strip()
    if "two" in raw_adm_type.lower() or "11th + 12th" in raw_adm_type or "2-year" in raw_adm_type.lower():
        admission_type = "11th + 12th Standard (Two-Year Admission)"
    elif "12th" in raw_adm_type:
        admission_type = "12th Standard Only"
    else:
        admission_type = "11th Standard Only"

    is_two_year = admission_type == "11th + 12th Standard (Two-Year Admission)"
    is_12th_only = admission_type == "12th Standard Only"

    # Concession options: fixed, percentage, custom
    conc_type = str(data.get("concession_type") or data.get("concessionType") or "fixed").lower().strip()
    if conc_type not in ["fixed", "percentage", "custom"]:
        conc_type = "fixed"
    conc_val = float(data.get("concession_value") or data.get("concessionValue") or 0.0)

    # Parse and validate standardized branch, academic_batch, and session
    raw_branch = data.get("branch")
    raw_batch = data.get("batch") or data.get("academic_batch") or data.get("academicBatch")
    raw_academic_batch = data.get("academic_batch") or data.get("academicBatch") or raw_batch
    raw_session = data.get("session")

    norm_branch, norm_batch, norm_session, norm_std = parse_student_branch_batch(
        raw_branch, raw_batch, raw_academic_batch, raw_session
    )

    # Parse and enforce strict canonical Institution / Firm mapping per Branch + Standard/Session:
    # Tarabai Park 11th        -> Shubham Coaching Classes (SHUBHAM_COACHING_TP)
    # Tarabai Park 12th        -> Shubham Academy (SHUBHAM_ACADEMY_TP)
    # Mangalwar Peth Morning   -> Shubham Tutorial (SHUBHAM_TUTORIAL_MP)
    # Mangalwar Peth Afternoon -> Shubham Academy (SHUBHAM_ACADEMY_MP)
    from app.core.firms import derive_canonical_firm
    canonical_firm_obj = derive_canonical_firm(norm_branch, norm_std, norm_session)
    if canonical_firm_obj:
        norm_center_type = canonical_firm_obj["firm_name"]
    else:
        raw_center_type = (
            data.get("center_type") or data.get("centerType") or
            data.get("institution_name") or data.get("institutionName") or
            data.get("sub_branch") or data.get("subBranch")
        )
        norm_center_type = normalize_center_type(raw_center_type, norm_branch)

    try:
        validate_branch_batch_selection(norm_branch, norm_batch, norm_session)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))

    # Fee Structure Lookup for each standard
    y1_std = "12th Science" if is_12th_only else "11th Science"
    y1_year = str(data.get("academic_year") or "2025-2026").strip()
    fee_y1 = await get_fee_for_standard_and_stream(norm_branch, y1_std, norm_batch)

    if is_two_year:
        y1_stream = "pcmb" if "pcmb" in norm_batch.lower() else ("pcb" if "pcb" in norm_batch.lower() else "pcm")
        y2_academic_batch = data.get("second_year_academic_batch") or data.get("secondYearAcademicBatch") or f"12th {y1_stream.upper()}"
        y2_std = "12th Science"
        y2_year = str(data.get("second_year_academic_year") or data.get("secondYearAcademicYear") or "2026-2027").strip()
        y2_session = data.get("second_year_session") or data.get("secondYearSession") or norm_session
        y2_batch = data.get("second_year_batch") or data.get("secondYearBatch") or f"{y2_academic_batch} {norm_branch}"
        fee_y2 = await get_fee_for_standard_and_stream(norm_branch, y2_std, y2_academic_batch)
        combined_catalog_orig = fee_y1 + fee_y2

        user_orig = float(data.get("original_fees") or data.get("originalFees") or 0.0)
        orig_fees = user_orig if user_orig > 0 else combined_catalog_orig
    else:
        user_orig = float(data.get("original_fees") or data.get("originalFees") or 0.0)
        orig_fees = user_orig if user_orig > 0 else fee_y1

    # Concession calculation based on type
    raw_disc = float(data.get("discount_amount") or data.get("discountAmount") or data.get("discount_requested_amount") or data.get("discountRequestedAmount") or 0.0)
    if conc_type == "percentage":
        target_pct = conc_val if conc_val > 0 else (raw_disc / orig_fees * 100.0 if orig_fees > 0 and raw_disc > 0 else 0.0)
        disc_amount = round((orig_fees * target_pct) / 100.0, 2)
        conc_val = target_pct
    elif conc_type == "custom":
        disc_amount = conc_val if conc_val > 0 else raw_disc
    else:  # fixed
        disc_amount = conc_val if conc_val > 0 else raw_disc

    disc_amount = min(orig_fees, max(0.0, disc_amount))
    disc_reason = data.get("discount_reason") or data.get("discountReason") or (f"{admission_type} Concession" if disc_amount > 0 else None)
    total_fees = max(0.0, orig_fees - disc_amount)

    paid_fees = float(data.get("paid_fees") or data.get("paidFees") or data.get("downPayment") or 0.0)
    remaining_fees = max(0.0, total_fees - paid_fees)

    # Superadmin authorization or Admin direct approval check for concession
    is_super = is_superadmin_user(current_user)
    approval_mode = str(
        data.get("discount_approval_mode") or
        data.get("discountApprovalMode") or
        data.get("concession_approval_mode") or
        data.get("concessionApprovalMode") or
        ""
    ).strip().upper()
    is_admin_approved = (
        approval_mode == "ADMIN_APPROVED" or
        bool(data.get("discount_approved_by") or data.get("discountApprovedBy"))
    )

    if disc_amount > 0:
        disc_offered_at = datetime.utcnow()
        recommender = (
            (data.get("discount_recommended_by") and str(data["discount_recommended_by"]).strip())
            or (data.get("discountRecommendedBy") and str(data["discountRecommendedBy"]).strip())
            or (data.get("discount_offered_by") and str(data["discount_offered_by"]).strip())
            or (data.get("discountOfferedBy") and str(data["discountOfferedBy"]).strip())
            or (current_user.full_name if current_user else "Miss Shilpa (Counselor)")
        )
        disc_recommended_by = recommender
        disc_offered_by = recommender
        if is_super:
            disc_status = "APPROVED"
            disc_approved_by = f"{current_user.full_name} (Superadmin)"
            disc_approved_at = disc_offered_at
        elif is_admin_approved and approval_mode != "REQUEST_SUPERADMIN":
            disc_status = "APPROVED"
            approver = (
                data.get("discount_approved_by")
                or data.get("discountApprovedBy")
                or (f"{current_user.full_name} (Admin)" if current_user else "Campus Admin")
            )
            disc_approved_by = str(approver)
            disc_approved_at = disc_offered_at
        else:
            disc_status = "PENDING"
            disc_approved_by = None
            disc_approved_at = None
    else:
        disc_status = "NONE"
        disc_offered_by = None
        disc_recommended_by = None
        disc_offered_at = None
        disc_approved_by = None
        disc_approved_at = None

    # Parse and validate separate Books Fee – Abhishek Traders (isolated from tuition fees)
    books_fee_total = float(data.get("books_fee_total") if data.get("books_fee_total") is not None else (data.get("booksFeeTotal") or 0.0))
    books_fee_paid = float(data.get("books_fee_paid") if data.get("books_fee_paid") is not None else (data.get("booksFeePaid") or 0.0))
    if books_fee_total < 0 or books_fee_paid < 0:
        raise HTTPException(status_code=400, detail="Books Fee amounts cannot be negative.")
    if books_fee_total > 0 and books_fee_paid > books_fee_total:
        raise HTTPException(status_code=400, detail="Books Fee paid amount cannot exceed Books Fee total amount.")
    if books_fee_total == 0 and books_fee_paid > 0:
        books_fee_total = books_fee_paid
    books_fee_remaining = max(0.0, books_fee_total - books_fee_paid)
    books_fee_payment_mode = data.get("books_fee_payment_mode") or data.get("booksFeePaymentMode") or "Cash"
    books_fee_tx_ref = (data.get("books_fee_transaction_ref") or data.get("booksFeeTransactionRef") or "").strip()
    books_fee_remarks = data.get("books_fee_remarks") or data.get("booksFeeRemarks") or "Books Fee – Abhishek Traders"
    books_fee_pay_date_raw = data.get("books_fee_payment_date") or data.get("booksFeePaymentDate")
    books_fee_pay_date = datetime.utcnow()
    if books_fee_pay_date_raw:
        if isinstance(books_fee_pay_date_raw, datetime):
            books_fee_pay_date = books_fee_pay_date_raw
        elif isinstance(books_fee_pay_date_raw, str) and books_fee_pay_date_raw.strip():
            try:
                books_fee_pay_date = datetime.fromisoformat(books_fee_pay_date_raw.replace("Z", "+00:00")).replace(tzinfo=None)
            except Exception:
                pass

    # Construct Year-wise Linked Admission Records (Combined single course fee across linked admissions)
    admissions_list = []
    if is_two_year:
        adm_1 = AdmissionRecord(
            admission_id=f"ADM-{uuid.uuid4().hex[:8].upper()}-11TH",
            standard=y1_std,
            academic_year=y1_year,
            batch=f"{norm_batch} {norm_branch}",
            academic_batch=norm_batch,
            session=norm_session,
            branch=norm_branch,
            center_type=norm_center_type,
            institution_name=norm_center_type,
            original_fees=orig_fees,
            concession_amount=disc_amount,
            final_fees=total_fees,
            paid_fees=paid_fees,
            remaining_fees=remaining_fees,
            status="Pending Parent Confirmation",
            admission_date=datetime.utcnow(),
            created_at=datetime.utcnow()
        )
        adm_2 = AdmissionRecord(
            admission_id=f"ADM-{uuid.uuid4().hex[:8].upper()}-12TH",
            standard=y2_std,
            academic_year=y2_year,
            batch=y2_batch,
            academic_batch=y2_academic_batch,
            session=y2_session,
            branch=norm_branch,
            original_fees=orig_fees,
            concession_amount=disc_amount,
            final_fees=total_fees,
            paid_fees=paid_fees,
            remaining_fees=remaining_fees,
            status="Upcoming",
            admission_date=datetime.utcnow(),
            created_at=datetime.utcnow()
        )
        admissions_list = [adm_1, adm_2]
    else:
        adm_1 = AdmissionRecord(
            admission_id=f"ADM-{uuid.uuid4().hex[:8].upper()}",
            standard=norm_std,
            academic_year=y1_year,
            batch=f"{norm_batch} {norm_branch}",
            academic_batch=norm_batch,
            session=norm_session,
            branch=norm_branch,
            center_type=norm_center_type,
            institution_name=norm_center_type,
            original_fees=orig_fees,
            concession_amount=disc_amount,
            final_fees=total_fees,
            paid_fees=paid_fees,
            remaining_fees=remaining_fees,
            status="Pending Parent Confirmation",
            admission_date=datetime.utcnow(),
            created_at=datetime.utcnow()
        )
        admissions_list = [adm_1]

    # Email handling - required as student's unique portal User ID
    raw_email = data.get("email")
    if not raw_email or not str(raw_email).strip():
        raise HTTPException(status_code=400, detail="Student Email ID is required (Used as portal User ID)")
    email = str(raw_email).strip().lower()

    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address for Student User ID")

    # Uniqueness check for Email (User ID)
    existing_student_email = await Student.find_one({"email": {"$regex": f"^{re.escape(email)}$", "$options": "i"}})
    if existing_student_email:
        student_name = existing_student_email.full_name or "another student"
        raise HTTPException(
            status_code=400,
            detail=f"The Email ID '{email}' is already registered for {student_name}. Student User ID must be unique."
        )

    existing_user_email = await User.find_one({"email": {"$regex": f"^{re.escape(email)}$", "$options": "i"}})
    if existing_user_email:
        user_role_str = (getattr(existing_user_email, "role", "") or "").upper().replace("-", "_")
        if user_role_str in ["ADMIN", "SUPER_ADMIN", "TEACHER"]:
            raise HTTPException(
                status_code=400,
                detail=f"The Email ID '{email}' is already used by academy staff/admin. Student User ID must be unique."
            )
        # Check if an active student is linked to this user ID
        linked_student = await Student.find_one({"user.id": existing_user_email.id})
        if linked_student:
            raise HTTPException(
                status_code=400,
                detail=f"The Email ID '{email}' is already registered for {linked_student.full_name}. Student User ID must be unique."
            )
        # If no active student is linked, this is an orphaned user account from a previous interrupted registration. Clean it up so registration can succeed cleanly.
        try:
            await existing_user_email.delete()
        except Exception:
            pass

    # Uniqueness check for Mobile Number (Password)
    clean_mobile_last10 = clean_mobile[-10:] if len(clean_mobile) >= 10 else clean_mobile
    existing_student_mobile = await Student.find_one({
        "$or": [
            {"mobile_number": clean_mobile},
            {"mobile_number": clean_mobile_last10}
        ]
    })
    if existing_student_mobile:
        student_name = getattr(existing_student_mobile, "full_name", "") or "another student"
        raise HTTPException(
            status_code=400,
            detail=f"The Mobile Number '{clean_mobile}' is already registered for {student_name}. Mobile Number must be unique."
        )

    # Password handling - default is student's mobile number so every student has unique ID & password
    mobile_pass_digits = clean_mobile[-10:] if len(clean_mobile) >= 10 else clean_mobile
    raw_pass = data.get("password")
    if not raw_pass or str(raw_pass).strip() == "password123":
        password = mobile_pass_digits
    else:
        password = str(raw_pass).strip()

    # 1. Create User account
    user = User(
        email=email,
        hashed_password=get_password_hash(password),
        full_name=full_name,
        role="STUDENT"
    )
    user_created = False
    try:
        await user.insert()
        user_created = True
    except DuplicateKeyError:
        raise HTTPException(status_code=400, detail=f"The Email ID '{email}' is already registered in the system.")

    # 2. Create Student record
    try:
        admission_date = datetime.utcnow()
        if data.get("admission_date"):
            try:
                if isinstance(data["admission_date"], str):
                    admission_date = datetime.fromisoformat(data["admission_date"].replace('Z', '+00:00'))
                else:
                    admission_date = data["admission_date"]
            except Exception:
                pass

        student = Student(
            user=user,
            student_id=student_id,
            full_name=full_name,
            mobile_number=clean_mobile,
            parent_mobile=clean_parent_mobile,
            father_mobile=clean_father_mobile or clean_parent_mobile or None,
            mother_mobile=clean_mother_mobile or None,
            email=email,
            admission_type=admission_type,
            admissions=admissions_list,
            total_fees=total_fees,
            paid_fees=paid_fees,
            remaining_fees=remaining_fees,
            books_fee_total=books_fee_total,
            books_fee_paid=books_fee_paid,
            books_fee_remaining=books_fee_remaining,
            books_fee_vendor="Abhishek Traders",
            standard=norm_std,
            batch=norm_batch,
            academic_batch=norm_batch,
            session=norm_session,
            branch=norm_branch,
            center_type=norm_center_type,
            institution_name=norm_center_type,
            sub_branch=norm_center_type,
            academic_year=data.get("academic_year") or "2025-2026",
            admission_date=admission_date,
            rfid_tag=data.get("rfid_tag") or data.get("rfidCard") or None,
            original_fees=orig_fees,
            discount_amount=disc_amount,
            discount_requested_amount=disc_amount,
            discount_reason=disc_reason,
            discount_status=disc_status,
            discount_offered_by=disc_offered_by,
            discount_recommended_by=disc_recommended_by,
            discount_offered_at=disc_offered_at,
            discount_approved_by=disc_approved_by,
            discount_approved_at=disc_approved_at,
            concession_type=conc_type,
            concession_value=conc_val,
            concession_approved_by=disc_approved_by,
            concession_approved_at=disc_approved_at,
            admission_confirmation_status="PENDING",
            admission_confirmation_token=f"CONF-{uuid.uuid4().hex[:10].upper()}",
            admission_confirmation_sent_at=datetime.utcnow(),
            terms_accepted=False,
            inquiry_details={
                "full_name": full_name,
                "student_id": student_id,
                "email": email,
                "mobile_number": clean_mobile,
                "father_mobile": clean_father_mobile or clean_parent_mobile or "",
                "mother_mobile": clean_mother_mobile or "",
                "branch": norm_branch,
                "admission_type": admission_type,
                "standard": norm_std,
                "academic_batch": norm_batch,
                "session": norm_session,
                "academic_year": data.get("academic_year") or "2025-2026",
                "original_fees": orig_fees,
                "discount_amount": disc_amount,
                "discount_reason": disc_reason,
                "total_fees": total_fees,
                "paid_fees": paid_fees,
                "remaining_fees": remaining_fees,
                "previous_school": data.get("previous_school") or "",
                "address": data.get("address") or "",
                "parent_name": data.get("parent_name") or "",
            }
        )
        if data.get("date_of_birth"):
            student.date_of_birth = data["date_of_birth"]
        if data.get("gender"):
            student.gender = data["gender"]
        if data.get("address"):
            student.address = data["address"]
        if data.get("parent_name"):
            student.parent_name = data["parent_name"]

        await student.insert()
    except DuplicateKeyError as dke:
        if user_created:
            try:
                await user.delete()
            except Exception:
                pass
        dke_str = str(dke)
        if "student_id" in dke_str:
            raise HTTPException(
                status_code=400,
                detail=f"Roll Number / Student ID '{student_id}' is already registered. Please choose a different Roll Number."
            )
        elif "email" in dke_str:
            raise HTTPException(
                status_code=400,
                detail=f"The Email ID '{email}' is already registered in the system."
            )
        elif "mobile" in dke_str:
            raise HTTPException(
                status_code=400,
                detail=f"The Mobile Number '{clean_mobile}' is already registered."
            )
        else:
            raise HTTPException(
                status_code=400,
                detail="A record with duplicate roll number, email, or mobile number already exists."
            )
    except Exception as exc:
        if user_created:
            try:
                await user.delete()
            except Exception:
                pass
        raise exc

    # Create Admission documents in MongoDB collection for relational querying
    for adm in admissions_list:
        try:
            adm_doc = Admission(
                admission_id=adm.admission_id,
                student_id=str(student.id),
                student_name=student.full_name,
                roll_number=student.student_id,
                admission_type=admission_type,
                standard=adm.standard,
                academic_year=adm.academic_year,
                batch=adm.batch,
                academic_batch=adm.academic_batch,
                session=adm.session,
                branch=adm.branch,
                original_fees=adm.original_fees,
                concession_amount=adm.concession_amount,
                final_fees=adm.final_fees,
                paid_fees=adm.paid_fees,
                remaining_fees=adm.remaining_fees,
                status=adm.status,
                admission_date=adm.admission_date
            )
            await adm_doc.insert()
        except Exception as adm_err:
            print("Notice: Error creating separate Admission document:", adm_err)

    # Create discount approval record if discount requested
    if disc_amount > 0:
        approval_record = DiscountApproval(
            student_id=str(student.id),
            student_name=user.full_name or full_name,
            roll_number=student.student_id,
            admission_type=admission_type,
            standard="11th + 12th Science" if is_two_year else (student.standard or "General"),
            batch=f"{norm_batch} & {y2_academic_batch}" if is_two_year else student.batch,
            branch=norm_branch,
            original_fees=orig_fees,
            discount_amount=disc_amount,
            discount_requested_amount=disc_amount,
            final_fees=total_fees,
            concession_type=conc_type,
            concession_value=conc_val,
            year_wise_breakdown=[a.dict() if hasattr(a, "dict") else a for a in admissions_list],
            discount_reason=disc_reason or "Fee Concession",
            status=disc_status,
            offered_by=disc_offered_by or "Admin",
            recommended_by=disc_recommended_by or disc_offered_by or "Miss Shilpa",
            offered_by_email=current_user.email if current_user else None,
            offered_at=disc_offered_at or datetime.utcnow(),
            approved_by=disc_approved_by,
            approved_by_email=current_user.email if is_super else None,
            approved_at=disc_approved_at
        )
        await approval_record.insert()

    # 3. If paid fees > 0, record initial payment ledger entry with strict firm & payment mode details
    if paid_fees > 0:
        from app.core.firms import resolve_firm, normalize_branch_canonical
        initial_target_adm = admissions_list[0] if admissions_list else None
        raw_init_firm_code = data.get("initial_fee_firm_code") or data.get("initialFeeFirmCode")
        raw_init_firm_name = data.get("initial_fee_firm_name") or data.get("initialFeeFirmName")
        init_std_val = initial_target_adm.standard if initial_target_adm else norm_std
        # Prefer explicit firm_code override if provided; otherwise enforce canonical firm from Branch + Standard/Session
        init_firm = resolve_firm(firm_code=raw_init_firm_code) if raw_init_firm_code else derive_canonical_firm(
            norm_branch, init_std_val, norm_session
        )
        if not init_firm:
            init_firm = resolve_firm(
                firm_code=raw_init_firm_code,
                firm_name=raw_init_firm_name,
                branch=norm_branch,
                standard=init_std_val,
                session=norm_session,
                account_type=student.center_type,
                allow_fallback=True,
            )
        if init_firm and current_user:
            u_role_init = (getattr(current_user, "role", "") or "").upper().replace("-", "_")
            u_br_init = normalize_branch_canonical(getattr(current_user, "branch", None))
            if u_role_init == "ADMIN" and u_br_init and normalize_branch_canonical(init_firm["branch"]) != u_br_init:
                raise HTTPException(
                    status_code=403,
                    detail=f"Strict Branch Policy: {u_br_init} Admin cannot collect initial fees under {init_firm['display_name']}."
                )

        init_mode = (data.get("initial_fee_payment_mode") or data.get("initialFeePaymentMode") or "Cash").strip()
        is_init_cash = "cash" in init_mode.lower()
        init_tx_ref = (data.get("initial_fee_transaction_ref") or data.get("initialFeeTransactionRef") or "").strip()
        init_cash_paid_by = (data.get("initial_fee_cash_paid_by") or data.get("initialFeeCashPaidBy") or "").strip() if is_init_cash else None
        init_cash_received_by = (data.get("initial_fee_cash_received_by") or data.get("initialFeeCashReceivedBy") or "").strip() if is_init_cash else None
        default_collector = current_user.full_name if current_user and getattr(current_user, "full_name", None) else "Academy Admin"
        if is_init_cash and not init_cash_received_by:
            init_cash_received_by = default_collector

        initial_payment = FeePayment(
            student=student,
            amount_paid=paid_fees,
            payment_method="Cash" if is_init_cash else init_mode,
            transaction_reference=init_tx_ref or f"ADM-INIT-{student_id}",
            remarks=f"Initial fee paid at admission ({initial_target_adm.standard if initial_target_adm else norm_std})",
            admission_id=initial_target_adm.admission_id if initial_target_adm else None,
            standard=initial_target_adm.standard if initial_target_adm else norm_std,
            academic_year=initial_target_adm.academic_year if initial_target_adm else (student.academic_year or "2025-2026"),
            receipt_number=f"REC-INIT-{student_id}",
            branch=norm_branch,
            batch=norm_batch,
            parent_name=student.parent_name or "",
            firm_code=init_firm["firm_code"] if init_firm else None,
            firm_name=init_firm["display_name"] if init_firm else None,
            collected_by=init_cash_received_by or default_collector,
            cash_paid_by=init_cash_paid_by,
            cash_received_by=init_cash_received_by,
            payment_date=datetime.utcnow()
        )
        await initial_payment.insert()

    # 3b. If Books Fee paid > 0, record separate BooksFeePayment entry with unique receipt
    if books_fee_paid > 0:
        bk_receipt_no = f"BK-REC-{datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
        books_payment = BooksFeePayment(
            student=student,
            vendor_name="Abhishek Traders",
            fee_description="Books Fee – Abhishek Traders",
            books_fee_total=books_fee_total,
            amount_paid=books_fee_paid,
            payment_date=books_fee_pay_date,
            payment_method=books_fee_payment_mode,
            transaction_reference=books_fee_tx_ref or f"BK-INIT-{student_id}",
            remarks=books_fee_remarks,
            standard=norm_std,
            batch=norm_batch,
            academic_year=student.academic_year or "2025-2026",
            branch=norm_branch,
            receipt_number=bk_receipt_no,
            collected_by=current_user.full_name if current_user and getattr(current_user, "full_name", None) else "Academy Admin",
            receipt_generated_at=datetime.utcnow()
        )
        await books_payment.insert()

    # 4. If batch assigned, update student count on the Batch record
    if student.batch:
        try:
            from app.models.batch import Batch
            batch_obj = await Batch.find_one(Batch.name == student.batch)
            if batch_obj:
                batch_obj.student_count = await Student.find(Student.batch == student.batch).count()
                await batch_obj.save()
        except Exception:
            pass

    # 5. Automatically send Marathi Admission Confirmation & Consent WhatsApp (Template 55836)
    admission_wa_status = None
    try:
        from app.services.notification_service import notification_service
        if notification_service.fast2sms_api_key:
            parent_nums = notification_service.collect_student_parent_numbers(student)
            if parent_nums:
                adm_dt = getattr(student, "admission_date", None) or datetime.utcnow()
                adm_dt_str = adm_dt.strftime("%d/%m/%Y") if hasattr(adm_dt, "strftime") else str(adm_dt)
                stu_full_name = full_name or getattr(student, "student_id", "Student")
                stu_addr = getattr(student, "address", None) or data.get("address") or "कोल्हापूर"
                stu_mob = getattr(student, "mobile_number", None) or parent_nums[0]
                branch_mr = (
                    "मंगळवार पेठ, कोल्हापूर" if "mangal" in str(norm_branch).lower()
                    else "ताराबाई पार्क, कोल्हापूर" if "tarabai" in str(norm_branch).lower()
                    else f"{norm_branch}, कोल्हापूर"
                )
                adm_type_low = str(admission_type or "").lower()
                is_two_yr = any(k in adm_type_low for k in ("two", "2-year", "11th + 12th", "integrated"))
                is_12th_stu = "12" in str(norm_std or "").lower() or "12" in str(norm_batch or "").lower()
                subj_11 = (norm_batch or norm_std or "Science") if (is_two_yr or not is_12th_stu) else "लागू नाही"
                subj_12 = (norm_batch or norm_std or "Science") if (is_two_yr or is_12th_stu) else "लागू नाही"
                cet_val = "नाही" if data.get("cet_opted") is False or data.get("cetOpted") is False else "होय"
                pdc_val = str(data.get("pdc_details") or data.get("pdcDetails") or data.get("cheque_details") or "नाही").strip() or "नाही"
                parent_name_val = getattr(student, "parent_name", None) or data.get("parent_name") or data.get("father_name") or "पालक"
                parent_mob_val = getattr(student, "father_mobile", None) or getattr(student, "parent_mobile", None) or parent_nums[0]

                wa_res = await notification_service.send_admission_confirmation_consent_whatsapp(
                    numbers=parent_nums,
                    admission_date=adm_dt_str,
                    student_name=stu_full_name,
                    address=stu_addr,
                    mobile=stu_mob,
                    branch=branch_mr,
                    subjects_11th=subj_11,
                    subjects_12th=subj_12,
                    cet_opted=cet_val,
                    total_fee=float(total_fees or 0.0),
                    paid_fee=float(paid_fees or 0.0),
                    pending_fee=max(0.0, float(remaining_fees or 0.0)),
                    pdc_details=pdc_val,
                    parent_name=parent_name_val,
                    parent_mobile=parent_mob_val,
                    consent_status="प्रलंबित",
                )
                admission_wa_status = wa_res.get("status")
    except Exception as wa_err:
        print(f"[AdmissionConsent] WhatsApp dispatch notice: {wa_err}")

    formatted = await _format_student(student)
    if admission_wa_status:
        formatted["admission_whatsapp_status"] = admission_wa_status
    return formatted

def student_matches_branch(student: Student, branch_target: Optional[str]) -> bool:
    if not branch_target or branch_target.strip().upper() == "ALL":
        return True
    target = branch_target.lower().strip()
    s_branch = (getattr(student, "branch", "") or "").lower().strip()
    s_batch = (getattr(student, "batch", "") or "").lower().strip()
    combined = f"{s_branch} {s_batch}"
    
    if "tarabai" in target:
        if "mangal" in combined:
            return False
        return "tarabai" in combined or "main" in combined or "kolhapur" in combined or s_branch == "tarabai park"
        
    if "mangal" in target:
        return "mangal" in combined
        
    return target in combined

def student_matches_standard(student: Student, standard_target: Optional[str]) -> bool:
    if not standard_target or standard_target.strip().upper() == "ALL":
        return True
    target = standard_target.lower().strip()
    s_std = (getattr(student, "standard", "") or "").lower().strip()
    s_batch = (getattr(student, "batch", "") or "").lower().strip()
    combined = f"{s_std} {s_batch}"
    
    if "11" in target:
        return "11" in combined and "12" not in combined
        
    if "12" in target:
        return "12" in combined and "11" not in combined
        
    return target in combined

async def get_students(
    branch: Optional[str] = None,
    academic_batch: Optional[str] = None,
    session: Optional[str] = None,
    batch: Optional[str] = None,
    standard: Optional[str] = None,
    search: Optional[str] = None
) -> list[dict]:
    students = await Student.find_all().to_list()
    res = []
    clean_search = (search or "").strip().lower()

    target_batch = academic_batch or batch

    for s in students:
        if not student_matches_filters(s, branch_filter=branch, academic_batch_filter=target_batch, session_filter=session):
            continue
        if standard and not student_matches_standard(s, standard):
            continue
            
        formatted = await _format_student(s)
        
        if clean_search:
            name_val = (formatted.get("full_name") or "").lower()
            roll_val = (formatted.get("student_id") or "").lower()
            phone_val = (formatted.get("mobile_number") or "").lower()
            if clean_search not in name_val and clean_search not in roll_val and clean_search not in phone_val:
                continue
                
        res.append(formatted)
        
    return res

async def normalize_all_students():
    """Ensure all existing students in database have standardized branch, academic_batch, session, standard."""
    try:
        students = await Student.find_all().to_list()
        for s in students:
            raw_br = getattr(s, "branch", None)
            raw_ba = getattr(s, "batch", None)
            raw_ab = getattr(s, "academic_batch", None)
            raw_se = getattr(s, "session", None)
            norm_br, norm_ab, norm_se, norm_std = parse_student_branch_batch(raw_br, raw_ba, raw_ab, raw_se)
            
            changed = False
            if getattr(s, "branch", None) != norm_br:
                s.branch = norm_br
                changed = True
            if getattr(s, "academic_batch", None) != norm_ab:
                s.academic_batch = norm_ab
                changed = True
            if getattr(s, "session", None) != norm_se:
                s.session = norm_se
                changed = True
            if getattr(s, "batch", None) != norm_ab:
                s.batch = norm_ab
                changed = True
            if getattr(s, "standard", None) != norm_std:
                s.standard = norm_std
                changed = True
            if changed:
                await s.save()
    except Exception as e:
        print("Error during auto-normalizing students:", e)


async def resolve_student(id_str: str) -> Optional[Student]:
    from bson.errors import InvalidId
    student = None
    try:
        student = await Student.get(ObjectId(id_str))
    except InvalidId:
        pass
    if not student:
        try:
            user_obj_id = ObjectId(id_str)
            student = await Student.find_one({"user.$id": user_obj_id})
        except InvalidId:
            pass
    if not student:
        student = await Student.find_one(Student.student_id == id_str)
    if not student:
        student = await Student.find_one(Student.mobile_number == id_str)
    return student

async def get_student_by_id(id: str) -> Optional[dict]:
    student = await resolve_student(id)
    if not student:
        return None
    return await _format_student(student)

async def update_student(id: str, student_in: dict, current_user: Optional[User] = None) -> dict:
    student = await resolve_student(id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    user_role = (getattr(current_user, "role", "") or "").upper().replace("-", "_") if current_user else ""
    is_student_role = user_role == "STUDENT"

    if is_student_role:
        # 1. Authorize: Student can only edit their own profile
        linked_user_id = str(student.user.id if isinstance(student.user, User) else student.user.ref.id)
        if current_user and linked_user_id != str(current_user.id):
            raise HTTPException(status_code=403, detail="Forbidden: You can only update your own student profile.")

        # 2. Enforce READ-ONLY for all Admin-entered fields:
        # Whatever Academy Admin / Batch Manager fills during admission cannot be edited by student
        admin_locked_fields = [
            "full_name", "name", "fullName",
            "mobile_number", "phone", "mobileNumber",
            "father_mobile", "fatherMobile", "fatherPhone",
            "mother_mobile", "motherMobile", "motherPhone",
            "parent_mobile", "parentMobile", "parentPhone",
            "student_id", "rollNumber", "roll_number",
            "branch",
            "session",
            "academic_batch", "academicBatch",
            "standard",
            "batch",
            "academic_year",
            "total_fees", "totalFees",
            "paid_fees", "paidFees",
            "remaining_fees", "remainingFees",
            "rfid_tag", "rfidCard",
            "original_fees", "originalFees",
            "discount_amount", "discountAmount",
            "discount_requested_amount", "discountRequestedAmount",
            "discount_reason", "discountReason",
            "discount_status",
            "discount_offered_by",
            "discount_recommended_by",
            "discount_approved_by",
            "concession_type",
            "concession_value",
            "admission_type", "admissionType",
            "admissions"
        ]
        for field in admin_locked_fields:
            student_in.pop(field, None)

        # 3. Allow Student to update their email if requested
        if "email" in student_in and student_in["email"]:
            new_email = student_in["email"].strip().lower()
            if not isinstance(student.user, User):
                student.user = await User.get(student.user.ref.id)
            if student.user and student.user.email != new_email:
                existing_email_user = await User.find_one(User.email == new_email)
                if existing_email_user and str(existing_email_user.id) != str(student.user.id):
                    raise HTTPException(status_code=400, detail="This email address is already in use.")
                student.user.email = new_email
                await student.user.save()
            del student_in["email"]

        # 4. Check profile completeness based on remaining personal fields filled by student
        check_dob = student_in.get("date_of_birth") or student.date_of_birth
        check_gender = student_in.get("gender") or student.gender
        check_address = student_in.get("address") or student.address
        check_parent_name = student_in.get("parent_name") or student.parent_name

        student_in["profile_completed"] = bool(
            check_dob and check_gender and check_address and check_parent_name
        )

    else:
        # Admin / Super Admin / Batch Manager role: can update all fields including name and fees
        if "full_name" in student_in or "name" in student_in or "fullName" in student_in:
            new_name = (student_in.get("full_name") or student_in.get("name") or student_in.get("fullName") or "").strip()
            if new_name:
                student.full_name = new_name
                student_in["full_name"] = new_name
                if not isinstance(student.user, User):
                    student.user = await User.get(student.user.ref.id)
                if student.user:
                    student.user.full_name = new_name
                    await student.user.save()
            student_in.pop("fullName", None)
            student_in.pop("name", None)

        if "email" in student_in and student_in["email"]:
            new_email = student_in["email"].strip().lower()
            if not isinstance(student.user, User):
                student.user = await User.get(student.user.ref.id)
            if student.user and student.user.email != new_email:
                existing_email_user = await User.find_one(User.email == new_email)
                if existing_email_user and str(existing_email_user.id) != str(student.user.id):
                    raise HTTPException(status_code=400, detail="Email is already in use.")
                student.user.email = new_email
                await student.user.save()
            del student_in["email"]

        # Student ID / Roll Number update
        if "student_id" in student_in or "rollNumber" in student_in:
            new_id = (student_in.get("student_id") or student_in.get("rollNumber") or "").strip()
            if new_id:
                student.student_id = new_id
                student_in["student_id"] = new_id
                appr_records = await DiscountApproval.find(DiscountApproval.student_id == str(student.id)).to_list()
                for rec in appr_records:
                    rec.roll_number = new_id
                    await rec.save()
            student_in.pop("rollNumber", None)

        if "mobile_number" in student_in or "phone" in student_in or "mobileNumber" in student_in:
            clean_mob = re.sub(r"\D", "", str(student_in.get("mobile_number") or student_in.get("phone") or student_in.get("mobileNumber") or ""))
            if clean_mob:
                student.mobile_number = clean_mob
                student_in["mobile_number"] = clean_mob
            student_in.pop("phone", None)
            student_in.pop("mobileNumber", None)

        if "parent_mobile" in student_in or "parentPhone" in student_in or "parentMobile" in student_in:
            clean_p = re.sub(r"\D", "", str(student_in.get("parent_mobile") or student_in.get("parentPhone") or student_in.get("parentMobile") or ""))
            if clean_p:
                student.parent_mobile = clean_p
                student_in["parent_mobile"] = clean_p
            student_in.pop("parentPhone", None)
            student_in.pop("parentMobile", None)

        if "father_mobile" in student_in or "fatherPhone" in student_in or "fatherMobile" in student_in:
            clean_f = re.sub(r"\D", "", str(student_in.get("father_mobile") or student_in.get("fatherPhone") or student_in.get("fatherMobile") or ""))
            if clean_f:
                student.father_mobile = clean_f
                student_in["father_mobile"] = clean_f
                if not student.parent_mobile:
                    student.parent_mobile = clean_f
            student_in.pop("fatherPhone", None)
            student_in.pop("fatherMobile", None)

        if "mother_mobile" in student_in or "motherPhone" in student_in or "motherMobile" in student_in:
            clean_m = re.sub(r"\D", "", str(student_in.get("mother_mobile") or student_in.get("motherPhone") or student_in.get("motherMobile") or ""))
            if clean_m:
                student.mother_mobile = clean_m
                student_in["mother_mobile"] = clean_m
            student_in.pop("motherPhone", None)
            student_in.pop("motherMobile", None)

        if "parent_name" in student_in or "parentName" in student_in:
            pname = (student_in.get("parent_name") or student_in.get("parentName") or "").strip()
            if pname:
                student.parent_name = pname
                student_in["parent_name"] = pname
            student_in.pop("parentName", None)

        if "rfid_tag" in student_in or "rfidCard" in student_in:
            rcard = (student_in.get("rfid_tag") or student_in.get("rfidCard") or "").strip()
            student.rfid_tag = rcard or None
            student_in["rfid_tag"] = rcard or None
            student_in.pop("rfidCard", None)

        if "center_type" in student_in or "centerType" in student_in or "institution_name" in student_in or "institutionName" in student_in or "sub_branch" in student_in:
            raw_ct = student_in.get("center_type") or student_in.get("centerType") or student_in.get("institution_name") or student_in.get("institutionName") or student_in.get("sub_branch")
            norm_ct = normalize_center_type(raw_ct, student.branch)
            student.center_type = norm_ct
            student.institution_name = norm_ct
            student.sub_branch = norm_ct
            student_in["center_type"] = norm_ct
            student_in["institution_name"] = norm_ct
            student_in.pop("centerType", None)
            student_in.pop("institutionName", None)

        if "dob" in student_in:
            student_in["date_of_birth"] = student_in.pop("dob")
        if "academicBatch" in student_in:
            student_in["academic_batch"] = student_in.pop("academicBatch")

        # Recalculate original fees, discounts, and payments
        orig_fees = float(student_in.get("original_fees") or student_in.get("originalFees") or getattr(student, "original_fees", 0.0) or 0.0)
        disc_amount = float(student_in.get("discount_amount") or student_in.get("discountAmount") or student_in.get("discount_requested_amount") or getattr(student, "discount_amount", 0.0) or 0.0)
        disc_reason = student_in.get("discount_reason") or student_in.get("discountReason") or getattr(student, "discount_reason", "") or "Fee Concession"
        disc_recommender = student_in.get("discount_recommended_by") or student_in.get("discountRecommendedBy") or student_in.get("discount_offered_by") or getattr(student, "discount_recommended_by", "") or "Miss Shilpa (Counselor)"
        paid_input = student_in.get("paid_fees") if student_in.get("paid_fees") is not None else student_in.get("paidFees")

        if orig_fees > 0:
            student.original_fees = orig_fees
            student_in["original_fees"] = orig_fees
        student_in.pop("originalFees", None)

        if disc_amount > 0:
            student.discount_amount = disc_amount
            student.discount_requested_amount = disc_amount
            student.discount_reason = disc_reason
            student.discount_recommended_by = disc_recommender
            student.discount_offered_by = disc_recommender
            student_in["discount_amount"] = disc_amount
            student_in["discount_requested_amount"] = disc_amount
            student_in["discount_reason"] = disc_reason
            student_in["discount_recommended_by"] = disc_recommender
            student_in["discount_offered_by"] = disc_recommender

            if student.discount_status in ["NONE", "", None]:
                student.discount_status = "PENDING"
                student_in["discount_status"] = "PENDING"

            appr = await DiscountApproval.find_one(
                DiscountApproval.student_id == str(student.id),
                DiscountApproval.status == "PENDING"
            )
            if not appr:
                appr = DiscountApproval(
                    student_id=str(student.id),
                    student_name=student.full_name or "Student",
                    roll_number=student.student_id or "N/A",
                    standard=student.standard or "11th Science",
                    original_fees=student.original_fees or orig_fees,
                    discount_amount=disc_amount,
                    discount_requested_amount=disc_amount,
                    final_fees=max(0.0, (student.original_fees or orig_fees) - disc_amount),
                    discount_reason=disc_reason,
                    status=student.discount_status or "PENDING",
                    offered_by=f"{current_user.full_name} ({current_user.role})" if current_user else "Admin",
                    recommended_by=disc_recommender,
                    offered_by_email=current_user.email if current_user else None,
                    offered_at=datetime.utcnow()
                )
                await appr.insert()
            else:
                appr.discount_amount = disc_amount
                appr.discount_requested_amount = disc_amount
                appr.original_fees = student.original_fees or orig_fees
                appr.final_fees = max(0.0, appr.original_fees - disc_amount)
                appr.discount_reason = disc_reason
                appr.recommended_by = disc_recommender
                await appr.save()
        elif "discount_amount" in student_in or "discountAmount" in student_in:
            student.discount_amount = 0.0
            student.discount_requested_amount = 0.0
            student.discount_status = "NONE"
            student_in["discount_amount"] = 0.0
            student_in["discount_requested_amount"] = 0.0
            student_in["discount_status"] = "NONE"

        student_in.pop("discountAmount", None)
        student_in.pop("discountReason", None)
        student_in.pop("discountRecommendedBy", None)

        if student.discount_amount and student.discount_amount > 0:
            student.total_fees = max(0.0, (student.original_fees or orig_fees) - student.discount_amount)
        else:
            student.total_fees = student.original_fees or orig_fees
        student_in["total_fees"] = student.total_fees
        student_in.pop("totalFees", None)

        prev_paid = getattr(student, "paid_fees", 0.0) or 0.0
        if paid_input is not None:
            new_paid = float(paid_input)
            student.paid_fees = new_paid
            student_in["paid_fees"] = new_paid
            if new_paid > prev_paid:
                added_payment = new_paid - prev_paid
                receipt_no = f"REC-ONBOARD-{datetime.utcnow().strftime('%Y%m%d%H%M%S')}"
                initial_payment = FeePayment(
                    student=student,
                    amount_paid=added_payment,
                    payment_method="Cash / Admission Counter",
                    transaction_reference=receipt_no,
                    remarks=f"Downpayment payment during onboarding update by {current_user.full_name if current_user else 'Admin'}",
                    payment_date=datetime.utcnow()
                )
                await initial_payment.insert()
        student_in.pop("paidFees", None)
        student.remaining_fees = max(0.0, student.total_fees - student.paid_fees)
        student_in["remaining_fees"] = student.remaining_fees
        student_in.pop("remainingFees", None)

        student.profile_completed = True
        student_in["profile_completed"] = True

    # Apply updates to Student document
    if student_in:
        # Handle date conversions if strings passed
        if "date_of_birth" in student_in:
            dob_val = student_in["date_of_birth"]
            if isinstance(dob_val, str) and dob_val.strip():
                try:
                    student_in["date_of_birth"] = datetime.fromisoformat(dob_val.replace('Z', '+00:00'))
                except Exception:
                    student_in["date_of_birth"] = None
            elif not dob_val:
                student_in["date_of_birth"] = None

        if "admission_date" in student_in:
            adm_val = student_in["admission_date"]
            if isinstance(adm_val, str) and adm_val.strip():
                try:
                    student_in["admission_date"] = datetime.fromisoformat(adm_val.replace('Z', '+00:00'))
                except Exception:
                    student_in["admission_date"] = None
            elif not adm_val:
                student_in["admission_date"] = None

        valid_fields = set(Student.model_fields.keys()) - {"id", "revision_id", "user"}
        cleaned_update = {k: v for k, v in student_in.items() if k in valid_fields}

        if cleaned_update:
            try:
                await student.set(cleaned_update)
            except DuplicateKeyError as e:
                if "mobile_number" in str(e):
                    raise HTTPException(status_code=400, detail="Mobile number is already registered to another student.")
                raise HTTPException(status_code=400, detail="Duplicate key error on student update.")

    await student.save()
    return await _format_student(student)

async def delete_student(id: str):
    student = await resolve_student(id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    if not isinstance(student.user, User):
        user_obj = await User.get(student.user.ref.id)
        if user_obj:
            await user_obj.delete()
    elif student.user:
        await student.user.delete()

    # Also clean up any fee payments
    payments = await FeePayment.find(FeePayment.student.id == student.id).to_list()
    for p in payments:
        await p.delete()

    await student.delete()

async def offer_student_discount(id: str, offer_in: dict, current_user: User) -> dict:
    student = await resolve_student(id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    disc_amount = float(offer_in.get("discount_amount") or 0.0)
    if disc_amount <= 0:
        raise HTTPException(status_code=400, detail="Discount amount must be greater than zero")

    disc_reason = offer_in.get("discount_reason") or "Fee Concession"
    curr_total = getattr(student, "total_fees", 0.0)
    curr_orig = getattr(student, "original_fees", 0.0)
    
    if curr_orig > 0:
        orig_fees = curr_orig
    else:
        orig_fees = offer_in.get("original_fees") or curr_total
        if orig_fees <= 0:
            orig_fees = curr_total

    is_super = is_superadmin_user(current_user)
    offered_at = datetime.utcnow()
    offered_by = f"{current_user.full_name} ({current_user.role})"

    recommender = (
        (offer_in.get("discount_recommended_by") and str(offer_in["discount_recommended_by"]).strip())
        or (offer_in.get("recommended_by") and str(offer_in["recommended_by"]).strip())
        or current_user.full_name
    )

    approval_mode = str(
        offer_in.get("discount_approval_mode") or
        offer_in.get("discountApprovalMode") or
        offer_in.get("concession_approval_mode") or
        offer_in.get("concessionApprovalMode") or
        ""
    ).strip().upper()
    is_admin_approved = (
        approval_mode == "ADMIN_APPROVED" or
        bool(offer_in.get("discount_approved_by") or offer_in.get("discountApprovedBy"))
    )

    if is_super:
        disc_status = "APPROVED"
        approved_by = f"{current_user.full_name} (Superadmin)"
        approved_at = offered_at
        final_total = max(0.0, orig_fees - disc_amount)
    elif is_admin_approved and approval_mode != "REQUEST_SUPERADMIN":
        disc_status = "APPROVED"
        approver = (
            offer_in.get("discount_approved_by") or
            offer_in.get("discountApprovedBy") or
            f"{current_user.full_name} (Admin)"
        )
        approved_by = str(approver)
        approved_at = offered_at
        final_total = max(0.0, orig_fees - disc_amount)
    else:
        disc_status = "PENDING"
        approved_by = None
        approved_at = None
        final_total = orig_fees

    student.original_fees = orig_fees
    student.discount_amount = disc_amount
    student.discount_requested_amount = disc_amount
    student.discount_reason = disc_reason
    student.discount_status = disc_status
    student.discount_offered_by = offered_by
    student.discount_recommended_by = recommender
    student.discount_offered_at = offered_at
    student.discount_approved_by = approved_by
    student.discount_approved_at = approved_at
    student.discount_rejection_reason = None
    if is_super or is_admin_approved:
        student.total_fees = final_total
    await student.save()

    # Get student name
    student_name = ""
    if isinstance(student.user, User):
        student_name = student.user.full_name
    elif student.user:
        user_obj = await User.get(student.user.ref.id)
        if user_obj:
            student_name = user_obj.full_name
    if not student_name:
        student_name = getattr(student, "full_name", None) or "Student"

    st_branch = getattr(student, "branch", None) or "Tarabai Park"
    st_batch = getattr(student, "academic_batch", None) or getattr(student, "batch", None) or "General"

    approval = DiscountApproval(
        student_id=str(student.id),
        student_name=student_name,
        roll_number=student.student_id,
        standard=student.standard or "General",
        batch=st_batch,
        branch=st_branch,
        original_fees=orig_fees,
        discount_amount=disc_amount,
        final_fees=max(0.0, orig_fees - disc_amount),
        discount_reason=disc_reason,
        status=disc_status,
        offered_by=offered_by,
        offered_by_email=current_user.email,
        offered_at=offered_at,
        approved_by=approved_by,
        approved_by_email=current_user.email if is_super else None,
        approved_at=approved_at
    )
    await approval.insert()

    return await _format_student(student)

async def approve_student_discount(id: str, current_user: User, payload: dict = None) -> dict:
    if not is_superadmin_user(current_user):
        raise HTTPException(
            status_code=403, 
            detail="Forbidden: Final approval for student discount must be given by the Superadmin."
        )

    student = await resolve_student(id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    disc_amount = float(getattr(student, "discount_amount", 0.0) or getattr(student, "discount_requested_amount", 0.0) or 0.0)
    if payload:
        if "approved_amount" in payload and payload["approved_amount"] is not None and float(payload["approved_amount"]) > 0:
            disc_amount = float(payload["approved_amount"])
        elif "discount_amount" in payload and payload["discount_amount"] is not None and float(payload["discount_amount"]) > 0:
            disc_amount = float(payload["discount_amount"])
        elif "discountAmount" in payload and payload["discountAmount"] is not None and float(payload["discountAmount"]) > 0:
            disc_amount = float(payload["discountAmount"])
        elif "discount_percentage" in payload and float(payload["discount_percentage"]) > 0:
            orig = getattr(student, "original_fees", 0.0) or student.total_fees
            disc_amount = (orig * float(payload["discount_percentage"])) / 100.0

    # Fallback to DiscountApproval record if disc_amount is still 0
    if disc_amount <= 0:
        approval_rec = await DiscountApproval.find(
            DiscountApproval.student_id == str(student.id)
        ).sort("-offered_at").first_or_none()
        if approval_rec and (approval_rec.discount_amount or 0.0) > 0:
            disc_amount = float(approval_rec.discount_amount)

    # Fallback to difference between original_fees and total_fees if present
    if disc_amount <= 0:
        orig = float(getattr(student, "original_fees", 0.0) or 0.0)
        tot = float(getattr(student, "total_fees", 0.0) or 0.0)
        if orig > tot and (orig - tot) > 0:
            disc_amount = orig - tot

    if disc_amount <= 0:
        raise HTTPException(status_code=400, detail="No active discount offer to approve")

    orig_fees = getattr(student, "original_fees", 0.0) or student.total_fees
    student.original_fees = orig_fees
    student.discount_amount = disc_amount
    student.discount_status = "APPROVED"
    student.discount_approved_by = f"{current_user.full_name} (Superadmin)"
    student.discount_approved_at = datetime.utcnow()
    student.concession_approved_by = f"{current_user.full_name} (Superadmin)"
    student.concession_approved_at = student.discount_approved_at
    student.discount_rejection_reason = None
    student.total_fees = max(0.0, orig_fees - disc_amount)
    student.remaining_fees = max(0.0, student.total_fees - (student.paid_fees or 0.0))

    if getattr(student, "admissions", None):
        comb_orig = float(student.original_fees or 0.0)
        for adm in student.admissions:
            adm_orig = float(adm.original_fees or 0.0)
            if comb_orig > 0:
                adm_conc = round((adm_orig / comb_orig) * disc_amount, 2)
            else:
                adm_conc = 0.0
            adm.concession_amount = adm_conc
            adm.final_fees = max(0.0, adm_orig - adm_conc)
            adm.remaining_fees = max(0.0, adm.final_fees - float(adm.paid_fees or 0.0))
            try:
                adm_docs = await Admission.find(Admission.admission_id == adm.admission_id).to_list()
                for d in adm_docs:
                    d.concession_amount = adm_conc
                    d.final_fees = adm.final_fees
                    d.remaining_fees = adm.remaining_fees
                    await d.save()
            except Exception:
                pass

    await student.save()

    # Update or create DiscountApproval record
    existing_approval = await DiscountApproval.find_one(
        DiscountApproval.student_id == str(student.id),
        DiscountApproval.status == "PENDING"
    )
    if existing_approval:
        existing_approval.status = "APPROVED"
        existing_approval.discount_amount = disc_amount
        existing_approval.final_fees = max(0.0, orig_fees - disc_amount)
        existing_approval.approved_by = f"{current_user.full_name} (Superadmin)"
        existing_approval.approved_by_email = current_user.email
        existing_approval.approved_at = datetime.utcnow()
        await existing_approval.save()
    else:
        student_name = ""
        if isinstance(student.user, User):
            student_name = student.user.full_name
        elif student.user:
            u_obj = await User.get(student.user.ref.id)
            if u_obj:
                student_name = u_obj.full_name
        if not student_name:
            student_name = getattr(student, "full_name", None) or "Student"
        st_branch = getattr(student, "branch", None) or "Tarabai Park"
        st_batch = getattr(student, "academic_batch", None) or getattr(student, "batch", None) or "General"
        approval = DiscountApproval(
            student_id=str(student.id),
            student_name=student_name,
            roll_number=student.student_id,
            standard=student.standard or "General",
            batch=st_batch,
            branch=st_branch,
            original_fees=orig_fees,
            discount_amount=disc_amount,
            discount_requested_amount=getattr(student, "discount_requested_amount", disc_amount) or disc_amount,
            final_fees=max(0.0, orig_fees - disc_amount),
            discount_reason=student.discount_reason or "Fee Concession",
            status="APPROVED",
            offered_by=student.discount_offered_by or "Admin",
            offered_at=student.discount_offered_at or datetime.utcnow(),
            approved_by=f"{current_user.full_name} (Superadmin)",
            approved_by_email=current_user.email,
            approved_at=datetime.utcnow()
        )
        await approval.insert()

    return await _format_student(student)

async def convert_student_to_two_year(student_id: str, conversion_in: Any, current_user: User) -> dict:
    student = await resolve_student(student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    user_role = getattr(current_user, "role", "").upper().replace("-", "_")
    if user_role not in ["ADMIN", "SUPER_ADMIN", "SUPERADMIN"]:
        raise HTTPException(status_code=403, detail="Only Admins or Super Admins can convert student admissions")

    is_super = is_superadmin_user(current_user)

    if hasattr(conversion_in, "dict"):
        data = conversion_in.dict()
    elif isinstance(conversion_in, dict):
        data = conversion_in.copy()
    else:
        data = vars(conversion_in)

    current_type = getattr(student, "admission_type", "11th Standard Only") or "11th Standard Only"
    if "two" in current_type.lower() or "11th + 12th" in current_type:
        raise HTTPException(status_code=400, detail="Student is already enrolled under a Two-Year Admission program.")

    current_std = (getattr(student, "standard", "") or "").lower()
    if "12" in current_std and "11" not in current_std:
        raise HTTPException(status_code=400, detail="Only 11th Standard students can be converted to Two-Year Admission.")

    branch = getattr(student, "branch", "Tarabai Park") or "Tarabai Park"
    y1_batch = getattr(student, "academic_batch", None) or getattr(student, "batch", "11th PCM")
    y1_stream = "pcmb" if "pcmb" in y1_batch.lower() else ("pcb" if "pcb" in y1_batch.lower() else "pcm")
    
    y2_academic_batch = data.get("second_year_academic_batch") or f"12th {y1_stream.upper()}"
    y2_academic_year = data.get("second_year_academic_year") or "2026-2027"
    y2_session = data.get("second_year_session") or getattr(student, "session", None)
    y2_batch = data.get("second_year_batch") or f"{y2_academic_batch} {branch}"

    fee_11th = getattr(student, "original_fees", 0.0)
    if fee_11th <= 0:
        fee_11th = await get_fee_for_standard_and_stream(branch, "11th Science", y1_batch)

    fee_12th = await get_fee_for_standard_and_stream(branch, "12th Science", y2_academic_batch)
    combined_original = fee_11th + fee_12th

    conc_type = (data.get("concession_type") or "fixed").lower()
    conc_val = float(data.get("concession_value") or 0.0)
    conc_reason = data.get("concession_reason") or "Two-Year Integrated Package Discount"
    recommender = data.get("recommended_by") or current_user.full_name or "Miss Shilpa (Counselor)"

    if conc_type == "percentage":
        disc_amount = round((combined_original * conc_val) / 100.0, 2)
    elif conc_type == "custom":
        disc_amount = conc_val
    else:
        disc_amount = conc_val

    disc_amount = min(combined_original, max(0.0, disc_amount))
    combined_final = max(0.0, combined_original - disc_amount)
    current_paid = float(getattr(student, "paid_fees", 0.0) or 0.0)
    new_remaining = max(0.0, combined_final - current_paid)

    adm_11th = AdmissionRecord(
        admission_id=f"ADM-{str(student.id)[-6:].upper()}-11TH",
        standard=getattr(student, "standard", "11th Science") or "11th Science",
        academic_year=student.academic_year or "2025-2026",
        batch=getattr(student, "batch", None) or y1_batch,
        academic_batch=y1_batch,
        session=getattr(student, "session", None),
        branch=branch,
        original_fees=combined_original,
        concession_amount=disc_amount,
        final_fees=combined_final,
        paid_fees=current_paid,
        remaining_fees=new_remaining,
        status="Active",
        admission_date=student.admission_date or datetime.utcnow(),
        created_at=datetime.utcnow()
    )

    adm_12th = AdmissionRecord(
        admission_id=f"ADM-{str(student.id)[-6:].upper()}-12TH",
        standard="12th Science",
        academic_year=y2_academic_year,
        batch=y2_batch,
        academic_batch=y2_academic_batch,
        session=y2_session,
        branch=branch,
        original_fees=combined_original,
        concession_amount=disc_amount,
        final_fees=combined_final,
        paid_fees=current_paid,
        remaining_fees=new_remaining,
        status="Upcoming",
        admission_date=datetime.utcnow(),
        created_at=datetime.utcnow()
    )

    student.admission_type = "11th + 12th Standard (Two-Year Admission)"
    student.admissions = [adm_11th, adm_12th]
    student.original_fees = combined_original
    student.discount_amount = disc_amount
    student.discount_requested_amount = disc_amount
    student.discount_reason = conc_reason
    student.concession_type = conc_type
    student.concession_value = conc_val
    student.discount_recommended_by = recommender
    student.discount_offered_by = recommender
    student.discount_offered_at = datetime.utcnow()

    if is_super:
        student.discount_status = "APPROVED"
        student.discount_approved_by = f"{current_user.full_name} (Superadmin)"
        student.discount_approved_at = datetime.utcnow()
        student.concession_approved_by = student.discount_approved_by
        student.concession_approved_at = student.discount_approved_at
        student.total_fees = combined_final
        student.remaining_fees = new_remaining
    else:
        student.discount_status = "PENDING"
        student.discount_approved_by = None
        student.discount_approved_at = None
        student.total_fees = combined_final
        student.remaining_fees = new_remaining

    await student.save()

    for adm in [adm_11th, adm_12th]:
        try:
            adm_doc = Admission(
                admission_id=adm.admission_id,
                student_id=str(student.id),
                student_name=student.full_name,
                roll_number=student.student_id,
                admission_type=student.admission_type,
                standard=adm.standard,
                academic_year=adm.academic_year,
                batch=adm.batch,
                academic_batch=adm.academic_batch,
                session=adm.session,
                branch=adm.branch,
                original_fees=adm.original_fees,
                concession_amount=adm.concession_amount,
                final_fees=adm.final_fees,
                paid_fees=adm.paid_fees,
                remaining_fees=adm.remaining_fees,
                status=adm.status,
                admission_date=adm.admission_date
            )
            await adm_doc.insert()
        except Exception:
            pass

    if disc_amount > 0:
        approval_record = DiscountApproval(
            student_id=str(student.id),
            student_name=student.full_name or "Student",
            roll_number=student.student_id,
            admission_type=student.admission_type,
            standard="11th + 12th Science",
            batch=f"{y1_batch} & {y2_academic_batch}",
            branch=branch,
            original_fees=combined_original,
            discount_amount=disc_amount,
            discount_requested_amount=disc_amount,
            final_fees=combined_final,
            concession_type=conc_type,
            concession_value=conc_val,
            year_wise_breakdown=[adm_11th.dict(), adm_12th.dict()],
            discount_reason=conc_reason,
            status="APPROVED" if is_super else "PENDING",
            offered_by=recommender,
            recommended_by=recommender,
            offered_by_email=current_user.email,
            offered_at=datetime.utcnow(),
            approved_by=f"{current_user.full_name} (Superadmin)" if is_super else None,
            approved_by_email=current_user.email if is_super else None,
            approved_at=datetime.utcnow() if is_super else None
        )
        await approval_record.insert()

    return await _format_student(student)

async def reject_student_discount(id: str, reason: str, current_user: User) -> dict:
    if not is_superadmin_user(current_user):
        raise HTTPException(
            status_code=403, 
            detail="Forbidden: Only Superadmin can reject student discounts."
        )

    student = await resolve_student(id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    student.discount_status = "REJECTED"
    student.discount_rejection_reason = reason or "Rejected by Superadmin"
    if getattr(student, "original_fees", 0.0) > 0:
        student.total_fees = student.original_fees
    student.remaining_fees = max(0.0, student.total_fees - (student.paid_fees or 0.0))
    await student.save()

    existing_approval = await DiscountApproval.find_one(
        DiscountApproval.student_id == str(student.id),
        DiscountApproval.status == "PENDING"
    )
    if existing_approval:
        existing_approval.status = "REJECTED"
        existing_approval.rejection_reason = reason or "Rejected by Superadmin"
        await existing_approval.save()
    else:
        latest_approval = await DiscountApproval.find(
            DiscountApproval.student_id == str(student.id)
        ).sort("-offered_at").first_or_none()
        if latest_approval:
            latest_approval.status = "REJECTED"
            latest_approval.rejection_reason = reason or "Rejected by Superadmin"
            await latest_approval.save()

    return await _format_student(student)

async def get_discount_approvals(status: str = None, branch: str = None) -> list[dict]:
    query = {}
    if status and status.upper() != "ALL":
        query = {"status": status.upper()}
    
    approvals = await DiscountApproval.find(query).sort("-offered_at").to_list()
    res = []
    for a in approvals:
        a_branch = getattr(a, "branch", None) or ""
        a_batch = getattr(a, "batch", None) or ""
        if branch and branch.upper() != "ALL":
            target = branch.lower().strip()
            if "tarabai" in target:
                if "tarabai" not in a_branch.lower() and "tarabai" not in a_batch.lower() and "mangal" in (a_branch + a_batch).lower():
                    continue
            elif "mangal" in target:
                if "mangal" not in a_branch.lower() and "mangal" not in a_batch.lower():
                    continue

        res.append({
            "id": str(a.id),
            "student_id": a.student_id,
            "student_name": a.student_name,
            "roll_number": a.roll_number,
            "standard": a.standard,
            "batch": a_batch or "General",
            "branch": a_branch or "Tarabai Park",
            "original_fees": a.original_fees,
            "discount_amount": a.discount_amount,
            "final_fees": a.final_fees,
            "discount_reason": a.discount_reason,
            "status": a.status,
            "offered_by": a.offered_by,
            "recommended_by": getattr(a, "recommended_by", None) or a.offered_by,
            "offered_by_email": a.offered_by_email,
            "offered_at": a.offered_at.isoformat() if a.offered_at else None,
            "approved_by": a.approved_by,
            "approved_by_email": a.approved_by_email,
            "approved_at": a.approved_at.isoformat() if a.approved_at else None,
            "rejection_reason": a.rejection_reason
        })
    return res


ADMISSION_TERMS_AND_CONDITIONS = [
    "1. Admission is provisional until the parent/guardian verifies all inquiry/registration details and accepts these Terms & Conditions.",
    "2. Course fees paid are non-refundable and non-transferable under any circumstances once the batch commences.",
    "3. Minimum 85% attendance in lectures and weekly/monthly tests is mandatory for academic progression and performance reporting.",
    "4. All core academic & contact records (Name, Batch, Campus, Parent Mobile Numbers, Fee Structure) are strictly read-only on the student portal and can only be modified by Academy Management.",
    "5. Any fee concession/discount is subject to final Superadmin approval and timely payment of remaining installments as per the agreed schedule.",
    "6. Parents consent to receive official SMS, WhatsApp, and in-app notifications regarding attendance, lecture schedules, cancellations, exam results, and fee updates on both Father and Mother mobile numbers.",
    "7. Students must adhere to Shubham Academy's code of conduct, RFID gate discipline, and campus rules at all times."
]


async def _find_student_by_confirmation_token_or_id(token_or_id: str) -> Optional[Student]:
    if not token_or_id:
        return None
    clean = token_or_id.strip()
    student = await Student.find_one({"admission_confirmation_token": clean})
    if student:
        return student
    return await resolve_student(clean)


async def get_admission_confirmation_details(token_or_id: str) -> dict:
    student = await _find_student_by_confirmation_token_or_id(token_or_id)
    if not student:
        raise HTTPException(status_code=404, detail="Admission confirmation record not found or invalid link.")
    formatted = await _format_student(student)
    formatted["terms_and_conditions"] = ADMISSION_TERMS_AND_CONDITIONS
    return formatted


async def accept_admission_confirmation(
    token_or_id: str,
    terms_accepted: bool = False,
    accepted_by: str = "Parent",
    remarks: Optional[str] = None
) -> dict:
    if not terms_accepted:
        raise HTTPException(
            status_code=400,
            detail="Parent must accept the Terms & Conditions to confirm admission."
        )
    student = await _find_student_by_confirmation_token_or_id(token_or_id)
    if not student:
        raise HTTPException(status_code=404, detail="Admission confirmation record not found or invalid link.")

    now = datetime.utcnow()
    student.admission_confirmation_status = "CONFIRMED"
    student.terms_accepted = True
    student.terms_accepted_at = now
    student.parent_confirmed_at = now
    student.parent_confirmed_by = (accepted_by or "Parent").strip()
    if remarks and getattr(student, "inquiry_details", None) is not None:
        details = dict(student.inquiry_details or {})
        details["parent_remarks"] = remarks.strip()
        student.inquiry_details = details

    if getattr(student, "admissions", None):
        updated_adms = []
        for idx, adm in enumerate(student.admissions):
            if getattr(adm, "status", "") == "Pending Parent Confirmation":
                adm.status = "Active" if idx == 0 else "Upcoming"
            updated_adms.append(adm)
        student.admissions = updated_adms

    await student.save()
    formatted = await _format_student(student)
    formatted["terms_and_conditions"] = ADMISSION_TERMS_AND_CONDITIONS
    return formatted
