from fastapi import APIRouter, Depends
from typing import List, Optional
from app.schemas.reminders import ReminderSettingsUpdate, ReminderSettingsResponse, ReminderHistoryResponse, ManualReminderRequest
from app.services.reminder_service import get_or_create_settings, update_settings, get_reminder_history, trigger_manual_reminder
from app.services.auth_service import get_current_user
from app.routers.auth import oauth2_scheme

router = APIRouter(prefix="/reminders", tags=["Reminders"])

@router.get("/settings", response_model=ReminderSettingsResponse)
async def get_settings(academy: str = "Default", token: str = Depends(oauth2_scheme)):
    await get_current_user(token)
    return await get_or_create_settings(academy)

@router.put("/settings", response_model=ReminderSettingsResponse)
async def put_settings(update: ReminderSettingsUpdate, academy: str = "Default", token: str = Depends(oauth2_scheme)):
    await get_current_user(token)
    return await update_settings(academy, update)

from datetime import timezone
from app.models.student import Student

@router.get("/history", response_model=List[ReminderHistoryResponse])
async def list_history(student_id: Optional[str] = None, skip: int = 0, limit: int = 50, token: str = Depends(oauth2_scheme)):
    await get_current_user(token)
    records = await get_reminder_history(student_id, skip, limit)

    # Collect student IDs that need resolving from Student collection
    student_ids_to_fetch = set()
    for r in records:
        if r.student:
            s_id = r.student.id if hasattr(r.student, "id") else getattr(r.student.ref, "id", None)
            if s_id:
                student_ids_to_fetch.add(s_id)
                
    student_map = {}
    if student_ids_to_fetch:
        found_students = await Student.find({"_id": {"$in": list(student_ids_to_fetch)}}).to_list()
        for s in found_students:
            student_map[str(s.id)] = s

    res = []
    for r in records:
        student_id_str = ""
        s_id = None
        if r.student:
            if hasattr(r.student, "id"):
                s_id = r.student.id
                student_id_str = str(r.student.id)
            else:
                s_id = getattr(r.student.ref, "id", None)
                student_id_str = str(s_id) if s_id else ""
                
        stu = student_map.get(str(s_id)) if s_id else None

        # Resolve student name
        s_name = getattr(r, "student_name", None)
        if not s_name or s_name == "Student":
            if stu:
                s_name = getattr(stu, "full_name", None) or getattr(stu, "student_id", None) or "Student"
            else:
                s_name = "Student"

        # Resolve roll number
        r_num = getattr(r, "roll_number", None)
        if not r_num or r_num == "N/A":
            if stu:
                r_num = getattr(stu, "student_id", None) or "N/A"
            else:
                r_num = getattr(r, "student_id_str", None) or "N/A"

        # Resolve contact mobile
        p_mob = getattr(r, "parent_mobile", None)
        if not p_mob:
            if stu:
                p_mob = getattr(stu, "parent_mobile", None) or getattr(stu, "mobile_number", None) or ""
            else:
                p_mob = ""
        if p_mob:
            p_mob = str(p_mob).replace("+91", "").replace("-", "").replace(" ", "").strip()

        # Resolve channel
        chn = getattr(r, "channel", None)
        if not chn:
            if r.provider_response and "sms" in r.provider_response.lower():
                chn = "SMS"
            elif r.provider_response and "whatsapp" in r.provider_response.lower():
                chn = "WhatsApp"
            else:
                chn = "WhatsApp"

        # Resolve reminder stage
        stage = getattr(r, "reminder_stage", None)
        if not stage:
            if r.idempotency_key and "manual" in r.idempotency_key:
                stage = "Manual Alert"
            else:
                stage = "Automated Alert"

        # Ensure scheduled_time has UTC timezone info so ISO string ends with +00:00 or Z
        sched_time = r.scheduled_time
        if sched_time and sched_time.tzinfo is None:
            sched_time = sched_time.replace(tzinfo=timezone.utc)

        res.append({
            "id": str(r.id),
            "idempotency_key": r.idempotency_key,
            "student_id": student_id_str,
            "student_name": s_name,
            "roll_number": r_num,
            "parent_mobile": p_mob,
            "channel": chn,
            "reminder_stage": stage,
            "amount_outstanding": r.amount_outstanding,
            "delivery_status": r.delivery_status,
            "scheduled_time": sched_time,
            "provider_response": r.provider_response
        })
    return res

@router.post("/manual")
async def manual_trigger(request: ManualReminderRequest, token: str = Depends(oauth2_scheme)):
    await get_current_user(token)
    history = await trigger_manual_reminder(
        student_id=request.student_id,
        parent_mobile=request.parent_mobile,
        channel=request.channel or "WhatsApp",
        custom_message=request.custom_message
    )
    return {"message": "Manual reminder triggered successfully", "status": history.delivery_status}

@router.post("/run-scheduler-now")
async def run_scheduler(token: str = Depends(oauth2_scheme)):
    await get_current_user(token)
    from app.services.reminder_service import process_reminders
    await process_reminders()
    return {"message": "Scheduler run triggered explicitly"}


@router.post("/whatsapp/test")
async def send_whatsapp_template_test(payload: dict, token: str = Depends(oauth2_scheme)):
    """
    Dispatch a Fast2SMS approved WhatsApp template directly for verification:
    - template: "test_schedule" (55802), "fee_installment" / "fee_reminder" (55791),
      "student_absence" / "absence" (55812), "admission_confirmation_consent" (55836),
      "test_marks" (56396), "early_leave" (56394), or "full_fee" (56393)
    - numbers: comma-separated or list of mobile numbers
    - variables: optional list of template variables (uses sample defaults if omitted)
    """
    import os
    from fastapi import HTTPException
    from app.core.config import settings
    from app.services.notification_service import notification_service

    user = await get_current_user(token)
    role = (getattr(user, "role", "") or "").upper().replace("-", "_")
    if role not in ["ADMIN", "SUPER_ADMIN"]:
        raise HTTPException(status_code=403, detail="Only Admin or Super Admin can trigger template tests")

    tpl = str(payload.get("template") or payload.get("message_id") or "test_schedule").strip().lower()
    raw_nums = payload.get("numbers") or payload.get("mobile")
    if isinstance(raw_nums, str):
        numbers = [x.strip() for x in raw_nums.split(",") if x.strip()]
    elif isinstance(raw_nums, list):
        numbers = raw_nums
    else:
        numbers = []

    if not numbers:
        raise HTTPException(status_code=400, detail="Target mobile number(s) are required")

    custom_vars = payload.get("variables")
    test_tpl_id = os.getenv("FAST2SMS_TEMPLATE_TEST_SCHEDULE_ID", "").strip() or settings.FAST2SMS_TEMPLATE_TEST_SCHEDULE_ID or "55802"
    fee_tpl_id = os.getenv("FAST2SMS_TEMPLATE_FEE_REMINDER_ID", "").strip() or settings.FAST2SMS_TEMPLATE_FEE_REMINDER_ID or "55791"
    abs_tpl_id = os.getenv("FAST2SMS_TEMPLATE_ABSENCE_ID", "").strip() or settings.FAST2SMS_TEMPLATE_ABSENCE_ID or "55812"
    adm_tpl_id = os.getenv("FAST2SMS_TEMPLATE_ADMISSION_CONSENT_ID", "").strip() or getattr(settings, "FAST2SMS_TEMPLATE_ADMISSION_CONSENT_ID", "") or "55836"
    marks_tpl_id = os.getenv("FAST2SMS_TEMPLATE_TEST_MARKS_ID", "").strip() or getattr(settings, "FAST2SMS_TEMPLATE_TEST_MARKS_ID", "") or "56396"
    early_leave_tpl_id = os.getenv("FAST2SMS_TEMPLATE_EARLY_LEAVE_ID", "").strip() or getattr(settings, "FAST2SMS_TEMPLATE_EARLY_LEAVE_ID", "") or "56394"
    full_fee_tpl_id = os.getenv("FAST2SMS_TEMPLATE_FULL_FEE_ID", "").strip() or getattr(settings, "FAST2SMS_TEMPLATE_FULL_FEE_ID", "") or "56393"

    if tpl in (test_tpl_id, "55802", "test_schedule", "test_schedule_notification"):
        if isinstance(custom_vars, list) and len(custom_vars) >= 8:
            return await notification_service.send_fast2sms_whatsapp_template(numbers, test_tpl_id, custom_vars[:8])
        return await notification_service.send_test_schedule_whatsapp(
            numbers=numbers,
            student_name=str(payload.get("student_name") or "Student"),
            branch=str(payload.get("branch") or "Tarabai Park"),
            standard=str(payload.get("standard") or "11th Science"),
            batch=str(payload.get("batch") or "11th PCM"),
            subject=str(payload.get("subject") or "Physics"),
            test_date=str(payload.get("test_date") or "20 Dec 2026"),
            test_time=str(payload.get("test_time") or "10:00 AM - 01:00 PM"),
            test_duration=str(payload.get("test_duration") or "3 Hours"),
        )
    if tpl in (fee_tpl_id, "55791", "fee_installment", "fee_reminder", "fee_installment_reminder"):
        if isinstance(custom_vars, list) and len(custom_vars) >= 9:
            return await notification_service.send_fast2sms_whatsapp_template(numbers, fee_tpl_id, custom_vars[:9])
        return await notification_service.send_fee_installment_reminder_whatsapp(
            numbers=numbers,
            student_name=str(payload.get("student_name") or "Student"),
            branch=str(payload.get("branch") or "Tarabai Park"),
            standard=str(payload.get("standard") or "11th Science"),
            batch=str(payload.get("batch") or "11th PCM"),
            total_fee=payload.get("total_fee") or 55000,
            amount_paid=payload.get("amount_paid") or 20000,
            pending_amount=payload.get("pending_amount") or 35000,
            installment_amount_due=payload.get("installment_amount_due") or 15000,
            due_date=str(payload.get("due_date") or "25-12-2026"),
        )
    if tpl in (abs_tpl_id, "55812", "student_absence", "absence", "student_absence_notification"):
        if isinstance(custom_vars, list) and len(custom_vars) >= 7:
            return await notification_service.send_fast2sms_whatsapp_template(numbers, abs_tpl_id, custom_vars[:7])
        return await notification_service.send_student_absence_whatsapp(
            numbers=numbers,
            student_name=str(payload.get("student_name") or "Student"),
            branch=str(payload.get("branch") or "Tarabai Park"),
            standard=str(payload.get("standard") or "11th Science"),
            batch=str(payload.get("batch") or "11th PCM"),
            subject_or_lecture=str(payload.get("subject_or_lecture") or "Physics (Lecture 1)"),
            date_str=str(payload.get("date") or "18-12-2026"),
            lecture_time=str(payload.get("lecture_time") or "09:00 AM - 11:00 AM"),
        )
    if tpl in (adm_tpl_id, "55836", "admission_confirmation_consent", "admission_consent"):
        if isinstance(custom_vars, list) and len(custom_vars) >= 16:
            return await notification_service.send_fast2sms_whatsapp_template(numbers, adm_tpl_id, custom_vars[:16])
        return await notification_service.send_admission_confirmation_consent_whatsapp(
            numbers=numbers,
            admission_date=str(payload.get("admission_date") or "23/12/2026"),
            student_name=str(payload.get("student_name") or "Student"),
            address=str(payload.get("address") or "Kolhapur"),
            mobile=str(payload.get("student_mobile") or numbers[0]),
            branch=str(payload.get("branch") or "Mangalvar Peth, Kolhapur"),
            subjects_11th=str(payload.get("subjects_11th") or "PCM"),
            subjects_12th=str(payload.get("subjects_12th") or "लागू नाही"),
            cet_opted=str(payload.get("cet_opted") or "होय"),
            total_fee=payload.get("total_fee") or 60000,
            paid_fee=payload.get("paid_fee") or 20000,
            pending_fee=payload.get("pending_fee") or 40000,
            pdc_details=str(payload.get("pdc_details") or "नाही"),
            parent_name=str(payload.get("parent_name") or "Parent"),
            parent_mobile=str(payload.get("parent_mobile") or numbers[0]),
            consent_status=str(payload.get("consent_status") or "मान्य"),
        )
    if tpl in (marks_tpl_id, "56396", "test_marks", "test_marks_notification"):
        if isinstance(custom_vars, list) and len(custom_vars) >= 7:
            return await notification_service.send_fast2sms_whatsapp_template(numbers, marks_tpl_id, custom_vars[:7])
        return await notification_service.send_test_marks_whatsapp(
            numbers=numbers,
            standard=str(payload.get("standard") or "11th Science"),
            student_name=str(payload.get("student_name") or "Student"),
            subject=str(payload.get("subject") or "Mathematics"),
            topic_name=str(payload.get("topic_name") or "Trigonometry"),
            date_str=str(payload.get("date") or "26 December 2026"),
            marks_obtained=payload.get("marks_obtained") if payload.get("marks_obtained") is not None else 42,
            max_marks=payload.get("max_marks") if payload.get("max_marks") is not None else 50,
            branch=str(payload.get("branch") or ""),
        )
    if tpl in (early_leave_tpl_id, "56394", "early_leave", "early_leave_notification"):
        if isinstance(custom_vars, list) and len(custom_vars) >= 9:
            return await notification_service.send_fast2sms_whatsapp_template(numbers, early_leave_tpl_id, custom_vars[:9])
        return await notification_service.send_early_leave_whatsapp(
            numbers=numbers,
            student_name=str(payload.get("student_name") or "Student"),
            branch=str(payload.get("branch") or "Tarabai Park"),
            standard=str(payload.get("standard") or "11th Science"),
            batch=str(payload.get("batch") or "Batch A"),
            subject_or_lecture=str(payload.get("subject_or_lecture") or "Mathematics"),
            date_str=str(payload.get("date") or "26 December 2026"),
            leaving_time=str(payload.get("leaving_time") or "08:15 AM"),
            reason=str(payload.get("reason") or "Family emergency"),
            faculty_in_charge=str(payload.get("faculty_in_charge") or "Prof. Kulkarni"),
        )
    if tpl in (full_fee_tpl_id, "56393", "full_fee", "full_fee_payment_confirmation"):
        if isinstance(custom_vars, list) and len(custom_vars) >= 7:
            return await notification_service.send_fast2sms_whatsapp_template(numbers, full_fee_tpl_id, custom_vars[:7])
        return await notification_service.send_full_fee_payment_confirmation_whatsapp(
            numbers=numbers,
            student_name=str(payload.get("student_name") or "Student"),
            branch=str(payload.get("branch") or "Tarabai Park"),
            standard=str(payload.get("standard") or "11th Science"),
            batch=str(payload.get("batch") or "Batch A"),
            total_fees=payload.get("total_fees") or 25000,
            payment_date=str(payload.get("payment_date") or "26 December 2026"),
            payment_mode=str(payload.get("payment_mode") or "UPI"),
        )
    raise HTTPException(
        status_code=400,
        detail=(
            f"Unknown template. Use test_schedule ({test_tpl_id}), fee_installment ({fee_tpl_id}), "
            f"student_absence ({abs_tpl_id}), admission_confirmation_consent ({adm_tpl_id}), "
            f"test_marks ({marks_tpl_id}), early_leave ({early_leave_tpl_id}), or full_fee ({full_fee_tpl_id})."
        ),
    )
