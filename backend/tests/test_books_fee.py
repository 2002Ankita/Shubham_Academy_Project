import sys
import os
import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from datetime import datetime
from fastapi import HTTPException

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from app.schemas.fees import BooksFeePaymentCreate
from app.services import fee_service


class FakeStudent:
    def __init__(self):
        self.id = "665f1a2b3c4d5e6f7a8b9c01"
        self.student_id = "TP-11-PCM-001"
        self.full_name = "Aarav Deshmukh"
        self.branch = "Tarabai Park"
        self.standard = "11th Science"
        self.academic_batch = "11th PCM"
        self.batch = "11th PCM"
        self.academic_year = "2025-2026"
        self.total_fees = 55000.0
        self.paid_fees = 15000.0
        self.remaining_fees = 40000.0
        self.books_fee_total = 4500.0
        self.books_fee_paid = 0.0
        self.books_fee_remaining = 4500.0
        self.books_fee_vendor = "Abhishek Traders"
        self.user = None
        self.save = AsyncMock()


class FakeBooksPayment:
    def __init__(self, **kwargs):
        self.id = kwargs.get("id", "665f1a2b3c4d5e6f7a8b9c99")
        self.student = kwargs.get("student")
        self.vendor_name = kwargs.get("vendor_name", "Abhishek Traders")
        self.fee_description = kwargs.get("fee_description", "Books Fee – Abhishek Traders")
        self.books_fee_total = kwargs.get("books_fee_total", 4500.0)
        self.amount_paid = kwargs.get("amount_paid", 0.0)
        self.payment_date = kwargs.get("payment_date", datetime(2026, 12, 2, 10, 0, 0))
        self.payment_method = kwargs.get("payment_method", "Cash")
        self.transaction_reference = kwargs.get("transaction_reference", "N/A")
        self.remarks = kwargs.get("remarks", "Books Fee – Abhishek Traders")
        self.standard = kwargs.get("standard", "11th Science")
        self.batch = kwargs.get("batch", "11th PCM")
        self.academic_year = kwargs.get("academic_year", "2025-2026")
        self.branch = kwargs.get("branch", "Tarabai Park")
        self.receipt_number = kwargs.get("receipt_number", "BK-REC-20261202-ABC123")
        self.collected_by = kwargs.get("collected_by", "Academy Admin")
        self.receipt_generated_at = kwargs.get("receipt_generated_at", datetime(2026, 12, 2, 10, 0, 0))
        self.insert = AsyncMock()


class BooksFeeServiceTests(unittest.IsolatedAsyncioTestCase):
    async def test_add_books_fee_payment_isolated_from_tuition(self):
        student = FakeStudent()
        payment_in = BooksFeePaymentCreate(
            student_id=student.id,
            books_fee_total=4500.0,
            amount_paid=2000.0,
            payment_method="UPI",
            transaction_reference="UTR-BK-101"
        )

        mock_find_chain = MagicMock()
        mock_find_chain.to_list = AsyncMock(return_value=[])

        with patch("app.services.student_service.resolve_student", AsyncMock(return_value=student)), \
             patch.object(fee_service, "BooksFeePayment", side_effect=lambda **kw: FakeBooksPayment(**kw)) as mock_cls:
            mock_cls.student = MagicMock()
            mock_cls.student.id = MagicMock()
            mock_cls.transaction_reference = MagicMock()
            mock_cls.receipt_number = MagicMock()
            mock_cls.find = MagicMock(return_value=mock_find_chain)
            mock_cls.find_one = AsyncMock(return_value=None)

            res = await fee_service.add_books_fee_payment(payment_in, collected_by_name="Admin User")

        self.assertEqual(res["vendor_name"], "Abhishek Traders")
        self.assertEqual(res["fee_description"], "Books Fee – Abhishek Traders")
        self.assertEqual(res["amount_paid"], 2000.0)
        self.assertEqual(res["pending_amount"], 2500.0)
        self.assertEqual(res["payment_status"], "Partial")
        self.assertTrue(res["receipt_number"].startswith("BK-REC-"))
        # Tuition fee fields must remain untouched
        self.assertEqual(student.total_fees, 55000.0)
        self.assertEqual(student.paid_fees, 15000.0)
        self.assertEqual(student.remaining_fees, 40000.0)
        # Books fee fields updated
        self.assertEqual(student.books_fee_paid, 2000.0)
        self.assertEqual(student.books_fee_remaining, 2500.0)

    async def test_reject_overpayment_and_duplicate_receipt(self):
        student = FakeStudent()
        payment_in = BooksFeePaymentCreate(
            student_id=student.id,
            books_fee_total=4500.0,
            amount_paid=5000.0,
            payment_method="Cash"
        )
        mock_find_chain = MagicMock()
        mock_find_chain.to_list = AsyncMock(return_value=[])

        with patch("app.services.student_service.resolve_student", AsyncMock(return_value=student)), \
             patch.object(fee_service, "BooksFeePayment") as mock_cls:
            mock_cls.student = MagicMock()
            mock_cls.student.id = MagicMock()
            mock_cls.find = MagicMock(return_value=mock_find_chain)

            with self.assertRaises(HTTPException) as ctx:
                await fee_service.add_books_fee_payment(payment_in)
            self.assertEqual(ctx.exception.status_code, 400)

        # Duplicate receipt check
        payment_dup = BooksFeePaymentCreate(
            student_id=student.id,
            books_fee_total=4500.0,
            amount_paid=1000.0,
            payment_method="Cash",
            receipt_number="BK-REC-DUP-001"
        )
        with patch("app.services.student_service.resolve_student", AsyncMock(return_value=student)), \
             patch.object(fee_service, "BooksFeePayment") as mock_cls:
            mock_cls.student = MagicMock()
            mock_cls.student.id = MagicMock()
            mock_cls.transaction_reference = MagicMock()
            mock_cls.receipt_number = MagicMock()
            mock_cls.find = MagicMock(return_value=mock_find_chain)
            mock_cls.find_one = AsyncMock(return_value=FakeBooksPayment(receipt_number="BK-REC-DUP-001"))

            with self.assertRaises(HTTPException) as ctx:
                await fee_service.add_books_fee_payment(payment_dup)
            self.assertEqual(ctx.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
