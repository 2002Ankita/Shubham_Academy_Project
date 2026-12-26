from app.models.fees import FeePayment, FeeStructure, BranchUpiScanner, OfflineFeeRequest, BooksFeePayment
from app.models.student import Student
from app.schemas.fees import (
    FeePaymentCreate, FeeDetailsResponse, FeeStructureCreate, FeeStructureUpdate, PendingFeeResponse,
    BranchUpiScannerCreate, BranchUpiScannerResponse, OfflineFeeRequestCreate, OfflineFeeRequestResponse,
    OfflineFeeRequestVerify, OfflineFeeRequestReject,
    BooksFeePaymentCreate, BooksFeePaymentResponse, BooksFeeDetailsResponse
)
from fastapi import HTTPException
from bson import ObjectId
from typing import Optional
from datetime import datetime, timedelta

def normalize_branch_name(branch_str: Optional[str], fallback_batch: str = "") -> str:
    combined = f"{branch_str or ''} {fallback_batch or ''}".lower()
    if "tarabai" in combined:
        return "Tarabai Park"
    if "mangal" in combined:
        return "Mangalvar Peth"
    return (branch_str or "Tarabai Park").strip()

async def _format_fee_payment(payment: FeePayment) -> dict:
    student_id_str = ""
    student_name = ""
    roll_number = "N/A"
    if isinstance(payment.student, Student):
        student_obj = payment.student
    elif payment.student:
        try:
            student_obj = await Student.get(payment.student.ref.id)
        except Exception:
            student_obj = None
    else:
        student_obj = None

    if student_obj:
        student_id_str = str(student_obj.id)
        roll_number = student_obj.student_id or "N/A"
        if getattr(student_obj, "user", None):
            from app.models.user import User
            user_obj = None
            if isinstance(student_obj.user, User):
                user_obj = student_obj.user
            else:
                try:
                    user_obj = await User.get(student_obj.user.ref.id)
                except Exception:
                    user_obj = None
            if user_obj and getattr(user_obj, "full_name", None):
                student_name = user_obj.full_name
        if not student_name:
            student_name = getattr(student_obj, "full_name", "") or "Student"

    branch_val = getattr(payment, "branch", None) or (getattr(student_obj, "branch", "") if student_obj else "") or ""
    batch_val = getattr(payment, "batch", None) or (getattr(student_obj, "academic_batch", None) or getattr(student_obj, "batch", "") if student_obj else "") or ""
    standard_val = getattr(payment, "standard", None) or (getattr(student_obj, "standard", "") if student_obj else "") or ""
    parent_val = getattr(payment, "parent_name", None) or (getattr(student_obj, "parent_name", "") if student_obj else "") or ""
    firm_code_val = getattr(payment, "firm_code", None) or ""
    firm_name_val = getattr(payment, "firm_name", None) or ""
    pending_val = getattr(student_obj, "remaining_fees", 0.0) if student_obj else 0.0

    return {
        "id": str(payment.id),
        "student_id": student_id_str,
        "student_name": student_name,
        "roll_number": roll_number,
        "parent_name": parent_val,
        "branch": branch_val,
        "batch": batch_val,
        "standard": standard_val,
        "firm_code": firm_code_val,
        "firm_name": firm_name_val,
        "amount_paid": payment.amount_paid or 0.0,
        "payment_method": payment.payment_method or "Cash",
        "transaction_reference": payment.transaction_reference or "N/A",
        "remarks": payment.remarks or "Fee Payment",
        "payment_date": payment.payment_date,
        "original_fees": getattr(student_obj, "original_fees", 0.0) if student_obj else 0.0,
        "total_fees": getattr(student_obj, "total_fees", 0.0) if student_obj else 0.0,
        "pending_fees": pending_val,
        "discount_amount": getattr(student_obj, "discount_amount", 0.0) if student_obj else 0.0,
        "discount_status": getattr(student_obj, "discount_status", "NONE") if student_obj else "NONE",
        "discount_approved_by": getattr(student_obj, "discount_approved_by", None) if student_obj else None,
        "receipt_number": getattr(payment, "receipt_number", None) or f"REC-{str(payment.id)[-6:].upper()}",
        "admission_type": getattr(student_obj, "admission_type", "11th Standard Only") if student_obj else "11th Standard Only",
        "academic_year": getattr(payment, "academic_year", None) or (getattr(student_obj, "academic_year", "2025-2026") if student_obj else "2025-2026"),
        "admission_id": getattr(payment, "admission_id", None),
        "collected_by": getattr(payment, "collected_by", None) or "Academy Admin",
        "cash_paid_by": getattr(payment, "cash_paid_by", None) or "",
        "cash_received_by": getattr(payment, "cash_received_by", None) or "",
        "father_mobile": (getattr(student_obj, "father_mobile", None) or getattr(student_obj, "parent_mobile", None)) if student_obj else None,
        "mother_mobile": getattr(student_obj, "mother_mobile", None) if student_obj else None,
        "parent_mobile": (getattr(student_obj, "parent_mobile", None) or getattr(student_obj, "father_mobile", None)) if student_obj else None,
        "is_fully_paid": pending_val <= 0
    }

DEFAULT_CAMPUS_STRUCTURES = [
    # --- Tarabai Park Campus ---
    {
        "standard": "12th Science",
        "batch": "12th pcm tarabai park",
        "branch": "Tarabai Park",
        "academic_year": "2025-2026",
        "total_fee": 65000.0,
        "installment_amount": 16250.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 10, 30),
        "late_fee": 500.0
    },
    {
        "standard": "12th Science",
        "batch": "12th pcb tarabai park",
        "branch": "Tarabai Park",
        "academic_year": "2025-2026",
        "total_fee": 65000.0,
        "installment_amount": 16250.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 10, 30),
        "late_fee": 500.0
    },
    {
        "standard": "12th Science",
        "batch": "12th pcmb tarabai park",
        "branch": "Tarabai Park",
        "academic_year": "2025-2026",
        "total_fee": 72000.0,
        "installment_amount": 18000.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 10, 30),
        "late_fee": 500.0
    },
    {
        "standard": "11th Science",
        "batch": "11th pcm tarabai park",
        "branch": "Tarabai Park",
        "academic_year": "2025-2026",
        "total_fee": 55000.0,
        "installment_amount": 13750.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 11, 15),
        "late_fee": 500.0
    },
    {
        "standard": "11th Science",
        "batch": "11th pcb tarabai park",
        "branch": "Tarabai Park",
        "academic_year": "2025-2026",
        "total_fee": 55000.0,
        "installment_amount": 13750.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 11, 15),
        "late_fee": 500.0
    },
    {
        "standard": "11th Science",
        "batch": "11th pcmb tarabai park",
        "branch": "Tarabai Park",
        "academic_year": "2025-2026",
        "total_fee": 62000.0,
        "installment_amount": 15500.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 11, 15),
        "late_fee": 500.0
    },
    {
        "standard": "MHT-CET & JEE Target",
        "batch": "Tarabai Park Rankers Batch",
        "branch": "Tarabai Park",
        "academic_year": "2025-2026",
        "total_fee": 45000.0,
        "installment_amount": 15000.0,
        "number_of_installments": 3,
        "due_date": datetime(2026, 11, 1),
        "late_fee": 300.0
    },
    {
        "standard": "NEET Medical Premier",
        "batch": "Tarabai Park Intensive Batch",
        "branch": "Tarabai Park",
        "academic_year": "2025-2026",
        "total_fee": 75000.0,
        "installment_amount": 25000.0,
        "number_of_installments": 3,
        "due_date": datetime(2026, 10, 25),
        "late_fee": 600.0
    },

    # --- Mangalvar Peth Campus ---
    {
        "standard": "12th Science",
        "batch": "12th pcm mangalvar peth",
        "branch": "Mangalvar Peth",
        "academic_year": "2025-2026",
        "total_fee": 60000.0,
        "installment_amount": 15000.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 10, 30),
        "late_fee": 500.0
    },
    {
        "standard": "12th Science",
        "batch": "12th pcb mangalvar peth",
        "branch": "Mangalvar Peth",
        "academic_year": "2025-2026",
        "total_fee": 60000.0,
        "installment_amount": 15000.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 10, 30),
        "late_fee": 500.0
    },
    {
        "standard": "12th Science",
        "batch": "12th pcmb mangalvar peth",
        "branch": "Mangalvar Peth",
        "academic_year": "2025-2026",
        "total_fee": 68000.0,
        "installment_amount": 17000.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 10, 30),
        "late_fee": 500.0
    },
    {
        "standard": "11th Science",
        "batch": "11th pcm mangalvar peth",
        "branch": "Mangalvar Peth",
        "academic_year": "2025-2026",
        "total_fee": 52000.0,
        "installment_amount": 13000.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 11, 15),
        "late_fee": 500.0
    },
    {
        "standard": "11th Science",
        "batch": "11th pcb mangalvar peth",
        "branch": "Mangalvar Peth",
        "academic_year": "2025-2026",
        "total_fee": 52000.0,
        "installment_amount": 13000.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 11, 15),
        "late_fee": 500.0
    },
    {
        "standard": "11th Science",
        "batch": "11th pcmb mangalvar peth",
        "branch": "Mangalvar Peth",
        "academic_year": "2025-2026",
        "total_fee": 58000.0,
        "installment_amount": 14500.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 11, 15),
        "late_fee": 500.0
    },
    {
        "standard": "10th SSC Foundation",
        "batch": "Mangalvar Peth Morning Batch",
        "branch": "Mangalvar Peth",
        "academic_year": "2025-2026",
        "total_fee": 38000.0,
        "installment_amount": 9500.0,
        "number_of_installments": 4,
        "due_date": datetime(2026, 12, 5),
        "late_fee": 250.0
    },
    {
        "standard": "MHT-CET Crash Course",
        "batch": "Mangalvar Peth Fast Track",
        "branch": "Mangalvar Peth",
        "academic_year": "2025-2026",
        "total_fee": 35000.0,
        "installment_amount": 17500.0,
        "number_of_installments": 2,
        "due_date": datetime(2026, 11, 10),
        "late_fee": 300.0
    }
]

async def seed_default_fee_structures() -> dict:
    count_added = 0
    count_updated = 0
    for item in DEFAULT_CAMPUS_STRUCTURES:
        existing = await FeeStructure.find_one(
            FeeStructure.batch == item["batch"],
            FeeStructure.branch == item["branch"]
        )
        if not existing:
            # Also try case-insensitive check
            existing = await FeeStructure.find_one(
                FeeStructure.batch == item["batch"]
            )
        if not existing:
            new_s = FeeStructure(**item)
            await new_s.insert()
            count_added += 1
        else:
            # Ensure branch and total fee are up to date
            existing.branch = item["branch"]
            existing.total_fee = item["total_fee"]
            existing.installment_amount = item["installment_amount"]
            existing.number_of_installments = item["number_of_installments"]
            existing.standard = item["standard"]
            existing.academic_year = item["academic_year"]
            existing.due_date = item["due_date"]
            existing.late_fee = item["late_fee"]
            await existing.save()
            count_updated += 1

    return {
        "success": True,
        "message": f"Seeded fee structures: {count_added} created, {count_updated} refreshed for Tarabai Park & Mangalwar Peth campuses.",
        "added": count_added,
        "updated": count_updated
    }

async def create_fee_structure(structure_in: FeeStructureCreate) -> dict:
    payload = structure_in.dict()
    payload["branch"] = normalize_branch_name(payload.get("branch"), payload.get("batch", ""))
    structure = FeeStructure(**payload)
    await structure.insert()
    res = payload
    res["id"] = str(structure.id)
    return res

async def get_fee_structures(branch: Optional[str] = None) -> list[dict]:
    structures = await FeeStructure.find_all().to_list()
    # If no structures exist in DB yet, auto-seed defaults for both campuses
    if not structures:
        await seed_default_fee_structures()
        structures = await FeeStructure.find_all().to_list()

    res = []
    for s in structures:
        d = s.dict()
        d["id"] = str(s.id)
        # Filter by branch if requested
        if branch and str(branch).upper() != "ALL":
            target = str(branch).lower().strip()
            s_branch = (d.get("branch") or "").lower().strip()
            s_batch = (d.get("batch") or "").lower().strip()
            if "tarabai" in target:
                if "tarabai" not in s_branch and "tarabai" not in s_batch:
                    continue
            elif "mangal" in target:
                if "mangal" not in s_branch and "mangal" not in s_batch:
                    continue
            elif target not in s_branch and s_branch not in target:
                continue
        res.append(d)
    return res

async def update_fee_structure(structure_id: str, structure_in: FeeStructureUpdate) -> dict:
    structure = None
    if ObjectId.is_valid(structure_id):
        structure = await FeeStructure.get(ObjectId(structure_id))
    if not structure:
        try:
            structure = await FeeStructure.get(structure_id)
        except Exception:
            pass
    if not structure:
        raise HTTPException(status_code=404, detail="Fee structure not found")

    update_data = {k: v for k, v in structure_in.dict().items() if v is not None}
    if "branch" in update_data:
        update_data["branch"] = normalize_branch_name(update_data["branch"], update_data.get("batch", getattr(structure, "batch", "")))

    # Recalculate installment amount if total_fee or number_of_installments changed
    total_fee = update_data.get("total_fee", getattr(structure, "total_fee", 0.0))
    installments = update_data.get("number_of_installments", getattr(structure, "number_of_installments", 1))
    if installments > 0 and "installment_amount" not in update_data:
        update_data["installment_amount"] = round(total_fee / installments, 2)

    for k, v in update_data.items():
        setattr(structure, k, v)

    await structure.save()
    res = structure.dict()
    res["id"] = str(structure.id)
    return res

async def delete_fee_structure(structure_id: str) -> dict:
    structure = None
    if ObjectId.is_valid(structure_id):
        structure = await FeeStructure.get(ObjectId(structure_id))
    if not structure:
        raise HTTPException(status_code=404, detail="Fee structure not found")

    await structure.delete()
    return {"success": True, "message": "Fee structure deleted successfully"}

async def _lookup_student_fee(student: Student, struct_list: list = None) -> float:
    # 1. If original_fees is stored, calculate dynamically based on discount approval status
    disc_status = getattr(student, 'discount_status', 'NONE') or 'NONE'
    disc_amount = float(getattr(student, 'discount_amount', 0.0) or 0.0)
    orig_fees = float(getattr(student, 'original_fees', 0.0) or 0.0)
    custom_total = float(getattr(student, 'total_fees', 0.0) or 0.0)

    if orig_fees > 0:
        if disc_status == "APPROVED" and disc_amount > 0:
            return max(0.0, orig_fees - disc_amount)
        if custom_total > 0:
            return custom_total
        return orig_fees

    if custom_total > 0:
        if disc_status == "APPROVED" and disc_amount > 0 and custom_total > disc_amount:
            return max(0.0, custom_total - disc_amount)
        return custom_total

    if struct_list is None:
        struct_list = await FeeStructure.find_all().to_list()

    student_branch = normalize_branch_name(getattr(student, "branch", ""), getattr(student, "batch", ""))
    student_batch = (getattr(student, "academic_batch", "") or getattr(student, "batch", "") or "").strip().lower()
    student_standard = (getattr(student, "standard", "") or "").strip().lower()
    student_year = (getattr(student, "academic_year", "") or "").strip()

    # Determine stream: pcmb, pcb, pcm
    stream = ""
    if "pcmb" in student_batch:
        stream = "pcmb"
    elif "pcb" in student_batch:
        stream = "pcb"
    elif "pcm" in student_batch:
        stream = "pcm"

    # Match stream specifically if available
    if stream:
        for s in struct_list:
            s_b = (s.batch or "").strip().lower()
            if s.branch == student_branch and (student_standard in s.standard.strip().lower() or not student_standard):
                if stream == "pcmb" and "pcmb" in s_b:
                    return float(s.total_fee)
                elif stream == "pcm" and "pcm" in s_b and "pcmb" not in s_b:
                    return float(s.total_fee)
                elif stream == "pcb" and "pcb" in s_b and "pcmb" not in s_b:
                    return float(s.total_fee)

    # 1. Exact match (standard, batch, branch, academic_year)
    for s in struct_list:
        if s.standard.strip().lower() == student_standard and s.batch.strip().lower() == student_batch and s.branch == student_branch and s.academic_year == student_year:
            return float(s.total_fee)

    # 2. Match standard, batch, and branch
    for s in struct_list:
        if s.standard.strip().lower() == student_standard and s.batch.strip().lower() == student_batch and s.branch == student_branch:
            return float(s.total_fee)

    # 3. Match batch and branch
    for s in struct_list:
        if s.batch.strip().lower() == student_batch and s.branch == student_branch:
            return float(s.total_fee)

    # 4. Match standard and branch
    for s in struct_list:
        if s.standard.strip().lower() == student_standard and s.branch == student_branch:
            return float(s.total_fee)

    # 5. Any match for the campus branch
    for s in struct_list:
        if s.branch == student_branch:
            return float(s.total_fee)

    return 55000.0

async def add_fee_payment(payment_in: FeePaymentCreate, current_user=None) -> dict:
    from app.services.student_service import resolve_student, student_matches_branch, student_matches_standard
    student = await resolve_student(payment_in.student_id)
    
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    if getattr(payment_in, 'branch', None):
        if not student_matches_branch(student, payment_in.branch):
            raise HTTPException(status_code=400, detail=f"Student does not belong to branch: {payment_in.branch}")
    if getattr(payment_in, 'standard', None):
        if not student_matches_standard(student, payment_in.standard):
            raise HTTPException(status_code=400, detail=f"Student does not belong to standard: {payment_in.standard}")
        
    # Update total fees if an override was provided in the UI
    if getattr(payment_in, 'total_course_fees_override', None) is not None and payment_in.total_course_fees_override > 0:
        student.total_fees = payment_in.total_course_fees_override
        student.original_fees = payment_in.total_course_fees_override
        await student.save()

    total_fees = await _lookup_student_fee(student)
    existing_payments = await FeePayment.find(FeePayment.student.id == student.id).to_list()
    total_paid_so_far = sum(p.amount_paid for p in existing_payments)
    current_pending = max(0.0, total_fees - total_paid_so_far)

    if current_pending <= 0:
        raise HTTPException(
            status_code=400,
            detail="Student course fees are already fully cleared. No pending balance remains."
        )

    if payment_in.amount_paid > current_pending:
        raise HTTPException(
            status_code=400,
            detail=f"Payment amount (₹{payment_in.amount_paid:,.0f}) cannot exceed current outstanding balance (₹{current_pending:,.0f})."
        )

    # Prevent duplicate payment entries by checking non-generic transaction references
    raw_tx_ref = (payment_in.transaction_reference or "").strip()
    if raw_tx_ref and raw_tx_ref.upper() not in ["N/A", "CASH", "DIRECT", "OFFLINE", ""]:
        existing_tx = await FeePayment.find_one(
            FeePayment.student.id == student.id,
            FeePayment.transaction_reference == raw_tx_ref
        )
        if existing_tx:
            raise HTTPException(
                status_code=400,
                detail=f"Duplicate payment entry detected: Reference '{raw_tx_ref}' was already recorded on {existing_tx.payment_date.strftime('%d-%m-%Y')}."
            )

    # Combined single course fee allocation
    target_adm_id = getattr(payment_in, "admission_id", None)
    target_std = getattr(payment_in, "standard", None)
    target_year = getattr(payment_in, "academic_year", None)

    if not target_adm_id and getattr(student, "admissions", None) and len(student.admissions) > 0:
        target_adm_id = student.admissions[0].admission_id
        target_std = student.admissions[0].standard
        target_year = student.admissions[0].academic_year

    # Resolve actual firm receiving the payment (mandatory when enforce_firm=True)
    from app.core.firms import resolve_firm, normalize_branch_canonical
    enforce_firm = bool(getattr(payment_in, "enforce_firm", False))
    req_firm_code = getattr(payment_in, "firm_code", None)
    req_firm_name = getattr(payment_in, "firm_name", None)

    resolved_firm = resolve_firm(
        firm_code=req_firm_code,
        firm_name=req_firm_name,
        branch=getattr(payment_in, "branch", None) or getattr(student, "branch", None),
        standard=getattr(payment_in, "standard", None) or getattr(student, "standard", None),
        session=getattr(student, "session", None),
        account_type=getattr(student, "center_type", None) or getattr(student, "institution_name", None),
        allow_fallback=not enforce_firm,
    )
    if enforce_firm and not resolved_firm:
        raise HTTPException(
            status_code=400,
            detail="Firm selection is mandatory. Please select the Receiving Firm for this fee payment."
        )
    if req_firm_code and not resolve_firm(firm_code=req_firm_code, allow_fallback=False):
        raise HTTPException(status_code=400, detail=f"Invalid firm selected: {req_firm_code}")

    if current_user and resolved_firm:
        user_role = (getattr(current_user, "role", "") or "").upper().replace("-", "_")
        user_branch_canon = normalize_branch_canonical(getattr(current_user, "branch", None))
        if user_role == "ADMIN" and user_branch_canon:
            if normalize_branch_canonical(resolved_firm["branch"]) != user_branch_canon:
                raise HTTPException(
                    status_code=403,
                    detail=f"Strict Branch Policy: {user_branch_canon} Admin cannot record fees under {resolved_firm['display_name']}."
                )

    receipt_no = getattr(payment_in, "receipt_number", None) or f"REC-{datetime.utcnow().strftime('%Y%m%d%H%M%S')}"
    actual_branch = (
        normalize_branch_canonical(getattr(payment_in, "branch", None))
        or (resolved_firm["branch"] if resolved_firm else None)
        or getattr(student, "branch", "Tarabai Park")
    )
    actual_batch = (
        getattr(payment_in, "batch", None)
        or getattr(student, "academic_batch", None)
        or getattr(student, "batch", None)
        or ""
    )
    actual_parent = getattr(payment_in, "parent_name", None) or getattr(student, "parent_name", None) or ""
    pay_dt = getattr(payment_in, "payment_date", None) or datetime.utcnow()
    is_cash = "cash" in str(payment_in.payment_method or "").lower()
    cash_paid_by_val = (getattr(payment_in, "cash_paid_by", None) or "").strip() if is_cash else None
    cash_received_by_val = (getattr(payment_in, "cash_received_by", None) or "").strip() if is_cash else None
    if is_cash and not cash_received_by_val:
        cash_received_by_val = getattr(payment_in, "collected_by", None) or (
            getattr(current_user, "full_name", None) if current_user else None
        ) or "Academy Admin"

    student_reg_firm = resolve_firm(
        firm_name=getattr(student, "center_type", None) or getattr(student, "institution_name", None),
        branch=getattr(student, "branch", None),
        standard=getattr(student, "standard", None),
        session=getattr(student, "session", None),
        account_type=getattr(student, "center_type", None) or getattr(student, "institution_name", None),
        allow_fallback=True,
    )
    existing_stu_payments = await FeePayment.find(FeePayment.student.id == student.id).to_list()
    tx_ref_clean = str(payment_in.transaction_reference or "").strip()
    if (
        not is_cash
        and tx_ref_clean
        and tx_ref_clean.upper() not in ("N/A", "NA", "NONE", "--", "-", "ONLINE", "UPI", "CASH")
    ):
        dup = await FeePayment.find_one(FeePayment.transaction_reference == tx_ref_clean)
        if dup and str(getattr(dup, "payment_status", "SUCCESS") or "SUCCESS").upper() == "SUCCESS":
            raise HTTPException(
                status_code=409,
                detail=f"Duplicate payment prevented: Transaction reference '{tx_ref_clean}' is already recorded (Receipt: {getattr(dup, 'receipt_number', '')})."
            )

    installment_no = len([
        ep for ep in existing_stu_payments
        if str(getattr(ep, "payment_status", "SUCCESS") or "SUCCESS").upper() == "SUCCESS"
        and str(getattr(ep, "transaction_type", "FEE_COLLECTION") or "FEE_COLLECTION").upper() == "FEE_COLLECTION"
    ]) + 1

    payment = FeePayment(
        student=student,
        amount_paid=payment_in.amount_paid,
        payment_method=payment_in.payment_method,
        transaction_reference=payment_in.transaction_reference,
        remarks=payment_in.remarks,
        admission_id=target_adm_id,
        standard=target_std or getattr(student, "standard", None),
        academic_year=target_year or getattr(student, "academic_year", "2025-2026"),
        receipt_number=receipt_no,
        branch=actual_branch,
        batch=actual_batch,
        parent_name=actual_parent,
        firm_code=resolved_firm["firm_code"] if resolved_firm else None,
        firm_name=resolved_firm["display_name"] if resolved_firm else None,
        registered_firm_code=student_reg_firm["firm_code"] if student_reg_firm else None,
        registered_firm_name=student_reg_firm["display_name"] if student_reg_firm else None,
        installment_number=installment_no,
        payment_status="SUCCESS",
        transaction_type="FEE_COLLECTION",
        collected_by=cash_received_by_val or getattr(payment_in, "collected_by", None) or "Academy Admin",
        cash_paid_by=cash_paid_by_val,
        cash_received_by=cash_received_by_val,
        payment_date=pay_dt
    )
    await payment.insert()
    
    res = await _format_fee_payment(payment)
    
    all_payments = await FeePayment.find(FeePayment.student.id == student.id).to_list()
    def _net_payment_amt(p_doc):
        st = str(getattr(p_doc, "payment_status", "SUCCESS") or "SUCCESS").upper()
        tt = str(getattr(p_doc, "transaction_type", "FEE_COLLECTION") or "FEE_COLLECTION").upper()
        amt_v = float(getattr(p_doc, "amount_paid", 0.0) or 0.0)
        if st in ("CANCELLED", "CANCELED", "VOID", "FAILED", "REJECTED", "PENDING"):
            return 0.0
        if st in ("REFUND", "REFUNDED", "REVERSED", "REVERSAL") or tt in ("FEE_REFUND", "REFUND", "REVERSAL"):
            return -abs(amt_v)
        return amt_v
    new_total_paid = max(0.0, sum(_net_payment_amt(p) for p in all_payments))
    new_pending = max(0.0, total_fees - new_total_paid)
    
    # Sync student record paid_fees and remaining_fees
    student.paid_fees = new_total_paid
    student.remaining_fees = new_pending
    student.total_fees = total_fees

    # Sync linked admissions with single combined fee status
    if getattr(student, "admissions", None):
        for adm in student.admissions:
            adm.paid_fees = new_total_paid
            adm.remaining_fees = new_pending
            adm.final_fees = total_fees
            adm.original_fees = getattr(student, "original_fees", total_fees) or total_fees
            adm.concession_amount = getattr(student, "discount_amount", 0.0) or 0.0
            try:
                from app.models.admission import Admission
                adm_doc = await Admission.find_one(Admission.admission_id == adm.admission_id)
                if adm_doc:
                    adm_doc.paid_fees = new_total_paid
                    adm_doc.remaining_fees = new_pending
                    adm_doc.final_fees = total_fees
                    adm_doc.original_fees = adm.original_fees
                    adm_doc.concession_amount = adm.concession_amount
                    await adm_doc.save()
            except Exception:
                pass

    await student.save()

    # Automatic Fee Collection Notification dispatched directly to Super Admin
    try:
        from app.models.notices import Notice
        from app.models.user import User

        student_name = "Student"
        if student.user:
            if hasattr(student.user, "full_name") and student.user.full_name:
                student_name = student.user.full_name
            else:
                try:
                    u_id = student.user.ref.id if hasattr(student.user, "ref") and student.user.ref else getattr(student.user, "id", None)
                    if u_id:
                        user_obj = await User.get(u_id)
                        if user_obj:
                            student_name = user_obj.full_name
                except Exception:
                    pass
        if student_name == "Student":
            student_name = getattr(student, "full_name", "") or getattr(student, "name", "Student")

        student_batch = getattr(student, "batch", None) or getattr(student, "academic_batch", None) or payment.standard or "Science"
        super_users = await User.find(User.role == "super_admin").to_list()
        if not super_users:
            super_users = await User.find(User.role == "admin").to_list()
        creator = super_users[0] if super_users else None

        notice = Notice(
            title=f"💰 Fee Collected: ₹{payment_in.amount_paid:,.2f} - {student_name} ({student_batch})",
            content=(
                f"Fee payment of ₹{payment_in.amount_paid:,.2f} successfully collected from {student_name} "
                f"({student_batch}). Branch: {payment.branch}. Mode: {payment.payment_method}. "
                f"Receipt No: {receipt_no}. Remaining Dues: ₹{new_pending:,.2f}."
            ),
            target_audiences=["SUPER_ADMIN", "ADMIN"],
            category="Fees & Accounts",
            priority="High",
            branch=payment.branch,
            batch=student_batch,
            standard=payment.standard,
            created_by=creator
        )
        await notice.insert()
        print(f"[Fee Notification] Successfully notified Super Admin of ₹{payment_in.amount_paid} fee collection for {student_name} ({payment.branch})")
    except Exception as notify_err:
        print("Fee collection notice dispatch warning:", notify_err)

    # Automatic Full Fee Payment Confirmation WhatsApp (Template 56393) when balance reaches 0
    full_fee_wa_status = None
    if new_pending <= 0 and total_fees > 0:
        try:
            from app.services.notification_service import notification_service
            if notification_service.fast2sms_api_key:
                parent_nums = notification_service.collect_student_parent_numbers(student)
                if parent_nums:
                    s_name = getattr(student, "full_name", None) or getattr(student, "name", None)
                    if not s_name and getattr(student, "user", None):
                        try:
                            from app.models.user import User
                            u_id = student.user.ref.id if hasattr(student.user, "ref") and student.user.ref else getattr(student.user, "id", None)
                            if u_id:
                                u_doc = await User.get(u_id)
                                if u_doc:
                                    s_name = u_doc.full_name
                        except Exception:
                            pass
                    pay_dt = getattr(payment, "payment_date", None) or datetime.now()
                    pay_dt_str = pay_dt.strftime("%d %B %Y") if hasattr(pay_dt, "strftime") else str(pay_dt)
                    wa_res = await notification_service.send_full_fee_payment_confirmation_whatsapp(
                        numbers=parent_nums,
                        student_name=s_name or getattr(student, "student_id", "Student"),
                        branch=payment.branch or getattr(student, "branch", "Tarabai Park") or "Tarabai Park",
                        standard=payment.standard or getattr(student, "standard", "Science") or "Science",
                        batch=getattr(student, "academic_batch", None) or getattr(student, "batch", None) or payment.standard or "Science",
                        total_fees=total_fees,
                        payment_date=pay_dt_str,
                        payment_mode=payment.payment_method or "Online",
                    )
                    full_fee_wa_status = wa_res.get("status")
        except Exception as wa_err:
            print("Full fee payment WhatsApp confirmation warning:", wa_err)

    res["total_fees"] = total_fees
    res["pending_fees"] = new_pending
    res["cumulative_paid"] = new_total_paid
    res["current_pending_fees"] = new_pending
    res["original_fees"] = getattr(student, "original_fees", 0.0) or total_fees
    res["discount_amount"] = getattr(student, "discount_amount", 0.0) or 0.0
    res["discount_status"] = getattr(student, "discount_status", "NONE") or "NONE"
    res["discount_approved_by"] = getattr(student, "discount_approved_by", None)
    res["is_fully_paid"] = new_pending <= 0
    if full_fee_wa_status:
        res["full_fee_whatsapp_status"] = full_fee_wa_status
    return res

async def get_all_fee_payments(
    student_id: Optional[str] = None,
    branch: Optional[str] = None,
    standard: Optional[str] = None
) -> list[dict]:
    from app.services.student_service import student_matches_branch, student_matches_standard
    structures = await FeeStructure.find_all().to_list()
    payments = await FeePayment.find_all().to_list()
    
    # Resolve student references
    for p in payments:
        if not isinstance(p.student, Student):
            try:
                student_obj = await Student.get(p.student.ref.id)
                p.student = student_obj
            except Exception:
                p.student = None

    # Group payments by student ID (skipping orphan payments or invalid amounts)
    student_payments_map = {}
    for p in payments:
        if not p.student:
            continue
        if p.amount_paid is None or p.amount_paid <= 0:
            continue

        s_id = str(p.student.id)
        if student_id:
            raw_s_id = str(getattr(p.student, "student_id", ""))
            if s_id != student_id and raw_s_id != student_id:
                continue
        if branch and not student_matches_branch(p.student, branch):
            continue
        if standard and not student_matches_standard(p.student, standard):
            continue

        if s_id not in student_payments_map:
            student_payments_map[s_id] = []
        student_payments_map[s_id].append(p)

    res = []
    # For each student, sort payments chronologically and calculate running balance
    for s_id, s_payments in student_payments_map.items():
        # Sort payments chronologically by creation timestamp / payment_date
        s_payments.sort(key=lambda p: (getattr(p.id, "generation_time", None) or p.payment_date or datetime.min, str(p.id)))
        
        student_obj = s_payments[0].student if s_payments else None
        total_fees = 0.0
        if student_obj:
            total_fees = await _lookup_student_fee(student_obj, structures)
        
        total_student_paid = sum(p.amount_paid for p in s_payments)
        current_overall_pending = max(0.0, total_fees - total_student_paid)

        running_paid = 0.0
        for p in s_payments:
            running_paid += p.amount_paid
            pending_after_this_payment = max(0.0, total_fees - running_paid)

            formatted = await _format_fee_payment(p)
            if student_obj:
                formatted["original_fees"] = getattr(student_obj, "original_fees", 0.0) or total_fees
                formatted["discount_amount"] = getattr(student_obj, "discount_amount", 0.0) or 0.0
                formatted["discount_status"] = getattr(student_obj, "discount_status", "NONE") or "NONE"
                formatted["discount_approved_by"] = getattr(student_obj, "discount_approved_by", None)
                formatted["branch"] = getattr(p, "branch", None) or getattr(student_obj, "branch", "") or ""
                formatted["batch"] = getattr(student_obj, "batch", "") or ""
                formatted["standard"] = getattr(p, "standard", None) or getattr(student_obj, "standard", "") or ""

            formatted["total_fees"] = total_fees
            formatted["pending_fees"] = pending_after_this_payment
            formatted["cumulative_paid"] = running_paid
            formatted["current_pending_fees"] = current_overall_pending
            res.append(formatted)
        
    return res

async def get_fee_details(
    student_id: str,
    branch: Optional[str] = None,
    standard: Optional[str] = None
) -> FeeDetailsResponse:
    from app.services.student_service import resolve_student, student_matches_branch, student_matches_standard
    student = await resolve_student(student_id)
        
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    if branch and not student_matches_branch(student, branch):
        raise HTTPException(status_code=400, detail=f"Student does not belong to selected branch: {branch}")
    if standard and not student_matches_standard(student, standard):
        raise HTTPException(status_code=400, detail=f"Student does not belong to selected standard: {standard}")
        
    # Get all payments
    payments = await FeePayment.find(FeePayment.student.id == student.id).to_list()
    if payments:
        total_paid = sum(p.amount_paid for p in payments)
    else:
        total_paid = float(getattr(student, "paid_fees", 0.0) or 0.0)
    
    total_fees = await _lookup_student_fee(student)
    orig_fees = float(getattr(student, "original_fees", 0.0) or 0.0)
    if orig_fees <= 0:
        orig_fees = total_fees
        student.original_fees = orig_fees

    pending_fees = max(0.0, total_fees - total_paid)

    # Sync student record in database so student dashboard and reports are always consistent
    if student.total_fees != total_fees or student.paid_fees != total_paid or student.remaining_fees != pending_fees:
        student.total_fees = total_fees
        student.paid_fees = total_paid
        student.remaining_fees = pending_fees
        await student.save()

    # Determine student name and roll number
    stu_name = getattr(student, "full_name", "") or ""
    if not stu_name and student.user:
        if isinstance(student.user, User):
            stu_name = student.user.full_name
        else:
            try:
                u_obj = await User.get(student.user.ref.id)
                if u_obj:
                    stu_name = u_obj.full_name
            except Exception:
                pass

    roll_no = getattr(student, "student_id", "") or ""
    
    return FeeDetailsResponse(
        student_id=str(student.id),
        total_fees=total_fees,
        amount_paid=total_paid,
        pending_fees=pending_fees,
        student_name=stu_name,
        roll_number=roll_no,
        original_fees=orig_fees,
        discount_amount=getattr(student, "discount_amount", 0.0) or 0.0,
        discount_reason=getattr(student, "discount_reason", None),
        discount_status=getattr(student, "discount_status", "NONE") or "NONE",
        discount_offered_by=getattr(student, "discount_offered_by", None),
        discount_approved_by=getattr(student, "discount_approved_by", None),
        discount_approved_at=getattr(student, "discount_approved_at", None),
        admission_type=getattr(student, "admission_type", "11th Standard Only") or "11th Standard Only",
        admissions=[
            a.dict() if hasattr(a, "dict") else (a if isinstance(a, dict) else vars(a))
            for a in (getattr(student, "admissions", None) or [])
        ],
        concession_type=getattr(student, "concession_type", "fixed") or "fixed",
        concession_value=getattr(student, "concession_value", getattr(student, "discount_amount", 0.0)) or 0.0
    )

async def get_pending_fees(
    branch: Optional[str] = None,
    standard: Optional[str] = None,
    academic_year: Optional[str] = None,
    month: Optional[str] = None
) -> list[PendingFeeResponse]:
    students = await Student.find_all().to_list()
    structures = await FeeStructure.find_all().to_list()
    payments = await FeePayment.find_all().to_list()

    import re
    from datetime import datetime

    # Resolve Academic Year date range
    ay_start_dt = None
    ay_end_dt = None
    if academic_year and academic_year.upper() not in ["ALL", "ALL YEARS", "LIFETIME"]:
        ay_match = re.match(r"^(\d{4})-(\d{4})$", academic_year.strip())
        if ay_match:
            y1 = int(ay_match.group(1))
            y2 = int(ay_match.group(2))
            ay_start_dt = datetime(y1, 4, 1)
            ay_end_dt = datetime(y2, 4, 1)
        else:
            single_match = re.match(r"^(\d{4})$", academic_year.strip())
            if single_match:
                sy = int(single_match.group(1))
                ay_start_dt = datetime(sy, 1, 1)
                ay_end_dt = datetime(sy + 1, 1, 1)

    # Resolve Month date range
    month_start_dt = None
    month_end_dt = None
    if month and month.upper() not in ["ALL", "FULL YEAR", "YEARLY"]:
        try:
            m_dt = datetime.strptime(month.strip(), "%B %Y")
            month_start_dt = datetime(m_dt.year, m_dt.month, 1)
            month_end_dt = datetime(m_dt.year + 1, 1, 1) if m_dt.month == 12 else datetime(m_dt.year, m_dt.month + 1, 1)
        except Exception:
            month_start_dt = None
            month_end_dt = None

    paid_map = {}
    for p in payments:
        p_dt = getattr(p, "payment_date", None)
        # If filtering for a specific month, only consider payments recorded on or before that month
        if month_end_dt and p_dt and p_dt >= month_end_dt:
            continue
        if ay_end_dt and p_dt and p_dt >= ay_end_dt and not month_end_dt:
            continue

        s_id = None
        try:
            if hasattr(p, "student") and p.student:
                if hasattr(p.student, "ref") and p.student.ref and hasattr(p.student.ref, "id"):
                    s_id = str(p.student.ref.id)
                elif hasattr(p.student, "id"):
                    s_id = str(p.student.id)
                else:
                    s_id = str(p.student)
        except Exception:
            pass
        if s_id:
            paid_map[s_id] = paid_map.get(s_id, 0.0) + float(p.amount_paid or 0.0)

    pending_list = []
    for student in students:
        if branch and str(branch).upper() != "ALL":
            from app.services.student_service import student_matches_branch
            if not student_matches_branch(student, branch):
                continue

        # Academic Year filtering (Synchronized with Accounts module)
        if academic_year and academic_year.upper() not in ["ALL", "ALL YEARS", "LIFETIME"]:
            s_ay = getattr(student, "academic_year", None)
            adm = getattr(student, "admission_date", None)
            curr_ay = academic_year.strip()
            if s_ay == curr_ay:
                pass
            elif curr_ay in ["2026-2027", "2025-2026"]:
                if not s_ay or (adm and datetime(2026, 4, 1) <= adm < datetime(2027, 4, 1)):
                    pass
                else:
                    continue
            elif ay_start_dt and ay_end_dt and adm and ay_start_dt <= adm < ay_end_dt:
                pass
            elif not s_ay and not adm:
                pass
            else:
                continue

        if standard and str(standard).upper() != "ALL":
            std_clean = str(standard).lower()
            is_11 = "11" in std_clean
            is_12 = "12" in std_clean
            s_std = (student.standard or "").lower()
            s_batch = (student.batch or "").lower()
            s_acad = (getattr(student, "academic_batch", "") or "").lower()
            if is_11 and not ("11" in s_std or "11" in s_batch or "11" in s_acad):
                continue
            if is_12 and not ("12" in s_std or "12" in s_batch or "12" in s_acad):
                continue

        total_fees = await _lookup_student_fee(student, structures)
        # Determine actual amount paid up to the filtered period
        calc_paid = paid_map.get(str(student.id), 0.0)
        doc_paid = float(getattr(student, "paid_fees", 0.0) or 0.0)
        amount_paid = calc_paid if (month_end_dt or ay_end_dt) else max(calc_paid, doc_paid)

        # Check if student's remaining fees are explicitly cleared
        doc_remaining = getattr(student, "remaining_fees", None)
        if not month_end_dt and not ay_end_dt and doc_remaining is not None and float(doc_remaining) <= 0 and amount_paid > 0:
            pending_fees = 0.0
        else:
            pending_fees = max(0.0, total_fees - amount_paid)
        
        # Sync student remaining and paid fees in database if out of sync
        if student.paid_fees != amount_paid or student.remaining_fees != pending_fees or student.total_fees != total_fees:
            try:
                student.paid_fees = amount_paid
                student.remaining_fees = pending_fees
                student.total_fees = total_fees
                await student.save()
            except Exception:
                pass
        
        if pending_fees > 0:
            student_name = ""
            if student.user:
                if hasattr(student.user, "full_name"):
                    student_name = student.user.full_name
                else:
                    try:
                        from app.models.user import User
                        u_id = student.user.ref.id if hasattr(student.user, "ref") and student.user.ref else getattr(student.user, "id", None)
                        if u_id:
                            user_obj = await User.get(u_id)
                            if user_obj:
                                student_name = user_obj.full_name
                    except Exception:
                        pass
            if not student_name:
                student_name = getattr(student, "full_name", "") or getattr(student, "name", "") or "Student"
            
            raw_roll = getattr(student, "student_id", None) or getattr(student, "roll_number", None) or str(student.id)[-6:]
            pending_list.append(PendingFeeResponse(
                student_id=str(student.id),
                student_name=student_name,
                standard=student.standard or "12th Science",
                batch=student.batch or "General",
                branch=normalize_branch_name(student.branch, student.batch),
                total_fees=total_fees,
                amount_paid=amount_paid,
                pending_fees=pending_fees,
                roll_number=str(raw_roll)
            ))
            
    return pending_list

DEFAULT_BRANCH_SCANNERS = {
    "Tarabai Park": {
        "branch": "Tarabai Park",
        "upi_id": "shubham.tarabaipark@upi",
        "account_name": "Shubham Academy - Tarabai Park Campus",
        "bank_name": "HDFC Bank (Tarabai Park, Kolhapur)",
        "account_number": "50200088921045",
        "ifsc_code": "HDFC0001824",
        "instructions": "Scan QR using Google Pay, PhonePe, Paytm or BHIM UPI. Enter exact installment amount and submit UTR reference.",
        "qr_image_url": None,
        "is_active": True
    },
    "Mangalvar Peth": {
        "branch": "Mangalvar Peth",
        "upi_id": "shubham.mangalvarpeth@upi",
        "account_name": "Shubham Academy - Mangalvar Peth Campus",
        "bank_name": "ICICI Bank (Mangalvar Peth, Kolhapur)",
        "account_number": "031405009821",
        "ifsc_code": "ICIC0000314",
        "instructions": "Scan QR using Google Pay, PhonePe, Paytm or BHIM UPI. Enter exact installment amount and submit UTR reference.",
        "qr_image_url": None,
        "is_active": True
    }
}

async def get_branch_upi_scanner(branch: Optional[str] = None) -> BranchUpiScannerResponse:
    norm_branch = normalize_branch_name(branch or "Tarabai Park")
    scanner = await BranchUpiScanner.find_one(BranchUpiScanner.branch == norm_branch)
    if not scanner:
        # Check case-insensitive
        scanners = await BranchUpiScanner.find_all().to_list()
        for s in scanners:
            if normalize_branch_name(s.branch) == norm_branch:
                scanner = s
                break
                
    if scanner:
        return BranchUpiScannerResponse(
            id=str(scanner.id),
            branch=scanner.branch,
            upi_id=scanner.upi_id,
            account_name=scanner.account_name,
            bank_name=scanner.bank_name,
            account_number=scanner.account_number,
            ifsc_code=scanner.ifsc_code,
            qr_image_url=scanner.qr_image_url,
            instructions=scanner.instructions,
            is_active=scanner.is_active,
            updated_at=scanner.updated_at,
            updated_by=scanner.updated_by
        )
        
    # Return default initialized config for the branch
    default_data = DEFAULT_BRANCH_SCANNERS.get(norm_branch, DEFAULT_BRANCH_SCANNERS["Tarabai Park"]).copy()
    return BranchUpiScannerResponse(
        id=f"default-{norm_branch.lower().replace(' ', '-')}",
        branch=norm_branch,
        upi_id=default_data["upi_id"],
        account_name=default_data["account_name"],
        bank_name=default_data["bank_name"],
        account_number=default_data["account_number"],
        ifsc_code=default_data["ifsc_code"],
        qr_image_url=default_data["qr_image_url"],
        instructions=default_data["instructions"],
        is_active=True,
        updated_at=datetime.utcnow(),
        updated_by="System Default"
    )

async def save_branch_upi_scanner(scanner_in: BranchUpiScannerCreate, user_name: Optional[str] = None) -> BranchUpiScannerResponse:
    norm_branch = normalize_branch_name(scanner_in.branch)
    existing = await BranchUpiScanner.find_one(BranchUpiScanner.branch == norm_branch)
    if not existing:
        scanners = await BranchUpiScanner.find_all().to_list()
        for s in scanners:
            if normalize_branch_name(s.branch) == norm_branch:
                existing = s
                break

    if existing:
        existing.upi_id = scanner_in.upi_id
        existing.account_name = scanner_in.account_name
        existing.bank_name = scanner_in.bank_name
        existing.account_number = scanner_in.account_number
        existing.ifsc_code = scanner_in.ifsc_code
        if scanner_in.qr_image_url is not None:
            existing.qr_image_url = scanner_in.qr_image_url
        if scanner_in.instructions:
            existing.instructions = scanner_in.instructions
        existing.is_active = scanner_in.is_active if scanner_in.is_active is not None else True
        existing.updated_at = datetime.utcnow()
        existing.updated_by = user_name or "Academic Admin"
        await existing.save()
        scanner = existing
    else:
        scanner = BranchUpiScanner(
            branch=norm_branch,
            upi_id=scanner_in.upi_id,
            account_name=scanner_in.account_name,
            bank_name=scanner_in.bank_name,
            account_number=scanner_in.account_number,
            ifsc_code=scanner_in.ifsc_code,
            qr_image_url=scanner_in.qr_image_url,
            instructions=scanner_in.instructions or "Scan and pay using any UPI app.",
            is_active=scanner_in.is_active if scanner_in.is_active is not None else True,
            updated_at=datetime.utcnow(),
            updated_by=user_name or "Academic Admin"
        )
        await scanner.insert()

    return BranchUpiScannerResponse(
        id=str(scanner.id),
        branch=scanner.branch,
        upi_id=scanner.upi_id,
        account_name=scanner.account_name,
        bank_name=scanner.bank_name,
        account_number=scanner.account_number,
        ifsc_code=scanner.ifsc_code,
        qr_image_url=scanner.qr_image_url,
        instructions=scanner.instructions,
        is_active=scanner.is_active,
        updated_at=scanner.updated_at,
        updated_by=scanner.updated_by
    )

async def create_offline_fee_request(req_in: OfflineFeeRequestCreate) -> OfflineFeeRequestResponse:
    norm_branch = normalize_branch_name(req_in.branch)
    req = OfflineFeeRequest(
        student_id=req_in.student_id,
        student_name=req_in.student_name,
        roll_number=req_in.roll_number,
        branch=norm_branch,
        batch=req_in.batch,
        standard=req_in.standard,
        amount=req_in.amount,
        payment_mode=req_in.payment_mode,
        cheque_number=req_in.cheque_number,
        bank_name=req_in.bank_name,
        cheque_date=req_in.cheque_date,
        depositor_name=req_in.depositor_name,
        notes=req_in.notes,
        collected_by_faculty=req_in.collected_by_faculty,
        status="PENDING",
        created_at=datetime.utcnow()
    )
    await req.insert()
    return OfflineFeeRequestResponse(
        id=str(req.id),
        student_id=req.student_id,
        student_name=req.student_name,
        roll_number=req.roll_number,
        branch=req.branch,
        batch=req.batch,
        standard=req.standard,
        amount=req.amount,
        payment_mode=req.payment_mode,
        cheque_number=req.cheque_number,
        bank_name=req.bank_name,
        cheque_date=req.cheque_date,
        depositor_name=req.depositor_name,
        notes=req.notes,
        collected_by_faculty=req.collected_by_faculty,
        status=req.status,
        receipt_no=req.receipt_no,
        admin_remarks=req.admin_remarks,
        created_at=req.created_at,
        verified_at=req.verified_at,
        verified_by=req.verified_by
    )

async def get_offline_fee_requests(
    branch: Optional[str] = None,
    status: Optional[str] = None
) -> list[OfflineFeeRequestResponse]:
    requests = await OfflineFeeRequest.find_all().sort("-created_at").to_list()
    res = []
    norm_branch = normalize_branch_name(branch) if branch and str(branch).upper() != "ALL" else None
    
    for r in requests:
        if norm_branch and normalize_branch_name(r.branch) != norm_branch:
            continue
        if status and status.upper() != "ALL" and r.status.upper() != status.upper():
            continue
            
        res.append(OfflineFeeRequestResponse(
            id=str(r.id),
            student_id=r.student_id,
            student_name=r.student_name,
            roll_number=r.roll_number,
            branch=r.branch,
            batch=r.batch,
            standard=r.standard,
            amount=r.amount,
            payment_mode=r.payment_mode,
            cheque_number=r.cheque_number,
            bank_name=r.bank_name,
            cheque_date=r.cheque_date,
            depositor_name=r.depositor_name,
            notes=r.notes,
            collected_by_faculty=r.collected_by_faculty,
            status=r.status,
            receipt_no=r.receipt_no,
            admin_remarks=r.admin_remarks,
            created_at=r.created_at,
            verified_at=r.verified_at,
            verified_by=r.verified_by
        ))
    return res

async def verify_offline_fee_request(
    request_id: str,
    verifier_name: str,
    remarks: Optional[str] = None,
    verified_amount: Optional[float] = None,
    collected_by_faculty: Optional[str] = None
) -> OfflineFeeRequestResponse:
    try:
        req = await OfflineFeeRequest.get(ObjectId(request_id))
    except Exception:
        req = None
    if not req:
        raise HTTPException(status_code=404, detail="Offline fee request not found")

    if req.status == "APPROVED":
        return OfflineFeeRequestResponse(
            id=str(req.id),
            student_id=req.student_id,
            student_name=req.student_name,
            roll_number=req.roll_number,
            branch=req.branch,
            batch=req.batch,
            standard=req.standard,
            amount=req.amount,
            payment_mode=req.payment_mode,
            cheque_number=req.cheque_number,
            bank_name=req.bank_name,
            cheque_date=req.cheque_date,
            depositor_name=req.depositor_name,
            notes=req.notes,
            collected_by_faculty=req.collected_by_faculty,
            status=req.status,
            receipt_no=req.receipt_no,
            admin_remarks=req.admin_remarks,
            created_at=req.created_at,
            verified_at=req.verified_at,
            verified_by=req.verified_by
        )

    # Collect fee through official add_fee_payment
    amount_to_collect = verified_amount if verified_amount and verified_amount > 0 else req.amount
    ref_suffix = req.cheque_number or str(req.id)[-6:]
    txn_ref = f"OFF-{req.payment_mode.upper()}-{ref_suffix}"
    
    faculty_note = f" [Received By: {collected_by_faculty}]" if collected_by_faculty else ""

    # Resolve student accurately by user/student ID, roll number, or name
    from app.services.student_service import resolve_student
    import re
    student_obj = await resolve_student(req.student_id)
    if not student_obj and req.roll_number:
        student_obj = await resolve_student(req.roll_number)
    if not student_obj and req.student_name:
        from app.models.student import Student
        clean_name = req.student_name.strip()
        student_obj = await Student.find_one({"full_name": {"$regex": f"^{re.escape(clean_name)}$", "$options": "i"}})

    target_student_id = str(student_obj.id) if student_obj else req.student_id
    target_branch = getattr(student_obj, "branch", None) or req.branch
    target_standard = getattr(student_obj, "standard", None) or req.standard

    fee_in = FeePaymentCreate(
        student_id=target_student_id,
        amount_paid=amount_to_collect,
        payment_method=req.payment_mode,
        transaction_reference=txn_ref,
        remarks=f"Offline {req.payment_mode} Verified at {req.branch}: {remarks or req.notes or 'Admin Approval'}{faculty_note}".strip(),
        branch=target_branch,
        standard=target_standard,
        firm_code=getattr(req, "firm_code", None),
        firm_name=getattr(req, "firm_name", None),
        batch=getattr(req, "batch", None) or (getattr(student_obj, "academic_batch", None) if student_obj else None)
    )
    
    receipt_no = f"REC-{str(req.id)[-6:].upper()}"
    try:
        payment_res = await add_fee_payment(fee_in)
        if payment_res and 'id' in payment_res:
            receipt_no = f"REC-{payment_res['id'][-6:].upper()}"
    except Exception as fee_err:
        print(f"Offline fee payment notice: {fee_err}")
        # Direct student balance update fallback if add_fee_payment encountered strict constraint
        if student_obj:
            try:
                curr_paid = float(getattr(student_obj, "paid_fees", 0.0) or 0.0)
                tot_fee = float(getattr(student_obj, "total_fees", 0.0) or 0.0)
                student_obj.paid_fees = curr_paid + amount_to_collect
                student_obj.remaining_fees = max(0.0, tot_fee - student_obj.paid_fees)
                await student_obj.save()
            except Exception as e2:
                print(f"Direct student fee fallback notice: {e2}")
    
    req.status = "APPROVED"
    req.receipt_no = receipt_no
    req.admin_remarks = remarks or "Verified and collected by branch admin"
    if collected_by_faculty:
        req.collected_by_faculty = collected_by_faculty
    req.verified_at = datetime.utcnow()
    req.verified_by = verifier_name
    await req.save()

    return OfflineFeeRequestResponse(
        id=str(req.id),
        student_id=req.student_id,
        student_name=req.student_name,
        roll_number=req.roll_number,
        branch=req.branch,
        batch=req.batch,
        standard=req.standard,
        amount=amount_to_collect,
        payment_mode=req.payment_mode,
        cheque_number=req.cheque_number,
        bank_name=req.bank_name,
        cheque_date=req.cheque_date,
        depositor_name=req.depositor_name,
        notes=req.notes,
        status=req.status,
        receipt_no=req.receipt_no,
        admin_remarks=req.admin_remarks,
        created_at=req.created_at,
        verified_at=req.verified_at,
        verified_by=req.verified_by
    )

async def reject_offline_fee_request(
    request_id: str,
    verifier_name: str,
    rejection_reason: str
) -> OfflineFeeRequestResponse:
    try:
        req = await OfflineFeeRequest.get(ObjectId(request_id))
    except Exception:
        req = None
    if not req:
        raise HTTPException(status_code=404, detail="Offline fee request not found")

    req.status = "REJECTED"
    req.admin_remarks = rejection_reason
    req.verified_at = datetime.utcnow()
    req.verified_by = verifier_name
    await req.save()

    return OfflineFeeRequestResponse(
        id=str(req.id),
        student_id=req.student_id,
        student_name=req.student_name,
        roll_number=req.roll_number,
        branch=req.branch,
        batch=req.batch,
        standard=req.standard,
        amount=req.amount,
        payment_mode=req.payment_mode,
        cheque_number=req.cheque_number,
        bank_name=req.bank_name,
        cheque_date=req.cheque_date,
        depositor_name=req.depositor_name,
        notes=req.notes,
        status=req.status,
        receipt_no=req.receipt_no,
        admin_remarks=req.admin_remarks,
        created_at=req.created_at,
        verified_at=req.verified_at,
        verified_by=req.verified_by
    )


async def _resolve_student_for_books(payment: BooksFeePayment):
    student_obj = None
    if isinstance(payment.student, Student):
        student_obj = payment.student
    elif payment.student:
        try:
            ref_id = getattr(getattr(payment.student, "ref", None), "id", None) or getattr(payment.student, "id", None)
            if ref_id:
                student_obj = await Student.get(ref_id)
        except Exception:
            student_obj = None

    student_name = ""
    roll_number = "N/A"
    student_id_str = ""
    if student_obj:
        student_id_str = str(student_obj.id)
        roll_number = getattr(student_obj, "student_id", None) or "N/A"
        student_name = getattr(student_obj, "full_name", None) or ""
        if not student_name and getattr(student_obj, "user", None):
            from app.models.user import User
            try:
                u_obj = student_obj.user if isinstance(student_obj.user, User) else await User.get(student_obj.user.ref.id)
                if u_obj and getattr(u_obj, "full_name", None):
                    student_name = u_obj.full_name
            except Exception:
                pass
    return student_obj, student_id_str, student_name or "Student", roll_number


async def _format_books_fee_payment(
    payment: BooksFeePayment,
    cumulative_paid_override: Optional[float] = None,
    pending_override: Optional[float] = None
) -> dict:
    student_obj, student_id_str, student_name, roll_number = await _resolve_student_for_books(payment)
    branch_val = getattr(payment, "branch", None) or (getattr(student_obj, "branch", "") if student_obj else "") or ""
    standard_val = getattr(payment, "standard", None) or (getattr(student_obj, "standard", "") if student_obj else "") or ""
    batch_val = getattr(payment, "batch", None) or (getattr(student_obj, "academic_batch", None) or getattr(student_obj, "batch", "") if student_obj else "") or ""
    year_val = getattr(payment, "academic_year", None) or (getattr(student_obj, "academic_year", "2025-2026") if student_obj else "2025-2026")
    total_val = float(getattr(payment, "books_fee_total", 0.0) or (getattr(student_obj, "books_fee_total", 0.0) if student_obj else 0.0) or 0.0)
    paid_val = float(payment.amount_paid or 0.0)
    cum_paid = cumulative_paid_override if cumulative_paid_override is not None else paid_val
    pending_val = pending_override if pending_override is not None else max(0.0, total_val - cum_paid)
    status_val = "Paid" if (total_val <= 0 or pending_val <= 0) else ("Partial" if cum_paid > 0 else "Pending")

    return {
        "id": str(payment.id),
        "student_id": student_id_str,
        "student_name": student_name,
        "roll_number": roll_number,
        "branch": branch_val,
        "standard": standard_val,
        "batch": batch_val,
        "academic_year": year_val,
        "vendor_name": getattr(payment, "vendor_name", None) or "Abhishek Traders",
        "fee_description": getattr(payment, "fee_description", None) or "Books Fee – Abhishek Traders",
        "fee_type": "BOOKS_FEE",
        "books_fee_total": total_val,
        "amount_paid": paid_val,
        "pending_amount": pending_val,
        "cumulative_paid": cum_paid,
        "payment_date": payment.payment_date or datetime.utcnow(),
        "payment_method": payment.payment_method or "Cash",
        "transaction_reference": payment.transaction_reference or "N/A",
        "remarks": payment.remarks or "Books Fee – Abhishek Traders",
        "receipt_number": payment.receipt_number,
        "collected_by": payment.collected_by or "Academy Admin",
        "receipt_generated_at": getattr(payment, "receipt_generated_at", None) or payment.payment_date or datetime.utcnow(),
        "payment_status": status_val
    }


def _generate_unique_books_receipt_no() -> str:
    import uuid
    return f"BK-REC-{datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"


async def add_books_fee_payment(payment_in: BooksFeePaymentCreate, collected_by_name: Optional[str] = None) -> dict:
    from app.services.student_service import resolve_student, student_matches_branch, student_matches_standard
    student = await resolve_student(payment_in.student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    if getattr(payment_in, "branch", None) and not student_matches_branch(student, payment_in.branch):
        raise HTTPException(status_code=400, detail=f"Student does not belong to branch: {payment_in.branch}")
    if getattr(payment_in, "standard", None) and not student_matches_standard(student, payment_in.standard):
        raise HTTPException(status_code=400, detail=f"Student does not belong to standard: {payment_in.standard}")

    amount_paid = float(payment_in.amount_paid or 0.0)
    if amount_paid <= 0:
        raise HTTPException(status_code=400, detail="Books fee payment amount must be greater than zero.")

    existing_payments = await BooksFeePayment.find(BooksFeePayment.student.id == student.id).to_list()
    paid_so_far = sum(float(p.amount_paid or 0.0) for p in existing_payments)

    current_total = float(getattr(student, "books_fee_total", 0.0) or 0.0)
    if payment_in.books_fee_total is not None and float(payment_in.books_fee_total) > 0:
        new_total = float(payment_in.books_fee_total)
        if new_total < paid_so_far:
            raise HTTPException(
                status_code=400,
                detail=f"Books fee total (₹{new_total:,.0f}) cannot be less than already paid amount (₹{paid_so_far:,.0f})."
            )
        current_total = new_total
    elif current_total <= 0:
        current_total = paid_so_far + amount_paid

    current_pending = max(0.0, current_total - paid_so_far)
    if amount_paid > current_pending:
        raise HTTPException(
            status_code=400,
            detail=f"Books fee payment (₹{amount_paid:,.0f}) cannot exceed pending Books Fee balance (₹{current_pending:,.0f})."
        )

    raw_tx_ref = (payment_in.transaction_reference or "").strip()
    if raw_tx_ref and raw_tx_ref.upper() not in ["N/A", "CASH", "DIRECT", "OFFLINE", ""]:
        dup_tx = await BooksFeePayment.find_one(
            BooksFeePayment.student.id == student.id,
            BooksFeePayment.transaction_reference == raw_tx_ref
        )
        if dup_tx:
            raise HTTPException(
                status_code=400,
                detail=f"Duplicate Books Fee payment detected: Reference '{raw_tx_ref}' was already recorded."
            )

    receipt_no = (payment_in.receipt_number or "").strip() or _generate_unique_books_receipt_no()
    dup_receipt = await BooksFeePayment.find_one(BooksFeePayment.receipt_number == receipt_no)
    if dup_receipt:
        raise HTTPException(
            status_code=400,
            detail=f"Duplicate receipt number '{receipt_no}' is not allowed."
        )

    pay_date = datetime.utcnow()
    if payment_in.payment_date:
        if isinstance(payment_in.payment_date, datetime):
            pay_date = payment_in.payment_date
        elif isinstance(payment_in.payment_date, str) and payment_in.payment_date.strip():
            try:
                pay_date = datetime.fromisoformat(payment_in.payment_date.replace("Z", "+00:00")).replace(tzinfo=None)
            except Exception:
                pass

    payment = BooksFeePayment(
        student=student,
        vendor_name="Abhishek Traders",
        fee_description="Books Fee – Abhishek Traders",
        books_fee_total=current_total,
        amount_paid=amount_paid,
        payment_date=pay_date,
        payment_method=payment_in.payment_method or "Cash",
        transaction_reference=raw_tx_ref or "N/A",
        remarks=payment_in.remarks or "Books Fee – Abhishek Traders",
        standard=payment_in.standard or getattr(student, "standard", None),
        batch=payment_in.batch or getattr(student, "academic_batch", None) or getattr(student, "batch", None),
        academic_year=payment_in.academic_year or getattr(student, "academic_year", "2025-2026"),
        branch=payment_in.branch or getattr(student, "branch", "Tarabai Park"),
        receipt_number=receipt_no,
        collected_by=payment_in.collected_by or collected_by_name or "Academy Admin",
        receipt_generated_at=datetime.utcnow()
    )
    await payment.insert()

    new_paid = paid_so_far + amount_paid
    new_pending = max(0.0, current_total - new_paid)
    student.books_fee_total = current_total
    student.books_fee_paid = new_paid
    student.books_fee_remaining = new_pending
    student.books_fee_vendor = "Abhishek Traders"
    await student.save()

    return await _format_books_fee_payment(
        payment,
        cumulative_paid_override=new_paid,
        pending_override=new_pending
    )


async def get_all_books_fee_payments(
    student_id: Optional[str] = None,
    branch: Optional[str] = None,
    standard: Optional[str] = None,
    batch: Optional[str] = None,
    academic_year: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None
) -> list[dict]:
    from app.services.student_service import student_matches_branch, student_matches_standard
    payments = await BooksFeePayment.find_all().to_list()

    for p in payments:
        if not isinstance(p.student, Student) and p.student:
            try:
                ref_id = getattr(getattr(p.student, "ref", None), "id", None) or getattr(p.student, "id", None)
                if ref_id:
                    p.student = await Student.get(ref_id)
            except Exception:
                p.student = None

    start_dt = None
    end_dt = None
    if start_date:
        try:
            start_dt = datetime.fromisoformat(start_date.split("T")[0])
        except Exception:
            pass
    if end_date:
        try:
            end_dt = datetime.fromisoformat(end_date.split("T")[0]) + timedelta(days=1)
        except Exception:
            pass

    student_payments_map = {}
    for p in payments:
        if not p.student or (p.amount_paid or 0) <= 0:
            continue
        s_id = str(p.student.id)
        if student_id:
            raw_s_id = str(getattr(p.student, "student_id", ""))
            if s_id != student_id and raw_s_id != student_id:
                continue
        if branch and branch.upper() != "ALL" and not student_matches_branch(p.student, branch):
            continue
        if standard and standard.upper() != "ALL" and not student_matches_standard(p.student, standard):
            continue
        if batch and batch.upper() != "ALL":
            p_batch = (getattr(p, "batch", None) or getattr(p.student, "academic_batch", None) or getattr(p.student, "batch", "") or "").lower()
            if batch.lower() not in p_batch:
                continue
        if academic_year and academic_year.upper() != "ALL":
            p_yr = (getattr(p, "academic_year", None) or getattr(p.student, "academic_year", "") or "").strip()
            if p_yr != academic_year.strip():
                continue
        if start_dt and p.payment_date and p.payment_date.replace(tzinfo=None) < start_dt:
            continue
        if end_dt and p.payment_date and p.payment_date.replace(tzinfo=None) >= end_dt:
            continue

        student_payments_map.setdefault(s_id, []).append(p)

    results = []
    for s_id, s_payments in student_payments_map.items():
        s_payments.sort(key=lambda p: (p.payment_date or datetime.min, str(p.id)))
        stu = s_payments[0].student
        stu_total = float(getattr(stu, "books_fee_total", 0.0) or 0.0)
        if stu_total <= 0:
            stu_total = max((float(p.books_fee_total or 0.0) for p in s_payments), default=0.0)
        if stu_total <= 0:
            stu_total = sum(float(p.amount_paid or 0.0) for p in s_payments)

        running = 0.0
        for p in s_payments:
            running += float(p.amount_paid or 0.0)
            pending_after = max(0.0, stu_total - running)
            formatted = await _format_books_fee_payment(
                p,
                cumulative_paid_override=running,
                pending_override=pending_after
            )
            formatted["books_fee_total"] = stu_total
            results.append(formatted)

    results.sort(key=lambda r: r["payment_date"], reverse=True)
    return results


async def get_books_fee_receipt(receipt_number: str) -> dict:
    clean = (receipt_number or "").strip()
    payment = await BooksFeePayment.find_one(BooksFeePayment.receipt_number == clean)
    if not payment:
        try:
            payment = await BooksFeePayment.get(ObjectId(clean))
        except Exception:
            payment = None
    if not payment:
        raise HTTPException(status_code=404, detail=f"Books Fee receipt '{receipt_number}' not found")

    student_obj = None
    if payment.student:
        ref_id = getattr(getattr(payment.student, "ref", None), "id", None) or getattr(payment.student, "id", None)
        if ref_id:
            student_obj = await Student.get(ref_id)

    if student_obj:
        all_stu_payments = await BooksFeePayment.find(BooksFeePayment.student.id == student_obj.id).to_list()
        all_stu_payments.sort(key=lambda p: (p.payment_date or datetime.min, str(p.id)))
        stu_total = float(getattr(student_obj, "books_fee_total", 0.0) or getattr(payment, "books_fee_total", 0.0) or 0.0)
        running = 0.0
        for p in all_stu_payments:
            running += float(p.amount_paid or 0.0)
            if str(p.id) == str(payment.id):
                return await _format_books_fee_payment(
                    p,
                    cumulative_paid_override=running,
                    pending_override=max(0.0, stu_total - running)
                )

    return await _format_books_fee_payment(payment)


async def get_student_books_fee_details(student_id: str) -> BooksFeeDetailsResponse:
    from app.services.student_service import resolve_student
    student = await resolve_student(student_id)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    payments = await BooksFeePayment.find(BooksFeePayment.student.id == student.id).to_list()
    payments.sort(key=lambda p: (p.payment_date or datetime.min, str(p.id)))

    total_paid = sum(float(p.amount_paid or 0.0) for p in payments)
    books_total = float(getattr(student, "books_fee_total", 0.0) or 0.0)
    if books_total <= 0 and total_paid > 0:
        books_total = total_paid
    books_remaining = max(0.0, books_total - total_paid)

    if student.books_fee_total != books_total or student.books_fee_paid != total_paid or student.books_fee_remaining != books_remaining:
        student.books_fee_total = books_total
        student.books_fee_paid = total_paid
        student.books_fee_remaining = books_remaining
        await student.save()

    formatted_payments = []
    running = 0.0
    for p in payments:
        running += float(p.amount_paid or 0.0)
        formatted_payments.append(await _format_books_fee_payment(
            p,
            cumulative_paid_override=running,
            pending_override=max(0.0, books_total - running)
        ))

    stu_name = getattr(student, "full_name", "") or "Student"
    if stu_name == "Student" and getattr(student, "user", None):
        from app.models.user import User
        try:
            u_obj = student.user if isinstance(student.user, User) else await User.get(student.user.ref.id)
            if u_obj and u_obj.full_name:
                stu_name = u_obj.full_name
        except Exception:
            pass

    status_val = "Not Applicable" if books_total <= 0 else ("Paid" if books_remaining <= 0 else ("Partial" if total_paid > 0 else "Pending"))

    return BooksFeeDetailsResponse(
        student_id=str(student.id),
        student_name=stu_name,
        roll_number=getattr(student, "student_id", "") or "N/A",
        branch=getattr(student, "branch", "") or "",
        standard=getattr(student, "standard", "") or "",
        batch=getattr(student, "academic_batch", None) or getattr(student, "batch", "") or "",
        academic_year=getattr(student, "academic_year", "2025-2026") or "2025-2026",
        vendor_name="Abhishek Traders",
        books_fee_total=books_total,
        books_fee_paid=total_paid,
        books_fee_remaining=books_remaining,
        payment_status=status_val,
        payments=formatted_payments
    )


