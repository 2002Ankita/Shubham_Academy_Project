from typing import Optional, List, Dict, Any
from app.models.reminders import ReminderSettings, ReminderHistory
from app.schemas.reminders import ReminderSettingsUpdate
from app.services.fee_service import get_pending_fees
from app.models.student import Student
from app.services.notification_provider import NotificationProvider
from app.services.notification_service import notification_service
from datetime import datetime, timedelta, timezone
import logging

logger = logging.getLogger(__name__)


async def _resolve_student_fee_details(student: Optional[Student], fallback_pending: float = 0.0) -> Dict[str, Any]:
    """Compute real fee breakdown for Fast2SMS fee_installment template (55791)."""
    from app.core.branch_config import parse_student_branch_batch

    if not student:
        amt = float(fallback_pending or 0.0)
        return {
            "student_name": "Student",
            "branch": "Shubham Academy",
            "standard": "11th Science",
            "batch": "General",
            "total_fee": amt,
            "amount_paid": 0.0,
            "pending_amount": amt,
            "installment_due": amt,
            "due_date": datetime.utcnow().strftime("%d-%m-%Y"),
        }

    st_br, st_acad, st_sess, st_std = parse_student_branch_batch(
        getattr(student, "branch", None),
        getattr(student, "batch", None),
        getattr(student, "academic_batch", None),
        getattr(student, "session", None),
    )
    student_name = getattr(student, "full_name", None) or student.student_id or "Student"
    if student_name == student.student_id and getattr(student, "user", None):
        try:
            u_obj = await student.user.fetch() if hasattr(student.user, "fetch") else student.user
            if u_obj and getattr(u_obj, "full_name", None):
                student_name = u_obj.full_name
        except Exception:
            pass

    total_fee = float(getattr(student, "total_fees", 0.0) or 0.0)
    amount_paid = float(getattr(student, "paid_fees", 0.0) or 0.0)
    pending_amount = float(fallback_pending or 0.0)
    if pending_amount <= 0:
        rem = getattr(student, "remaining_fees", None)
        pending_amount = float(rem) if rem is not None else max(0.0, total_fee - amount_paid)
    if total_fee <= 0 and (amount_paid + pending_amount) > 0:
        total_fee = amount_paid + pending_amount

    # Estimate upcoming installment due (5-installment policy cap or structure default, capped at pending_amount)
    installment_due = pending_amount
    try:
        from app.models.fees import FeeStructure
        structs = await FeeStructure.find_all().to_list()
        for fs in structs:
            if (st_br and st_br.lower() in (fs.branch or "").lower()) and (
                (st_std and st_std.lower() in (fs.standard or "").lower())
            ):
                if float(getattr(fs, "installment_amount", 0.0) or 0.0) > 0:
                    installment_due = min(pending_amount, float(fs.installment_amount))
                    break
    except Exception:
        pass

    due_dt = getattr(student, "fee_due_date", None)
    due_date_str = due_dt.strftime("%d-%m-%Y") if hasattr(due_dt, "strftime") else datetime.utcnow().strftime("%d-%m-%Y")
    batch_disp = f"{st_acad} ({st_sess})" if st_sess else st_acad

    return {
        "student_name": student_name,
        "branch": st_br or "Tarabai Park",
        "standard": getattr(student, "standard", None) or st_std or "11th Science",
        "batch": batch_disp or "General",
        "total_fee": total_fee,
        "amount_paid": amount_paid,
        "pending_amount": pending_amount,
        "installment_due": installment_due,
        "due_date": due_date_str,
    }


async def get_or_create_settings(academy: str = "Default") -> ReminderSettings:
    settings = await ReminderSettings.find_one(ReminderSettings.academy == academy)
    if not settings:
        settings = ReminderSettings(academy=academy)
        await settings.insert()
    return settings


async def update_settings(academy: str, update: ReminderSettingsUpdate) -> ReminderSettings:
    settings = await get_or_create_settings(academy)
    update_data = update.dict(exclude_unset=True)
    if update_data:
        await settings.set(update_data)
    return settings


async def get_reminder_history(student_id: str = None, skip: int = 0, limit: int = 50):
    query = {}
    if student_id:
        student = await Student.get(student_id)
        if student:
            query = {"student.$id": student.id}

    records = await ReminderHistory.find(query).sort("-scheduled_time").skip(skip).limit(limit).to_list()
    return records


async def process_reminders():
    settings = await get_or_create_settings("Default")
    if not settings.enabled:
        return

    today = datetime.utcnow().date()
    pending_list = await get_pending_fees()
    provider = NotificationProvider()

    for pending in pending_list:
        student = await Student.get(pending.student_id)
        if not student or not student.fee_due_date:
            continue

        due_date = student.fee_due_date.date()
        days_diff = (today - due_date).days

        should_remind = False
        if days_diff == 0 and settings.remind_on_due_date:
            should_remind = True
        elif days_diff == -settings.remind_days_before:
            should_remind = True
        elif days_diff == settings.remind_days_after:
            should_remind = True

        if not should_remind:
            continue

        idempotency_key = f"{student.id}_{today.isoformat()}"
        existing = await ReminderHistory.find_one(ReminderHistory.idempotency_key == idempotency_key)

        if existing and existing.delivery_status in ["Sent", "Delivered", "Skipped"]:
            continue

        if pending.pending_fees <= 0:
            if existing:
                existing.delivery_status = "Skipped"
                existing.provider_response = "Fully paid before send"
                await existing.save()
            continue

        message = settings.message_template.format(
            parent_name=student.parent_name,
            pending_fees=pending.pending_fees,
            due_date=due_date.strftime("%d-%m-%Y"),
            student_id=student.student_id
        )

        if days_diff == 0:
            stage_label = "On Due Date"
        elif days_diff < 0:
            stage_label = f"{abs(days_diff)} Days Before Due Date"
        else:
            stage_label = f"{days_diff} Days Overdue"

        channel = getattr(settings, "channel", None) or ("WhatsApp" if notification_service.fast2sms_api_key else "SMS")
        stu_name = getattr(student, "full_name", None) or student.student_id or "Student"
        roll_no = student.student_id or "N/A"
        p_mobile = str(student.parent_mobile or student.mobile_number or "").replace("+91", "").replace("-", "").replace(" ", "").strip()

        history = existing
        if not history:
            history = ReminderHistory(
                idempotency_key=idempotency_key,
                academy="Default",
                student=student,
                student_id_str=roll_no,
                student_name=stu_name,
                roll_number=roll_no,
                parent_mobile=p_mobile,
                channel=channel,
                reminder_stage=stage_label,
                scheduled_time=datetime.now(timezone.utc),
                amount_outstanding=pending.pending_fees
            )
            await history.insert()

        if notification_service.fast2sms_api_key and "sms" != channel.strip().lower():
            details = await _resolve_student_fee_details(student, pending.pending_fees)
            parent_nums = notification_service.collect_student_parent_numbers(student) or ([p_mobile] if p_mobile else [])
            wa_res = await notification_service.send_fee_installment_reminder_whatsapp(
                numbers=parent_nums,
                student_name=details["student_name"],
                branch=details["branch"],
                standard=details["standard"],
                batch=details["batch"],
                total_fee=details["total_fee"],
                amount_paid=details["amount_paid"],
                pending_amount=details["pending_amount"],
                installment_amount_due=details["installment_due"],
                due_date=due_date.strftime("%d-%m-%Y"),
            )
            history.delivery_status = "Sent" if wa_res.get("success") else "Failed"
            history.provider_response = f"Fast2SMS WhatsApp ({wa_res.get('message_id', '55791')}): {wa_res.get('message', '')}"
        else:
            res = await provider.send_sms(f"+91{p_mobile}", message)
            history.delivery_status = res["status"]
            history.provider_response = res["response"]

        history.retry_count += 1
        history.updated_at = datetime.now(timezone.utc)
        await history.save()


async def trigger_manual_reminder(
    student_id: Optional[str] = None,
    parent_mobile: Optional[str] = None,
    channel: str = "WhatsApp",
    custom_message: Optional[str] = None
):
    student = None
    if student_id:
        try:
            student = await Student.get(student_id)
        except Exception:
            student = None
        if not student:
            student = await Student.find_one(Student.student_id == student_id)

    target_mobile = parent_mobile
    if not target_mobile and student:
        target_mobile = student.father_mobile or student.parent_mobile or student.mother_mobile or student.mobile_number

    if not target_mobile:
        raise ValueError("Valid mobile number is required to send reminder")

    settings = await get_or_create_settings("Default")
    provider = NotificationProvider()

    amount = 0.0
    due_date_str = datetime.utcnow().strftime("%d-%m-%Y")
    student_id_str = ""
    student_name_str = "Student"
    parent_name = "Parent / Guardian"

    if student:
        student_id_str = student.student_id or str(student.id)
        student_name_str = getattr(student, "full_name", None) or student.student_id or "Student"
        parent_name = student.parent_name or "Parent / Guardian"

        try:
            pending_list = await get_pending_fees()
            pending = next((p for p in pending_list if str(p.student_id) == str(student.id) or p.student_id == student.student_id), None)
            if pending and pending.pending_fees > 0:
                amount = pending.pending_fees
        except Exception:
            pass

        if amount <= 0:
            rem = float(getattr(student, "remaining_fees", 0.0) or 0.0)
            if rem > 0:
                amount = rem
            else:
                tot = float(getattr(student, "total_fees", 0.0) or 0.0)
                paid = float(getattr(student, "paid_fees", 0.0) or 0.0)
                if tot > paid:
                    amount = tot - paid

        if getattr(student, "fee_due_date", None):
            due_date_str = student.fee_due_date.strftime("%d-%m-%Y")

    if custom_message:
        message = custom_message
    else:
        message = settings.message_template
        amount_fmt = f"{int(amount):,}" if isinstance(amount, (int, float)) and getattr(amount, "is_integer", lambda: False)() else f"{amount:,.0f}"
        replacements = {
            "{parent_name}": parent_name,
            "{pending_fees}": amount_fmt,
            "{due_date}": due_date_str,
            "{student_id}": student_id_str or "N/A",
            "{student_name}": student_name_str or "Student",
            "{roll_no}": student_id_str or "N/A"
        }
        for k, v in replacements.items():
            message = message.replace(k, str(v))

    clean_mobile = str(target_mobile).replace("+91", "").replace("-", "").replace(" ", "").strip()
    idempotency_key = f"manual_{student.id if student else 'ext'}_{datetime.utcnow().timestamp()}"
    history = ReminderHistory(
        idempotency_key=idempotency_key,
        academy="Default",
        student=student,
        student_id_str=student_id_str,
        student_name=student_name_str,
        roll_number=student_id_str,
        parent_mobile=clean_mobile,
        channel=channel,
        reminder_stage="Manual Alert",
        scheduled_time=datetime.now(timezone.utc),
        amount_outstanding=amount
    )
    await history.insert()

    ch_lower = (channel or "WhatsApp").strip().lower()
    if "whatsapp" in ch_lower and notification_service.fast2sms_api_key:
        details = await _resolve_student_fee_details(student, amount)
        target_nums = [clean_mobile] if parent_mobile else (
            notification_service.collect_student_parent_numbers(student) or [clean_mobile]
        )
        wa_res = await notification_service.send_fee_installment_reminder_whatsapp(
            numbers=target_nums,
            student_name=details["student_name"],
            branch=details["branch"],
            standard=details["standard"],
            batch=details["batch"],
            total_fee=details["total_fee"],
            amount_paid=details["amount_paid"],
            pending_amount=details["pending_amount"],
            installment_amount_due=details["installment_due"],
            due_date=due_date_str,
        )
        history.delivery_status = "Sent" if wa_res.get("success") else "Failed"
        history.provider_response = f"Fast2SMS WhatsApp ({wa_res.get('message_id', '55791')}): {wa_res.get('message', '')}"
    else:
        res = await provider.send_sms(f"+91{clean_mobile}", message)
        history.delivery_status = res.get("status", "Sent")
        history.provider_response = f"Dispatched via {channel}: " + str(res.get("response", "Success"))

    history.updated_at = datetime.now(timezone.utc)
    await history.save()

    return history
