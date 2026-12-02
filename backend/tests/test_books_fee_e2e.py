import sys
import os
import unittest
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import patch
from fastapi import HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from beanie import init_beanie

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from app.core.config import settings
from app.models.user import User
from app.models.student import Student
from app.models.admission import Admission
from app.models.passout_student import PassoutStudent
from app.models.teacher import Teacher
from app.models.attendance import Attendance
from app.models.fees import FeeStructure, FeePayment, BranchUpiScanner, OfflineFeeRequest, BooksFeePayment
from app.models.marks import Exam, Mark
from app.models.notices import Notice
from app.models.salary import SalaryPayment
from app.models.material import Material
from app.models.leave_request import LeaveRequest
from app.models.inventory import InventoryItem, InventoryDelivery
from app.models.batch import Batch
from app.models.reminders import ReminderSettings, ReminderHistory
from app.models.discount import DiscountApproval
from app.models.audit_log import NotificationAuditLog
from app.models.daily_activity import DailyActivity, LectureSchedule
from app.models.topic_duration import TopicDuration
from app.models.branch_account import BranchAccount

from app.schemas.fees import BooksFeePaymentCreate, FeePaymentCreate
from app.services import student_service, fee_service
from app.routers import fees as fees_router


TEST_DB_NAME = "academy_management_e2e_verify"


class BooksFeeEndToEndTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = AsyncIOMotorClient(settings.MONGODB_URL)
        await self.client.drop_database(TEST_DB_NAME)
        db = self.client[TEST_DB_NAME]
        await init_beanie(
            database=db,
            document_models=[
                User, Student, Admission, PassoutStudent, Teacher, Attendance,
                FeeStructure, FeePayment, BooksFeePayment, BranchUpiScanner,
                OfflineFeeRequest, Exam, Mark, Notice, SalaryPayment, Material,
                LeaveRequest, InventoryItem, InventoryDelivery, Batch,
                ReminderSettings, ReminderHistory, DiscountApproval,
                NotificationAuditLog, DailyActivity, LectureSchedule,
                TopicDuration, BranchAccount
            ]
        )
        self.admin_user = SimpleNamespace(
            id="admin-1",
            full_name="Test Campus Admin",
            email="admin@test.local",
            role="admin",
            branch="Tarabai Park"
        )

    async def asyncTearDown(self):
        await self.client.drop_database(TEST_DB_NAME)
        self.client.close()

    async def test_full_onboarding_books_fee_receipts_filters_and_regression(self):
        # 1. Student Onboarding with Tuition Fee + Books Fee (partial payment)
        created = await student_service.create_student({
            "full_name": "Riya Kulkarni",
            "mobile_number": "9876543210",
            "parent_mobile": "9876543211",
            "email": "riya.e2e@example.com",
            "branch": "Tarabai Park",
            "standard": "11th Science",
            "academic_batch": "11th PCM",
            "academic_year": "2025-2026",
            "original_fees": 55000.0,
            "total_fees": 55000.0,
            "paid_fees": 15000.0,
            "remaining_fees": 40000.0,
            "books_fee_total": 4500.0,
            "books_fee_paid": 2000.0,
            "books_fee_payment_mode": "UPI",
            "books_fee_transaction_ref": "UTR-E2E-001",
            "books_fee_payment_date": "2026-12-01T10:00:00"
        }, current_user=self.admin_user)

        stu_id = created["id"]
        self.assertEqual(created["total_fees"], 55000.0)
        self.assertEqual(created["paid_fees"], 15000.0)
        self.assertEqual(created["remaining_fees"], 40000.0)
        self.assertEqual(created["books_fee_total"], 4500.0)
        self.assertEqual(created["books_fee_paid"], 2000.0)
        self.assertEqual(created["books_fee_remaining"], 2500.0)
        self.assertEqual(created["books_fee_vendor"], "Abhishek Traders")
        rec1 = created["books_fee_receipt_number"]
        self.assertTrue(rec1 and rec1.startswith("BK-REC-"))

        # Verify tuition fee details remain completely isolated
        tuition_details = await fee_service.get_fee_details(stu_id)
        self.assertEqual(tuition_details.total_fees, 55000.0)
        self.assertEqual(tuition_details.amount_paid, 15000.0)
        self.assertEqual(tuition_details.pending_fees, 40000.0)

        # 2. Collect remaining Books Fee (partial payment #2)
        p2 = await fee_service.add_books_fee_payment(
            BooksFeePaymentCreate(
                student_id=stu_id,
                amount_paid=2500.0,
                payment_method="Cash",
                transaction_reference="CASH-E2E-002",
                payment_date="2026-12-02T11:00:00"
            ),
            collected_by_name="Test Campus Admin"
        )
        rec2 = p2["receipt_number"]
        self.assertNotEqual(rec1, rec2)
        self.assertEqual(p2["pending_amount"], 0.0)
        self.assertEqual(p2["payment_status"], "Paid")

        # Verify persistence via get_student_books_fee_details & get_books_fee_receipt
        bk_details = await fee_service.get_student_books_fee_details(stu_id)
        self.assertEqual(bk_details.books_fee_total, 4500.0)
        self.assertEqual(bk_details.books_fee_paid, 4500.0)
        self.assertEqual(bk_details.books_fee_remaining, 0.0)
        self.assertEqual(bk_details.payment_status, "Paid")
        self.assertEqual(len(bk_details.payments), 2)

        fetched_rec = await fee_service.get_books_fee_receipt(rec1)
        self.assertEqual(fetched_rec["receipt_number"], rec1)
        self.assertEqual(fetched_rec["vendor_name"], "Abhishek Traders")
        self.assertEqual(fetched_rec["amount_paid"], 2000.0)

        # 3. Verify duplicate transaction reference & overpayment protection
        with self.assertRaises(HTTPException):
            await fee_service.add_books_fee_payment(
                BooksFeePaymentCreate(student_id=stu_id, amount_paid=100.0, payment_method="Cash")
            )

        # 4. Verify Books Fee filters
        tp_rows = await fee_service.get_all_books_fee_payments(branch="Tarabai Park", standard="11th Science", batch="PCM", academic_year="2025-2026")
        self.assertEqual(len(tp_rows), 2)
        mp_rows = await fee_service.get_all_books_fee_payments(branch="Mangalvar Peth")
        self.assertEqual(len(mp_rows), 0)
        date_rows = await fee_service.get_all_books_fee_payments(start_date="2026-12-02", end_date="2026-12-02")
        self.assertEqual(len(date_rows), 1)
        self.assertEqual(date_rows[0]["receipt_number"], rec2)

        # 5. Tuition fee payment regression check
        tuition_pay = await fee_service.add_fee_payment(
            FeePaymentCreate(
                student_id=stu_id,
                amount_paid=10000.0,
                payment_method="UPI",
                transaction_reference="UTR-TUITION-99",
                remarks="Installment 2"
            )
        )
        self.assertEqual(tuition_pay["cumulative_paid"], 25000.0)
        self.assertEqual(tuition_pay["pending_fees"], 30000.0)
        # Re-check Books Fee untouched
        bk_after = await fee_service.get_student_books_fee_details(stu_id)
        self.assertEqual(bk_after.books_fee_paid, 4500.0)

        # 6. Role-based access check (Teacher must be denied 403 on /fees/books)
        teacher_user = SimpleNamespace(id="t1", role="teacher", branch="Tarabai Park")
        with patch.object(fees_router, "get_current_user", return_value=teacher_user):
            with self.assertRaises(HTTPException) as ctx:
                await fees_router.list_books_fees(token="fake")
            self.assertEqual(ctx.exception.status_code, 403)
            with self.assertRaises(HTTPException) as ctx2:
                await fees_router.collect_books_fee(
                    BooksFeePaymentCreate(student_id=stu_id, amount_paid=100.0, payment_method="Cash"),
                    token="fake"
                )
            self.assertEqual(ctx2.exception.status_code, 403)


if __name__ == "__main__":
    unittest.main()
