import os
import re
import json
import asyncio
import logging
import urllib.request
import urllib.parse
import urllib.error
from typing import Dict, Any, List, Optional, Union
from app.core.config import settings

logger = logging.getLogger(__name__)


class NotificationProviderService:
    def __init__(self):
        # Environment variables for WhatsApp & SMS providers
        self.whatsapp_api_key = os.getenv("WHATSAPP_API_KEY", "").strip()
        self.whatsapp_api_url = os.getenv("WHATSAPP_API_URL", "").strip()
        self.whatsapp_phone_number_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip()

        self.sms_api_key = os.getenv("SMS_API_KEY", "").strip()
        self.sms_api_url = os.getenv("SMS_API_URL", "").strip()
        self.sms_sender_id = os.getenv("SMS_SENDER_ID", "SHUBACAD").strip()

    @property
    def fast2sms_api_key(self) -> str:
        return (
            os.getenv("FAST2SMS_API_KEY", "").strip()
            or (settings.FAST2SMS_API_KEY or "").strip()
        )

    @property
    def fast2sms_whatsapp_url(self) -> str:
        return (
            os.getenv("FAST2SMS_WHATSAPP_URL", "").strip()
            or (settings.FAST2SMS_WHATSAPP_URL or "").strip()
            or "https://www.fast2sms.com/dev/whatsapp"
        )

    @property
    def fast2sms_bulk_url(self) -> str:
        return (
            os.getenv("FAST2SMS_BULK_URL", "").strip()
            or (settings.FAST2SMS_BULK_URL or "").strip()
            or "https://www.fast2sms.com/dev/bulkV2"
        )

    @property
    def fast2sms_phone_number_id(self) -> str:
        return (
            os.getenv("FAST2SMS_PHONE_NUMBER_ID", "").strip()
            or (getattr(settings, "FAST2SMS_PHONE_NUMBER_ID", "") or "").strip()
            or os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip()
            or self.whatsapp_phone_number_id
        )

    @staticmethod
    def normalize_indian_mobile(phone: Any) -> Optional[str]:
        """Extract clean 10-digit Indian mobile number, or None if invalid."""
        if not phone:
            return None
        digits = re.sub(r"\D", "", str(phone))
        if len(digits) < 10:
            return None
        return digits[-10:]

    @classmethod
    def collect_student_parent_numbers(cls, student: Any) -> List[str]:
        """Collect deduplicated valid parent 10-digit numbers (Father -> Parent -> Mother)."""
        if not student:
            return []
        raw_candidates = [
            getattr(student, "father_mobile", None),
            getattr(student, "parent_mobile", None),
            getattr(student, "mother_mobile", None),
        ]
        seen = []
        for raw in raw_candidates:
            num = cls.normalize_indian_mobile(raw)
            if num and num not in seen:
                seen.append(num)
        if not seen:
            fallback = cls.normalize_indian_mobile(getattr(student, "mobile_number", None))
            if fallback:
                seen.append(fallback)
        return seen

    @staticmethod
    def sanitize_template_var(value: Any, fallback: str = "-") -> str:
        """Sanitize value for Fast2SMS pipe-delimited variables_values."""
        text = str(value if value is not None else "").strip()
        if not text:
            return fallback
        text = text.replace("|", "/").replace("\r", " ").replace("\n", " ")
        text = re.sub(r"\s{2,}", " ", text).strip()
        return text or fallback

    @staticmethod
    def format_amount_no_symbol(amount: Any) -> str:
        """Format currency value without ₹ symbol (templates already prefix ₹)."""
        try:
            num = float(amount or 0)
        except Exception:
            return "0"
        if num.is_integer():
            return f"{int(num):,}"
        return f"{num:,.2f}"

    @staticmethod
    def mask_phone(phone: str) -> str:
        if not phone:
            return "Not available"
        digits = re.sub(r"\D", "", str(phone))
        if len(digits) >= 4:
            return f"{'*' * (len(digits) - 4)}{digits[-4:]}"
        return "****"

    @staticmethod
    def build_marks_message(
        student_name: str,
        marks_obtained: float,
        max_marks: float,
        subject: str,
        exam_name: str,
        percentage: float,
        roll_number: str = "",
        grade: str = "",
        remarks: str = ""
    ) -> str:
        marks_str = f"{int(marks_obtained) if marks_obtained.is_integer() else marks_obtained}"
        max_str = f"{int(max_marks) if max_marks.is_integer() else max_marks}"
        pct_val = int(percentage) if float(percentage).is_integer() else round(float(percentage), 1)
        pct_str = f"{pct_val}%"
        roll_part = f" (Roll No: {roll_number})" if roll_number else ""
        grade_line = f"\nGrade: {grade}" if grade else ""
        remarks_line = f"\nRemarks: {remarks}" if remarks else ""

        return (
            f"Dear Parent/Guardian,\n\n"
            f"Your ward {student_name}{roll_part} has received {marks_str}/{max_str} in {subject} for {exam_name}.\n\n"
            f"Percentage: {pct_str}"
            f"{grade_line}"
            f"{remarks_line}\n\n"
            f"Regards,\n"
            f"Shubham Academy"
        )

    @staticmethod
    def build_teacher_marks_alert(teacher_name: str, exam_name: str, subject: str, total_students: int, channel: str) -> str:
        return (
            f"Dear {teacher_name},\n\n"
            f"Marks notifications for examination '{exam_name}' ({subject}) have been dispatched via {channel.upper()} to parents of {total_students} students.\n\n"
            f"Regards,\n"
            f"Shubham Academy"
        )

    @staticmethod
    def build_teacher_exam_schedule_alert(teacher_name: str, exam_name: str, subject: str, standard: str, date_str: str) -> str:
        return (
            f"Dear {teacher_name},\n\n"
            f"A new examination '{exam_name}' for {subject} ({standard}) has been scheduled on {date_str}. Review timetable and student roster in Teacher Portal.\n\n"
            f"Regards,\n"
            f"Shubham Academy"
        )

    def _sync_http_post(self, url: str, data: dict, headers: dict) -> Dict[str, Any]:
        try:
            req = urllib.request.Request(
                url,
                data=json.dumps(data).encode("utf-8"),
                headers=headers,
                method="POST"
            )
            with urllib.request.urlopen(req, timeout=15) as response:
                return {"status_code": response.status, "body": response.read().decode("utf-8")}
        except urllib.error.HTTPError as e:
            err_body = ""
            try:
                err_body = e.read().decode("utf-8")
            except Exception:
                pass
            return {"status_code": e.code, "error": err_body or str(e)}
        except Exception as e:
            return {"status_code": 0, "error": str(e)}

    def _sync_http_get(self, base_url: str, params: Dict[str, Any]) -> Dict[str, Any]:
        try:
            query_str = urllib.parse.urlencode(params)
            full_url = f"{base_url}?{query_str}"
            req = urllib.request.Request(
                full_url,
                headers={"Accept": "application/json", "User-Agent": "ShubhamAcademy/1.0"},
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=15) as response:
                return {"status_code": response.status, "body": response.read().decode("utf-8")}
        except urllib.error.HTTPError as e:
            err_body = ""
            try:
                err_body = e.read().decode("utf-8")
            except Exception:
                pass
            return {"status_code": e.code, "error": err_body or f"HTTP {e.code}"}
        except Exception as e:
            return {"status_code": 0, "error": str(e)}

    async def send_fast2sms_whatsapp_template(
        self,
        numbers: Union[str, List[str]],
        message_id: str,
        variables: List[Any],
    ) -> Dict[str, Any]:
        """
        Send an approved Fast2SMS WhatsApp utility template via:
        GET https://www.fast2sms.com/dev/whatsapp
            ?authorization=...&message_id=...&numbers=...&variables_values=v1|v2|...
        """
        api_key = self.fast2sms_api_key
        if not api_key:
            return {
                "success": False,
                "status": "unconfigured",
                "message": "FAST2SMS_API_KEY is not configured in backend environment variables",
            }

        raw_list = [numbers] if isinstance(numbers, str) else list(numbers or [])
        valid_numbers = []
        for n in raw_list:
            norm = self.normalize_indian_mobile(n)
            if norm and norm not in valid_numbers:
                valid_numbers.append(norm)

        if not valid_numbers:
            return {
                "success": False,
                "status": "missing_phone",
                "message": "No valid 10-digit parent mobile number available",
            }

        clean_vars = [self.sanitize_template_var(v) for v in (variables or [])]
        params = {
            "authorization": api_key,
            "message_id": str(message_id).strip(),
            "numbers": ",".join(valid_numbers),
            "variables_values": "|".join(clean_vars),
        }
        phone_number_id = self.fast2sms_phone_number_id
        if phone_number_id:
            params["phone_number_id"] = phone_number_id

        res = await asyncio.to_thread(self._sync_http_get, self.fast2sms_whatsapp_url, params)
        status_code = res.get("status_code", 0)
        body_raw = res.get("body", "")
        parsed = {}
        if body_raw:
            try:
                parsed = json.loads(body_raw)
            except Exception:
                parsed = {"raw": body_raw}

        is_ok = (status_code in (200, 201)) and (
            parsed.get("return") is True
            or str(parsed.get("status_code", "")).strip() == "200"
            or ("error" not in parsed and parsed.get("return") is not False)
        )
        if is_ok:
            return {
                "success": True,
                "status": "sent",
                "message": "WhatsApp template message sent via Fast2SMS",
                "message_id": str(message_id),
                "numbers_count": len(valid_numbers),
                "provider_response": parsed or body_raw,
            }

        err_msg = (
            parsed.get("message")
            or res.get("error")
            or f"Fast2SMS HTTP {status_code}"
        )
        if isinstance(err_msg, list):
            err_msg = "; ".join(str(x) for x in err_msg)
        err_text = str(err_msg)
        if "phone_number_id" in err_text.lower() or "not connected" in err_text.lower():
            sender = (
                os.getenv("FAST2SMS_SENDER_PHONE", "").strip()
                or (getattr(settings, "FAST2SMS_SENDER_PHONE", "") or "").strip()
                or "+918888200091"
            )
            err_text = (
                f"{err_text} (Check Fast2SMS -> WhatsApp Manager -> Numbers: "
                f"ensure sender {sender} is CONNECTED and FAST2SMS_PHONE_NUMBER_ID matches)"
            )
        logger.warning("Fast2SMS WhatsApp dispatch failed (template=%s): %s", message_id, err_text)
        return {
            "success": False,
            "status": "failed",
            "message": err_text,
            "message_id": str(message_id),
            "provider_response": parsed or res.get("error"),
        }

    async def send_test_schedule_whatsapp(
        self,
        numbers: Union[str, List[str]],
        student_name: str,
        branch: str,
        standard: str,
        batch: str,
        subject: str,
        test_date: str,
        test_time: str,
        test_duration: str,
    ) -> Dict[str, Any]:
        """Template 55802: test_schedule ({{1}}..{{8}})."""
        template_id = os.getenv("FAST2SMS_TEMPLATE_TEST_SCHEDULE_ID", "").strip() or settings.FAST2SMS_TEMPLATE_TEST_SCHEDULE_ID or "55802"
        return await self.send_fast2sms_whatsapp_template(
            numbers=numbers,
            message_id=template_id,
            variables=[
                student_name,
                branch,
                standard,
                batch,
                subject,
                test_date,
                test_time,
                test_duration,
            ],
        )

    async def send_fee_installment_reminder_whatsapp(
        self,
        numbers: Union[str, List[str]],
        student_name: str,
        branch: str,
        standard: str,
        batch: str,
        total_fee: Any,
        amount_paid: Any,
        pending_amount: Any,
        installment_amount_due: Any,
        due_date: str,
    ) -> Dict[str, Any]:
        """Template 55791: fee_installment ({{1}}..{{9}})."""
        template_id = os.getenv("FAST2SMS_TEMPLATE_FEE_REMINDER_ID", "").strip() or settings.FAST2SMS_TEMPLATE_FEE_REMINDER_ID or "55791"
        return await self.send_fast2sms_whatsapp_template(
            numbers=numbers,
            message_id=template_id,
            variables=[
                student_name,
                branch,
                standard,
                batch,
                self.format_amount_no_symbol(total_fee),
                self.format_amount_no_symbol(amount_paid),
                self.format_amount_no_symbol(pending_amount),
                self.format_amount_no_symbol(installment_amount_due),
                due_date,
            ],
        )

    async def send_student_absence_whatsapp(
        self,
        numbers: Union[str, List[str]],
        student_name: str,
        branch: str,
        standard: str,
        batch: str,
        subject_or_lecture: str,
        date_str: str,
        lecture_time: str,
    ) -> Dict[str, Any]:
        """Template 55812: student_absence ({{1}}..{{7}})."""
        template_id = os.getenv("FAST2SMS_TEMPLATE_ABSENCE_ID", "").strip() or settings.FAST2SMS_TEMPLATE_ABSENCE_ID or "55812"
        return await self.send_fast2sms_whatsapp_template(
            numbers=numbers,
            message_id=template_id,
            variables=[
                student_name,
                branch,
                standard,
                batch,
                subject_or_lecture,
                date_str,
                lecture_time,
            ],
        )

    async def send_admission_confirmation_consent_whatsapp(
        self,
        numbers: Union[str, List[str]],
        admission_date: str,
        student_name: str,
        address: str,
        mobile: str,
        branch: str,
        subjects_11th: str,
        subjects_12th: str,
        cet_opted: str,
        total_fee: Any,
        paid_fee: Any,
        pending_fee: Any,
        pdc_details: str,
        parent_name: str,
        parent_mobile: str,
        consent_status: str = "मान्य",
    ) -> Dict[str, Any]:
        """Template 55836: admission_confirmation_consent ({{1}}..{{16}})."""
        template_id = (
            os.getenv("FAST2SMS_TEMPLATE_ADMISSION_CONSENT_ID", "").strip()
            or getattr(settings, "FAST2SMS_TEMPLATE_ADMISSION_CONSENT_ID", "")
            or "55836"
        )
        return await self.send_fast2sms_whatsapp_template(
            numbers=numbers,
            message_id=template_id,
            variables=[
                admission_date,
                student_name,
                address,
                mobile,
                branch,
                subjects_11th,
                subjects_12th,
                cet_opted,
                self.format_amount_no_symbol(total_fee),
                self.format_amount_no_symbol(paid_fee),
                self.format_amount_no_symbol(pending_fee),
                pdc_details,
                parent_name,
                student_name,
                parent_mobile,
                consent_status,
            ],
        )

    async def send_test_marks_whatsapp(
        self,
        numbers: Union[str, List[str]],
        standard: str,
        student_name: str,
        subject: str,
        topic_name: str,
        date_str: str,
        marks_obtained: Any,
        max_marks: Any,
        branch: str = "",
    ) -> Dict[str, Any]:
        """
        Send test marks WhatsApp notification safely without wrong branch footer.
        - Uses FAST2SMS_TEMPLATE_TEST_MARKS_GENERIC_ID (8 vars including {{8}}=Branch) when configured.
        - For Mangalwar Peth: uses FAST2SMS_TEMPLATE_TEST_MARKS_MP_ID (7 vars) if configured;
          otherwise blocks template 56396 because its approved Meta footer hardcodes 'Tarabai Park Branch'.
        - For Tarabai Park (or unspecified): uses approved template 56396.
        """
        m_obt = (
            str(int(marks_obtained))
            if isinstance(marks_obtained, (int, float)) and float(marks_obtained).is_integer()
            else str(marks_obtained)
        )
        m_max = (
            str(int(max_marks))
            if isinstance(max_marks, (int, float)) and float(max_marks).is_integer()
            else str(max_marks)
        )
        base_vars = [
            standard,
            student_name,
            subject,
            topic_name,
            date_str,
            m_obt,
            m_max,
        ]
        generic_id = (
            os.getenv("FAST2SMS_TEMPLATE_TEST_MARKS_GENERIC_ID", "").strip()
            or getattr(settings, "FAST2SMS_TEMPLATE_TEST_MARKS_GENERIC_ID", "")
        )
        if generic_id:
            return await self.send_fast2sms_whatsapp_template(
                numbers=numbers,
                message_id=generic_id,
                variables=base_vars + [branch or "Shubham Academy"],
            )

        is_mangalwar = "mangal" in str(branch or "").lower()
        mp_id = (
            os.getenv("FAST2SMS_TEMPLATE_TEST_MARKS_MP_ID", "").strip()
            or getattr(settings, "FAST2SMS_TEMPLATE_TEST_MARKS_MP_ID", "")
        )
        if is_mangalwar:
            if mp_id:
                return await self.send_fast2sms_whatsapp_template(
                    numbers=numbers,
                    message_id=mp_id,
                    variables=base_vars,
                )
            return {
                "success": False,
                "status": "blocked_branch_mismatch",
                "message": (
                    "Blocked sending template 56396 to Mangalwar Peth student because its approved footer "
                    "hardcodes 'Tarabai Park Branch'. Configure FAST2SMS_TEMPLATE_TEST_MARKS_GENERIC_ID "
                    "(branch-neutral v2) or FAST2SMS_TEMPLATE_TEST_MARKS_MP_ID in environment variables."
                ),
            }

        template_id = (
            os.getenv("FAST2SMS_TEMPLATE_TEST_MARKS_ID", "").strip()
            or getattr(settings, "FAST2SMS_TEMPLATE_TEST_MARKS_ID", "")
            or "56396"
        )
        return await self.send_fast2sms_whatsapp_template(
            numbers=numbers,
            message_id=template_id,
            variables=base_vars,
        )

    async def send_early_leave_whatsapp(
        self,
        numbers: Union[str, List[str]],
        student_name: str,
        branch: str,
        standard: str,
        batch: str,
        subject_or_lecture: str,
        date_str: str,
        leaving_time: str,
        reason: str,
        faculty_in_charge: str,
    ) -> Dict[str, Any]:
        """Template 56394: early_leave_notification ({{1}}..{{9}})."""
        template_id = (
            os.getenv("FAST2SMS_TEMPLATE_EARLY_LEAVE_ID", "").strip()
            or getattr(settings, "FAST2SMS_TEMPLATE_EARLY_LEAVE_ID", "")
            or "56394"
        )
        return await self.send_fast2sms_whatsapp_template(
            numbers=numbers,
            message_id=template_id,
            variables=[
                student_name,
                branch,
                standard,
                batch,
                subject_or_lecture,
                date_str,
                leaving_time,
                reason,
                faculty_in_charge,
            ],
        )

    async def send_full_fee_payment_confirmation_whatsapp(
        self,
        numbers: Union[str, List[str]],
        student_name: str,
        branch: str,
        standard: str,
        batch: str,
        total_fees: Any,
        payment_date: str,
        payment_mode: str,
    ) -> Dict[str, Any]:
        """Template 56393: full_fee_payment_confirmation ({{1}}..{{7}})."""
        template_id = (
            os.getenv("FAST2SMS_TEMPLATE_FULL_FEE_ID", "").strip()
            or getattr(settings, "FAST2SMS_TEMPLATE_FULL_FEE_ID", "")
            or "56393"
        )
        return await self.send_fast2sms_whatsapp_template(
            numbers=numbers,
            message_id=template_id,
            variables=[
                student_name,
                branch,
                standard,
                batch,
                self.format_amount_no_symbol(total_fees),
                payment_date,
                payment_mode,
            ],
        )

    async def send_whatsapp(self, phone: str, message: str) -> Dict[str, Any]:
        if not phone:
            return {"success": False, "status": "missing_phone", "message": "Parent mobile number not available"}

        digits = re.sub(r"\D", "", phone)
        if len(digits) < 10:
            return {"success": False, "status": "failed", "message": "Invalid phone number format"}

        # If custom Meta/Cloud WhatsApp provider credentials are configured, use them
        if not self.whatsapp_api_key or not self.whatsapp_api_url:
            return {
                "success": False,
                "status": "unconfigured",
                "message": "WhatsApp template endpoint requires approved template variables; free-text WhatsApp gateway not configured",
            }

        headers = {
            "Authorization": f"Bearer {self.whatsapp_api_key}",
            "Content-Type": "application/json"
        }
        payload = {
            "messaging_product": "whatsapp",
            "to": f"91{digits[-10:]}",
            "type": "text",
            "text": {"body": message}
        }
        url = self.whatsapp_api_url
        if self.whatsapp_phone_number_id and "{PHONE_NUMBER_ID}" in url:
            url = url.replace("{PHONE_NUMBER_ID}", self.whatsapp_phone_number_id)

        res = await asyncio.to_thread(self._sync_http_post, url, payload, headers)
        if res.get("status_code") in (200, 201):
            return {"success": True, "status": "sent", "message": "WhatsApp message delivered"}
        return {"success": False, "status": "failed", "message": f"Provider error: {res.get('error') or res.get('status_code')}"}

    async def send_sms(self, phone: str, message: str) -> Dict[str, Any]:
        if not phone:
            return {"success": False, "status": "missing_phone", "message": "Parent mobile number not available"}

        digits = re.sub(r"\D", "", phone)
        if len(digits) < 10:
            return {"success": False, "status": "failed", "message": "Invalid phone number format"}

        # Support Fast2SMS BulkV2 SMS when FAST2SMS_API_KEY is configured and generic SMS_API_URL is absent
        if self.fast2sms_api_key and (not self.sms_api_url or "fast2sms.com" in self.sms_api_url):
            headers = {
                "authorization": self.fast2sms_api_key,
                "Content-Type": "application/json",
            }
            payload = {
                "route": "q",
                "message": message,
                "language": "english",
                "flash": 0,
                "numbers": digits[-10:],
            }
            res = await asyncio.to_thread(self._sync_http_post, self.fast2sms_bulk_url, payload, headers)
            if res.get("status_code") in (200, 201):
                try:
                    parsed = json.loads(res.get("body", "{}"))
                    if parsed.get("return") is True:
                        return {"success": True, "status": "sent", "message": "SMS delivered via Fast2SMS"}
                    return {"success": False, "status": "failed", "message": str(parsed.get("message") or "Fast2SMS SMS failed")}
                except Exception:
                    return {"success": True, "status": "sent", "message": "SMS delivered via Fast2SMS"}
            return {"success": False, "status": "failed", "message": f"Fast2SMS error: {res.get('error') or res.get('status_code')}"}

        if not self.sms_api_key or not self.sms_api_url:
            return {
                "success": False,
                "status": "unconfigured",
                "message": "SMS gateway credentials not configured in backend environment variables"
            }

        headers = {
            "Authorization": f"Bearer {self.sms_api_key}",
            "Content-Type": "application/json"
        }
        payload = {
            "sender": self.sms_sender_id,
            "recipient": f"91{digits[-10:]}",
            "message": message
        }

        res = await asyncio.to_thread(self._sync_http_post, self.sms_api_url, payload, headers)
        if res.get("status_code") in (200, 201):
            return {"success": True, "status": "sent", "message": "SMS message delivered"}
        return {"success": False, "status": "failed", "message": f"Provider error: {res.get('error') or res.get('status_code')}"}


notification_service = NotificationProviderService()
